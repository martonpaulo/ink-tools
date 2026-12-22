// The Supernote Cloud calls this trial makes. The protocol (sign-in, device files, change channel) is
// ported from altessa-s/sncloud-swift, at the commit in NOTICE.md, MIT License, Copyright (c) 2026 ALTESSA
// SOLUTIONS INC. The full licence text is in NOTICE.md.
import { channelSignature, md5, passwordDigest } from "./hash.js";
import { CLOUD_FOLDER, Refused, checkContent, checkName } from "./guard.js";

export const API = "https://viewer.supernote.com/api/";
const SOCKET = "wss://app-wss-file.supernote.com/socket.io/";
const TIMEOUT_MS = 30_000;
const PLATFORM = "MACOS";
const UPLOAD_FOLDER = `${CLOUD_FOLDER.slice(1)}/`;

const PATHS = {
  salt: "official/user/query/random/code",
  signIn: "official/user/account/login/new",
  mailCode: "user/mail/validcode",
  checkCode: "user/check/validcode",
  codeSignIn: "user/sms/login",
  signOut: "user/logout",
  list: "file/2/files/list_folder",
  find: "file/3/files/query/by/path_v3",
  download: "file/3/files/download_v3",
  apply: "file/3/files/upload/apply",
  finish: "file/2/files/upload/finish",
};
const KNOWN = new Set(Object.values(PATHS));
const SESSION_GONE = new Set(["E0712", "E0085"]);

/** A failure told by its code alone: the service's own sentence may carry personal data. */
export class CloudError extends Error {
  constructor(code, where) { super(`${code} em ${where}`); this.name = "CloudError"; this.code = code; }
  get sessionGone() { return this.code === "HTTP 401" || SESSION_GONE.has(this.code); }
}

/** JSON with the identifiers past 2^53 kept as text, digit by digit. */
export function parse(text) {
  return JSON.parse(text, (_, value, context) =>
    typeof value === "number" && !Number.isSafeInteger(value) && /^\d+$/.test(context?.source ?? "")
      ? context.source : value);
}

export class Cloud {
  #fetch; #token = null; #pending = null; #made = null;
  #device = crypto.randomUUID(); #started = String(Date.now());

