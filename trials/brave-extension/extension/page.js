import { Cloud, CloudError } from "./cloud.js";
import { CableError, SUPERNOTE_USB, Tablet } from "./mtp.js";
import { Refused, loadNotes, newName } from "./guard.js";
import { md5 } from "./hash.js";

const MAX_TRIES = 3; // the service locks an account after six wrong passwords
const $ = (id) => document.getElementById(id);
const report = new Map();
const cloud = new Cloud();
const [first, second] = await loadNotes(async (path) => new Uint8Array(await (await fetch(chrome.runtime.getURL(path))).arrayBuffer()));

const WRONG_SIGN_IN = "wrong email or password", WRONG_CODE = "wrong or expired code", ENDED = "the session ended";
const CODES = {
  E0019: WRONG_SIGN_IN, E0708: WRONG_SIGN_IN, E0711: WRONG_SIGN_IN,
  E0709: "the account is off", E0710: "the account is locked", E0061: "the account was deleted",
  E1756: WRONG_CODE, E0101: WRONG_CODE, E0318: "the cloud has no folder Note/Tests",
  E0712: ENDED, E0085: ENDED, "HTTP 401": ENDED, "HTTP 403": "the service refused the extension",
};
function explain(error) {
  if (error instanceof CloudError) return `${CODES[error.code] ?? "the cloud refused"} (${error.message})`;
  if (error instanceof CableError || error instanceof Refused) return error.message;
  if (error?.name === "NotFoundError") return "no tablet was picked";
  if (error?.name === "SecurityError" || error?.name === "NetworkError") return `another program holds the tablet (${error.name})`;
  return `an error of the page (${error?.name ?? "unknown"})`;
}

function show(place, label, good, text) {
  place.textContent = `${good === null ? "" : good ? "Passed: " : "Failed: "}${text}`;
  place.className = `result ${good === null ? "" : good ? "good" : "bad"}`;
  if (good !== null) report.set(label, place.textContent);
}

/** Buttons in order: each passed step opens the next. A failed one can be pressed again. */
function steps(prefix, items) {
  const buttons = items.map(({ label, run, again }, index) => {
    const item = document.createElement("li");
    const button = Object.assign(document.createElement("button"), { type: "button", textContent: label, disabled: true, id: `${prefix}-${index + 1}` });
    const place = Object.assign(document.createElement("p"), { className: "result", id: `${prefix}-${index + 1}-result` });
    place.setAttribute("role", "status");
    item.append(button, place);
    $(`${prefix}-steps`).append(item);
    button.press = async () => {
      button.disabled = true;
      show(place, "", null, "Wait…");
      const start = performance.now();
      try {
        const said = await run();
        show(place, `${prefix}: ${label}`, true, `${said} (${Math.round(performance.now() - start)} ms)`);
        button.disabled = !again;
        if (index + 1 < buttons.length) buttons[index + 1].disabled = false;
        return true;
      } catch (error) {
        show(place, `${prefix}: ${label}`, false, explain(error));
        button.disabled = false;
        return false;
      }
    };
    button.addEventListener("click", () => button.press());
    return button;
  });
  return buttons;
}

const same = (bytes, note) => { if (md5(bytes) !== note.md5) throw new CloudError("the bytes differ", "the read"); };

const cloudButtons = steps("cloud", [
  { label: "List", run: async () => `items in Note › Tests: ${await cloud.count()}` },
  { label: "Make the trial note and download it", run: async () => {
    if (!cloud.madeName) await cloud.create(newName(), first);
    same(await cloud.download(), first);
    return `made ${cloud.madeName}, the same bytes came back`;
  } },
  { label: "Replace the note", run: async () => {
    const { sameNote } = await cloud.replace(second);
    return `${sameNote ? "replaced in place, with no copy" : "replaced, under another identifier"}; the tablet should show 1 2`;
  } },
  { label: "Read it back", run: async () => { same(await cloud.download(), second); return "the bytes are the new note's"; } },
  { label: "End the session", run: async () => {
    if (!await cloud.signOut()) throw new CloudError("the service still accepts the old session", "the sign-out");
    return "signed out, and the service refuses the old session";
  } },
]);

const signInPlace = $("sign-in-result");
async function signedIn() {
  show(signInPlace, "cloud: Sign in", true, "the extension signed in");
  $("code-form").hidden = true;
  const end = cloudButtons.at(-1);
  // The steps run by themselves: a first run by hand ended the session before them.
  for (const button of cloudButtons) if (button !== end && !await button.press()) break;
  end.disabled = false;
}
/** A form that sends once for each press, at most MAX_TRIES times. */
function form(id, send) {
  let tries = 0;
  $(id).addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.target.querySelector("button");
    if (button.disabled) return;
    button.disabled = true; tries++;
    try { await send(); } catch (error) {
      show(signInPlace, "cloud: Sign in", false, explain(error) + (tries < MAX_TRIES ? "" : ". Stop here."));
      button.disabled = tries >= MAX_TRIES;
    }
  });
}
form("sign-in", async () => {
  const account = $("account").value.trim(), password = $("password").value;
  $("password").value = "";
  show(signInPlace, "", null, "Wait…");
  const outcome = await cloud.signIn(account, password);
  $("account").value = "";
  $("sign-in").hidden = true;
  if (outcome === "in") { await signedIn(); return; }
  show(signInPlace, "", null, "The password was accepted. Type the code from the email.");
  $("code-form").hidden = false; $("code").focus();
});
form("code-form", async () => {
  const code = $("code").value.trim();
  $("code").value = "";
  await cloud.enterCode(code);
  await signedIn();
});

let tablet = null;
const cableName = newName(), madeNames = new Set();
const cableButtons = steps("cable", [
  { label: "Pick the tablet", again: true, run: async () => {
    const [known] = await navigator.usb.getDevices();
    const device = known ?? await navigator.usb.requestDevice({ filters: [SUPERNOTE_USB] });
    await tablet?.close();
    tablet = new Tablet(device, { madeNames });
    await tablet.open();
    return `${known ? "Brave remembered the tablet" : "picked"}; items in Note › Tests: ${await tablet.count()}`;
  } },
  { label: "Write the trial note", run: async () => {
    cableButtons.at(-1).disabled = false; // its own note can go whatever happens next
    await tablet.create(cableName, first);
    return `wrote ${cableName}`;
  } },
  { label: "Replace the note", run: async () => {
    const { cleanRename } = await tablet.replace(cableName, second);
    return `the new note was compared before the old one went${cleanRename ? "" : "; the rename answered an error and worked"}`;
  } },
  { label: "Read it back", run: async () => { same(await tablet.readBack(cableName), second); return "the bytes are the new note's; the tablet should show 1 2"; } },
  { label: "Delete the trial note", run: async () => { const gone = await tablet.removeOwn(); await tablet.close(); return `deleted ${gone} of this trial's notes`; } },
]);
cableButtons[0].disabled = false;

$("copy").addEventListener("click", async () => {
  await navigator.clipboard.writeText([...report].map(([label, text]) => `${label}: ${text}`).join("\n"));
  $("copy-result").textContent = "Copied.";
});
addEventListener("pagehide", () => cloud.abandon());
document.documentElement.dataset.ready = "true";
