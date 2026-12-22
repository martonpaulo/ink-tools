import { Cloud, CloudError } from "./cloud.js";
import { CableError, SUPERNOTE_USB, Tablet } from "./mtp.js";
import { Refused, loadNotes, newName } from "./guard.js";
import { md5 } from "./hash.js";

const SIGN_IN_TRIES = 3; // the service locks an account after six wrong passwords
const OWN_CHANGE_MS = 20_000, TABLET_CHANGE_MS = 180_000;
const $ = (id) => document.getElementById(id);
const report = new Map();
const cloud = new Cloud();
const notes = await loadNotes(async (path) => new Uint8Array(await (await fetch(chrome.runtime.getURL(path))).arrayBuffer()));

const CODES = {
  E0019: "e-mail ou senha errados", E0708: "e-mail ou senha errados", E0711: "e-mail ou senha errados",
  E0709: "conta desativada", E0710: "conta bloqueada", E0061: "conta apagada",
  E1756: "código errado ou vencido", E0101: "código errado ou vencido",
  E0318: "a pasta Note/Tests não existe na nuvem", E0712: "a sessão terminou", E0085: "a sessão terminou",
  "HTTP 401": "a sessão terminou", "HTTP 403": "o servidor recusou a extensão",
};
function explain(error) {
  if (error instanceof CloudError) return `${CODES[error.code] ?? "a nuvem recusou"} (${error.message})`;
  if (error instanceof CableError || error instanceof Refused) return error.message;
  if (error?.name === "NotFoundError") return "nenhum tablet foi escolhido";
  if (error?.name === "SecurityError" || error?.name === "NetworkError") return `outro programa está usando o tablet (${error.name})`;
  return `erro da página (${error?.name ?? "desconhecido"})`;
}

function show(place, label, good, text) {
  place.textContent = `${good === null ? "" : good ? "Passou: " : "Falhou: "}${text}`;
  place.className = `result ${good === null ? "" : good ? "good" : "bad"}`;
  if (good !== null) report.set(label, place.textContent);
}

/** Buttons in order: each passed step opens the next. A failed one can be pressed again. */
function steps(list, prefix, items) {
  const buttons = items.map(({ label: text, run, always }, index) => {
    const label = `${prefix === "cloud" ? "Nuvem" : "Cabo"} · ${text}`;
    const item = document.createElement("li");
    const button = Object.assign(document.createElement("button"), { type: "button", textContent: text, disabled: true, id: `${prefix}-${index + 1}` });
    const place = Object.assign(document.createElement("p"), { className: "result", id: `${prefix}-${index + 1}-result` });
    place.setAttribute("role", "status");
    item.append(button, place);
    list.append(item);
    button.press = async () => {
      button.disabled = true;
      show(place, label, null, "Aguarde…");
      const start = performance.now();
      try {
        const said = await run((message) => show(place, label, null, message));
        show(place, label, true, `${said} (${Math.round(performance.now() - start)} ms)`);
        button.disabled = always !== "again";
        if (index + 1 < buttons.length) buttons[index + 1].disabled = false;
        return true;
      } catch (error) {
        show(place, label, false, explain(error));
        button.disabled = always === "once";
        if (always === "once" && index + 1 < buttons.length) buttons[index + 1].disabled = false;
        return false;
      }
    };
    button.addEventListener("click", () => button.press());
    return button;
  });
  return buttons;
}

const same = (bytes, note) => { if (md5(bytes) !== note.md5) throw new CloudError("os bytes não conferem", "leitura"); };

let stopWatching = () => {};
const changed = () => new CloudError("nenhum aviso chegou", "aviso de mudança");
async function watchChange(say) {
  let heard, refuse;
  const name = cloud.madeName;
  const notice = new Promise((resolve, reject) => { heard = resolve; refuse = reject; });
  notice.catch(() => {});
  let connected;
  const ready = new Promise((resolve, reject) => { connected = resolve; notice.catch(reject); });
  ready.catch(() => {});
  let opened = false;
  stopWatching = await cloud.watch((kind, detail) => {
    if (kind === "aberto") opened = true;
    if (kind === "conectado") connected();
    if (kind === "mudança" && detail === name) heard();
    if (kind === "recusado") refuse(new CloudError(`recusa ${detail}`, "aviso de mudança"));
    if (kind === "fechado") refuse(new CloudError(opened ? `conexão fechada, ${detail}` : `conexão não aberta, ${detail}`, "aviso de mudança"));
  });
  const limit = (promise, ms) => Promise.race([promise, new Promise((resolve) => setTimeout(resolve, ms, "late"))]);
  try {
    if (await limit(ready, OWN_CHANGE_MS) === "late") throw new CloudError("o canal não respondeu", "aviso de mudança");
    say("Conectado. Enviando a versão 3…");
    let sent = true;
    try { await cloud.replace(notes[2], { announce: true }); } catch { sent = false; }
    if (sent && await limit(notice, OWN_CHANGE_MS) !== "late") return "conectou e avisou a mudança; o Manta deve mostrar 1 2 3";
    say(`Conectado, sem aviso ainda. No Manta, abra Note › Tests › ${name}, faça um risco e feche a nota. A página espera 3 minutos.`);
    if (await limit(notice, TABLET_CHANGE_MS) === "late") throw changed();
    return "conectou e avisou a mudança feita no Manta";
  } finally { stopWatching(); stopWatching = () => {}; }
}