  constructor(fetcher = (...args) => fetch(...args)) { this.#fetch = fetcher; }

  get signedIn() { return this.#token !== null; }
  get madeName() { return this.#made?.name ?? null; }

  // The only door to the service. A write passes only for this trial's own note.
  async post(path, body, { announce = false } = {}) {
    if (!KNOWN.has(path)) throw new Refused("a página não conhece esta chamada");
    if (path === PATHS.apply || path === PATHS.finish) {
      if (body.path !== UPLOAD_FOLDER) throw new Refused("a pasta não é Note/Tests");
      checkName(body.fileName);
      if (path === PATHS.finish) checkContent(body.content_hash);
    }
    const headers = {
      "Content-Type": "application/json", version: "202407", equipmentNo: `${PLATFORM}_${this.#device}`,
    };
    if (this.#token) {
      headers["x-access-token"] = this.#token;
      // The service hides a change from the device its `channel` names; without it, the change is announced to us too.
      if (path.startsWith("file/") && !announce) headers.channel = `${this.#token}_${PLATFORM}${this.#device}_${this.#started}`;
    }
    const response = await this.#send(API + path, { method: "POST", headers, body: JSON.stringify(body), redirect: "error" }, path);
    let answer = null;
    try { answer = parse(await response.text()); } catch { /* told below by the status */ }
    const code = answer?.errorCode?.trim?.() || "";
    if (response.status >= 500 || (!response.ok && !code)) throw new CloudError(`HTTP ${response.status}`, path);
    if (!answer) throw new CloudError("resposta que não é JSON", path);
    if (!response.ok || !(answer.success ?? code === "")) throw new CloudError(code || "recusa sem código", path);
    return answer;
  }

  async #send(url, options, where) {
    try {
      return await this.#fetch(url, { ...options, credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      throw new CloudError(error.name === "TimeoutError" ? "sem resposta em 30 s" : "sem conexão, ou bloqueado pelo navegador", where);
    }
  }

  /** One sign-in, never repeated here. Answers "in" or "code", when a code was sent by email. */
  async signIn(account, password) {
    this.#token = null; this.#pending = null;
    const { randomCode, timestamp } = await this.post(PATHS.salt, { account, countryCode: null });
    if (typeof randomCode !== "string") throw new CloudError("resposta sem o código da senha", PATHS.salt);
    const digest = await passwordDigest(password, randomCode);
    try {
      const { token } = await this.post(PATHS.signIn, {
        account, equipment: 2, loginMethod: 2, password: digest, countryCode: null, equipmentNo: null,
        timestamp, browser: null, language: "EN", devices: PLATFORM,
      });
      this.#keep(token, PATHS.signIn);
      return "in";
    } catch (error) {
      if (error.code !== "E1760") throw error;
    }
    const { validCodeKey } = await this.post(PATHS.mailCode, { email: account, language: "EN" });
    this.#pending = { email: account, validCodeKey };
    return "code";
  }

  async enterCode(validCode) {
    if (!this.#pending) throw new CloudError("nenhum código pedido", PATHS.checkCode);
    const { email, validCodeKey } = this.#pending;
    await this.post(PATHS.checkCode, { validCode, validCodeKey });
    const { token } = await this.post(PATHS.codeSignIn, {
      countryCode: null, equipment: 2, telephone: null, validCode, validCodeKey, devices: PLATFORM, email,
    });
    this.#keep(token, PATHS.codeSignIn);
    this.#pending = null;
  }

  #keep(token, where) {
    if (typeof token !== "string" || !token) throw new CloudError("resposta sem sessão", where);
    this.#token = token;
  }

  get #body() { return { equipmentNo: `${PLATFORM}-${this.#device}` }; }

  async count() {
    const { entries } = await this.post(PATHS.list, { ...this.#body, path: CLOUD_FOLDER, recursive: false });
    return (entries ?? []).length;
  }

  async #find(name) {
    const { entriesVO } = await this.post(PATHS.find, { ...this.#body, path: `${CLOUD_FOLDER}/${name}` });
    return entriesVO ?? null;
  }

  async create(name, note) {
    checkName(name);
    if (this.#made) throw new Refused("este teste já criou a sua nota");
    if (await this.#find(name)) throw new Refused("já existe uma nota com esse nome");
    this.#made = { name, ...await this.#upload(name, note) };
  }

  /** Replaces the note this page made, and only while the cloud still holds the bytes it wrote. */
  async replace(note, options) {
    if (!this.#made) throw new Refused("este teste ainda não criou uma nota");
    const { name, id, md5: hash } = this.#made;
    const now = await this.#find(name);
    if (!now || String(now.id) !== id) throw new Refused("a nota na nuvem não é a que este teste criou");
    const held = now.content_hash?.toLowerCase() || md5(await this.download());
    if (held !== hash) throw new Refused("a nota mudou em outro lugar depois do último envio");
    const stored = await this.#upload(name, note, options);
    this.#made = { name, id, md5: note.md5 };
    return { sameNote: stored.id === id };
  }

  async #upload(name, note, options) {
    checkName(name); checkContent(note.md5);
    const slot = await this.post(PATHS.apply, { ...this.#body, path: UPLOAD_FOLDER, fileName: name, size: note.bytes.length });
    const target = slot.url || slot.s3Url;
    if (!target || !slot.s3Authorization) throw new CloudError("outro tipo de armazenamento", PATHS.apply);
    const url = storageAddress(target);
    const stored = await this.#send(url.href, {
      method: "PUT", redirect: "error", body: note.bytes,
      headers: {
        Authorization: slot.s3Authorization, "x-amz-content-sha256": "UNSIGNED-PAYLOAD",
        ...((slot.xamzDate ?? slot.xAmzDate) && { "x-amz-date": slot.xamzDate ?? slot.xAmzDate }),
      },
    }, `armazenamento ${url.host}`);
    if (!stored.ok) throw new CloudError(`HTTP ${stored.status}`, `armazenamento ${url.host}`);
    const innerName = slot.innerName || decodeURIComponent(url.pathname.split("/").pop());
    const entry = await this.post(PATHS.finish, {
      ...this.#body, path: UPLOAD_FOLDER, fileName: name, content_hash: note.md5, innerName, size: note.bytes.length,
    }, options);
    if (entry.id == null) throw new CloudError("resposta sem identificador", PATHS.finish);
    return { id: String(entry.id), md5: note.md5 };
  }

  /** The bytes of this trial's own note, checked against the hash the service declares. */
  async download() {
    if (!this.#made) throw new Refused("este teste ainda não criou uma nota");
    const link = await this.post(PATHS.download, { ...this.#body, id: this.#made.id });
    const url = storageAddress(link.url);
    const response = await this.#send(url.href, { method: "GET" }, `armazenamento ${url.host}`);
    if (!response.ok) throw new CloudError(`HTTP ${response.status}`, `armazenamento ${url.host}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (link.content_hash && md5(bytes) !== link.content_hash.toLowerCase()) throw new CloudError("os bytes não conferem", "download");
    return bytes;
  }

  /** Signs out, then proves that the service refuses the old session. */
  async signOut() {
    if (!this.#token) throw new CloudError("nenhuma sessão aberta", PATHS.signOut);
    try {
      await this.post(PATHS.signOut, {});
      try { await this.count(); } catch (error) { if (error.sessionGone) return true; throw error; }
      return false;
    } finally { this.forget(); }
  }

  /** For a tab that closes: one last sign-out that nobody waits for. */
  abandon() {
    if (!this.#token) return;
    const headers = { "Content-Type": "application/json", version: "202407", equipmentNo: `${PLATFORM}_${this.#device}` };
    headers["x-access-token"] = this.#token;
    void this.#fetch(API + PATHS.signOut, {
      method: "POST", keepalive: true, credentials: "omit", redirect: "error", body: "{}", headers,
    }).catch(() => {});
    this.forget();
  }

  forget() { this.#token = null; this.#pending = null; }

  /** Opens the change channel. `on(kind, name)` gets "aberto", "conectado", "mudança" and "fechado". */
  async watch(on, Socket = WebSocket) {
    if (!this.#token) throw new CloudError("nenhuma sessão aberta", "aviso de mudança");
    const type = `${PLATFORM}${this.#device}`;
    const query = new URLSearchParams({
      type, random: this.#started, EIO: "3", transport: "websocket",
      sign: await channelSignature(`${this.#token}_${type}_${this.#started}`),
    });
    query.set("token", this.#token);
    const socket = new Socket(`${SOCKET}?${query}`);
    let beat;
    const emit = (event, text) => socket.send(`42${JSON.stringify([event, text])}`);
    socket.onopen = () => on("aberto");
    socket.onclose = (event) => { clearInterval(beat); on("fechado", String(event.code)); };
    socket.onmessage = ({ data }) => {
      const text = String(data);
      if (text[0] === "0") {
        const every = Math.min(Math.max(JSON.parse(text.slice(1)).pingInterval ?? 25_000, 1_000), 60_000);
        clearInterval(beat);
        beat = setInterval(() => { socket.send("2"); emit("ratta_ping", "ping"); }, every);
      } else if (text.startsWith("40")) {
        on("conectado"); emit("ratta_ping", "ping");
      } else if (text.startsWith("42")) {
        const [event, argument] = JSON.parse(text.slice(text.indexOf("[")));
        if (event !== "ServerMessage" || !String(argument).startsWith("{")) return;
        const message = parse(argument);
        if (String(message.code) !== "200") { on("recusado", String(message.code)); return; }
        emit(event, "Received");
        for (const change of message.data ?? []) on("mudança", change.originalName ?? "");
      } else if (text.startsWith("44")) on("recusado", "44");
    };
    return () => { clearInterval(beat); socket.close(); };
  }
}

function storageAddress(text) {
  const url = new URL(text);
  if (url.protocol !== "https:" || !/\.(amazonaws|supernote)\.com$/.test(url.hostname)) {
    throw new CloudError("armazenamento fora do previsto", url.host);
  }
  return url;
}
