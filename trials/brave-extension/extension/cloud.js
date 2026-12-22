// The Supernote Cloud calls this trial makes. The protocol (sign-in, device files) is
// ported from altessa-s/sncloud-swift, at the commit in NOTICE.md, MIT License, Copyright (c) 2026 ALTESSA
// SOLUTIONS INC. The full licence text is in NOTICE.md.
import { md5, passwordDigest } from "./hash.js";
import { CLOUD_FOLDER, Refused, checkContent, checkName } from "./guard.js";

export const API = "https://viewer.supernote.com/api/";
const TIMEOUT_MS = 30_000, SERVER_ERROR = 500;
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
  constructor(code, where) { super(`${code} in ${where}`); this.name = "CloudError"; this.code = code; }
  get sessionGone() { return this.code === "HTTP 401" || SESSION_GONE.has(this.code); }
}

const httpError = (response, where) => new CloudError("HTTP " + response.status, where);
const storage = (url) => `the storage ${url.host}`;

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
  async post(path, body) {
    if (!KNOWN.has(path)) throw new Refused("the client does not know this call");
    if (path === PATHS.apply || path === PATHS.finish) {
      if (body.path !== UPLOAD_FOLDER) throw new Refused("the folder is not Note/Tests");
      checkName(body.fileName);
      if (path === PATHS.finish) checkContent(body.content_hash);
    }
    const headers = {
      "Content-Type": "application/json", version: "202407", equipmentNo: `${PLATFORM}_${this.#device}`,
    };
    if (this.#token) {
      headers["x-access-token"] = this.#token;
      if (path.startsWith("file/")) headers.channel = `${this.#token}_${PLATFORM}${this.#device}_${this.#started}`;
    }
    const response = await this.#send(API + path, { method: "POST", headers, body: JSON.stringify(body), redirect: "error" }, path);
    let answer = null;
    try { answer = parse(await response.text()); } catch { /* told below by the status */ }
    const code = answer?.errorCode?.trim?.() || "";
    if (response.status >= SERVER_ERROR || (!response.ok && !code)) throw httpError(response, path);
    if (!answer) throw new CloudError("an answer that is not JSON", path);
    if (!response.ok || !(answer.success ?? code === "")) throw new CloudError(code || "a refusal with no code", path);
    return answer;
  }

  async #send(url, options, where) {
    try {
      return await this.#fetch(url, { ...options, credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      throw new CloudError(error.name === "TimeoutError" ? "no answer in time" : "no connection, or blocked by the browser", where);
    }
  }

  /** One sign-in, never repeated here. Answers "in" or "code", when a code was sent by email. */
  async signIn(account, password) {
    this.#token = null; this.#pending = null;
    const { randomCode, timestamp } = await this.post(PATHS.salt, { account, countryCode: null });
    if (typeof randomCode !== "string") throw new CloudError("an answer with no salt", PATHS.salt);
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
    if (!this.#pending) throw new CloudError("no code was asked for", PATHS.checkCode);
    const { email, validCodeKey } = this.#pending;
    await this.post(PATHS.checkCode, { validCode, validCodeKey });
    const { token } = await this.post(PATHS.codeSignIn, {
      countryCode: null, equipment: 2, telephone: null, validCode, validCodeKey, devices: PLATFORM, email,
    });
    this.#keep(token, PATHS.codeSignIn);
    this.#pending = null;
  }

  #keep(token, where) {
    if (typeof token !== "string" || !token) throw new CloudError("an answer with no session", where);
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
    if (this.#made) throw new Refused("this trial already made its note");
    if (await this.#find(name)) throw new Refused("a note with that name exists");
    this.#made = { name, ...await this.#upload(name, note) };
  }

  /** Replaces the note this page made, and only while the cloud still holds the bytes it wrote. */
  async replace(note) {
    if (!this.#made) throw new Refused("this trial made no note yet");
    const { name, id, md5: hash } = this.#made;
    const now = await this.#find(name);
    if (!now || String(now.id) !== id) throw new Refused("the note in the cloud is not the one this trial made");
    const held = now.content_hash?.toLowerCase() || md5(await this.download());
    if (held !== hash) throw new Refused("the note changed elsewhere since the last send");
    const stored = await this.#upload(name, note);
    this.#made = { name, id, md5: note.md5 };
    return { sameNote: stored.id === id };
  }

  async #upload(name, note) {
    checkName(name); checkContent(note.md5);
    const slot = await this.post(PATHS.apply, { ...this.#body, path: UPLOAD_FOLDER, fileName: name, size: note.bytes.length });
    const target = slot.url || slot.s3Url;
    if (!target || !slot.s3Authorization) throw new CloudError("another kind of storage", PATHS.apply);
    const url = storageAddress(target);
    const stored = await this.#send(url.href, {
      method: "PUT", redirect: "error", body: note.bytes,
      headers: {
        Authorization: slot.s3Authorization, "x-amz-content-sha256": "UNSIGNED-PAYLOAD",
        ...((slot.xamzDate ?? slot.xAmzDate) && { "x-amz-date": slot.xamzDate ?? slot.xAmzDate }),
      },
    }, storage(url));
    if (!stored.ok) throw httpError(stored, storage(url));
    const innerName = slot.innerName || decodeURIComponent(url.pathname.split("/").pop());
    const entry = await this.post(PATHS.finish, {
      ...this.#body, path: UPLOAD_FOLDER, fileName: name, content_hash: note.md5, innerName, size: note.bytes.length,
    });
    if (entry.id == null) throw new CloudError("an answer with no identifier", PATHS.finish);
    return { id: String(entry.id), md5: note.md5 };
  }

  /** The bytes of this trial's own note, checked against the hash the service declares. */
  async download() {
    if (!this.#made) throw new Refused("this trial made no note yet");
    const link = await this.post(PATHS.download, { ...this.#body, id: this.#made.id });
    const url = storageAddress(link.url);
    const response = await this.#send(url.href, { method: "GET" }, storage(url));
    if (!response.ok) throw httpError(response, storage(url));
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (link.content_hash && md5(bytes) !== link.content_hash.toLowerCase()) throw new CloudError("the bytes differ", "download");
    return bytes;
  }

  /** Signs out, then proves that the service refuses the old session. */
  async signOut() {
    if (!this.#token) throw new CloudError("no open session", PATHS.signOut);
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
}

function storageAddress(text) {
  const url = new URL(text);
  if (url.protocol !== "https:" || !/\.(amazonaws|supernote)\.com$/.test(url.hostname)) {
    throw new CloudError("an unexpected storage host", url.host);
  }
  return url;
}