const cloudButtons = steps($("cloud-steps"), "cloud", [
  { label: "Listar", run: async () => `itens em Note › Tests: ${await cloud.count()}` },
  { label: "Criar a nota de teste e baixar", run: async () => {
    if (!cloud.madeName) await cloud.create(newName(), notes[0]);
    same(await cloud.download(), notes[0]);
    return `criou ${cloud.madeName} e baixou os mesmos bytes; o Manta deve mostrar 1`;
  } },
  { label: "Trocar a nota", run: async () => {
    const { sameNote } = await cloud.replace(notes[1]);
    return `${sameNote ? "trocou a nota no lugar, sem cópia" : "trocou, mas a nuvem deu outro número à nota"}; o Manta deve mostrar 1 2`;
  } },
  { label: "Ler de volta", run: async () => { same(await cloud.download(), notes[1]); return "os bytes são os da nota nova"; } },
  { label: "Esperar o aviso de mudança", always: "once", run: watchChange },
  { label: "Encerrar a sessão", always: "once", run: async () => {
    stopWatching();
    if (!await cloud.signOut()) throw new CloudError("a nuvem ainda aceita a sessão antiga", "saída");
    return "saiu, e a nuvem recusa a sessão antiga";
  } },
]);

let tries = 0;
const signInPlace = $("sign-in-result");
function signedIn() {
  show(signInPlace, "Entrar", true, "a extensão entrou na conta");
  $("code-form").hidden = true;
  cloudButtons[0].disabled = false;
  if (new URLSearchParams(location.search).has("manual")) return void (cloudButtons[5].disabled = false);
  void everyCloudStep();
}
/** The steps run by themselves: the owner's first run ended the session before them (2026-12-22). */
async function everyCloudStep() {
  for (const button of cloudButtons.slice(0, 4)) if (!await button.press()) return void (cloudButtons[5].disabled = false);
  await cloudButtons[4].press();
  cloudButtons[5].disabled = false;
}
$("sign-in").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.target.querySelector("button");
  if (button.disabled) return;
  button.disabled = true; tries++;
  const account = $("account").value.trim(), password = $("password").value;
  $("password").value = "";
  show(signInPlace, "Entrar", null, "Aguarde…");
  try {
    if (await cloud.signIn(account, password) === "in") signedIn();
    else {
      show(signInPlace, "Entrar", null, "A senha foi aceita. Digite o código que chegou no seu e-mail.");
      $("code-form").hidden = false; $("code").focus();
    }
    $("account").value = "";
    $("sign-in").hidden = true;
  } catch (error) {
    show(signInPlace, "Entrar", false, explain(error) + (tries < SIGN_IN_TRIES ? "" : ". Pare aqui: três tentativas."));
    button.disabled = tries >= SIGN_IN_TRIES;
  }
});
let codeTries = 0;
$("code-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.target.querySelector("button");
  if (button.disabled) return;
  button.disabled = true; codeTries++;
  const code = $("code").value.trim();
  $("code").value = "";
  try { await cloud.enterCode(code); signedIn(); } catch (error) {
    show(signInPlace, "Entrar", false, explain(error));
    button.disabled = codeTries >= SIGN_IN_TRIES;
  }
});

let tablet = null;
const cableName = newName(), madeNames = new Set();
const cableButtons = steps($("cable-steps"), "cable", [
  { label: "Escolher o tablet", always: "again", run: async () => {
    const [known] = await navigator.usb.getDevices();
    const device = known ?? await navigator.usb.requestDevice({ filters: [SUPERNOTE_USB] });
    await tablet?.close();
    tablet = new Tablet(device, { madeNames });
    await tablet.open();
    return `${known ? "o Brave lembrou do tablet" : "tablet escolhido"}; itens em Note › Tests: ${await tablet.count()}`;
  } },
  { label: "Gravar a nota de teste", run: async () => {
    cableButtons[4].disabled = false; // its own note can go whatever happens next
    await tablet.create(cableName, notes[0]);
    return `gravou ${cableName}`;
  } },
  { label: "Trocar a nota", run: async () => {
    const { cleanRename } = await tablet.replace(cableName, notes[1]);
    return `a nota nova foi conferida antes de a antiga sair${cleanRename ? "" : "; a troca de nome deu erro e funcionou"}`;
  } },
  { label: "Ler de volta", run: async () => { same(await tablet.readBack(cableName), notes[1]); return "os bytes são os da nota nova; no Manta, ela deve mostrar 1 2"; } },
  { label: "Apagar a nota de teste", run: async () => { const gone = await tablet.removeOwn(); await tablet.close(); return `apagou ${gone} nota deste teste`; } },
]);
cableButtons[0].disabled = false;

$("copy").addEventListener("click", async () => {
  await navigator.clipboard.writeText([...report].map(([label, text]) => `${label}: ${text}`).join("\n"));
  $("copy-result").textContent = "Copiado.";
});
addEventListener("pagehide", () => { stopWatching(); cloud.abandon(); });
document.documentElement.dataset.ready = "true";
