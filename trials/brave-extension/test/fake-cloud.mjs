// A stand-in for the Supernote Cloud: sign-in with an emailed code, one folder, storage, the change
// channel. Every account, password and code here is made up.
import { createHash, createHmac, randomUUID } from "node:crypto";

export const ACCOUNT = "test@example.com", PASSWORD = "Synthetic-Passw0rd!", CODE = "482913";
const hash = (kind, value) => createHash(kind).update(value).digest("hex");
const FOLDER = "/NOTE/Note/Tests";

export class FakeCloud {
  requests = []; files = new Map(); sessions = new Set(); sockets = new Set(); salts = new Set();
  issued = []; nextId = 900719925474099301n; blobs = new Map(); revokeOnSignOut = true; wantCode = true;

  constructor() { this.add("someone-elses.note", Buffer.from("not ours")); }
  add(name, bytes) { this.files.set(name, { id: this.nextId++, bytes }); }

  /** Answers one HTTP request as `{ status, body, headers }`. */
  handle(host, method, path, headers, body) {
    this.requests.push({ host, method, path, headers, body: body.toString("latin1") });
    if (host.endsWith(".amazonaws.com")) return this.#storage(method, path, headers, body);
    if (headers.origin) return { status: 403, body: "" };
    const input = JSON.parse(body.toString() || "{}");
    const answer = this.#answer(path.replace(/^\/api\//, ""), input, headers);
    if (answer.status) return answer;
    // Identifiers travel as bare numbers, past what a JavaScript number holds.
    const json = JSON.stringify(answer, (_, v) => (typeof v === "bigint" ? `#${v}#` : v)).replace(/"#(\d+)#"/g, "$1");
    return { status: 200, body: json };
  }

  #storage(method, path, headers, body) {
    if (headers["x-access-token"]) return { status: 400, body: "token leaked to storage" };
    const key = path.slice(1).split("?")[0];
    if (method === "PUT") {
      if (headers.authorization !== `AWS4 ${key}`) return { status: 403, body: "" };
      this.blobs.set(key, body);
      return { status: 200, body: "" };
    }
    return this.blobs.has(key) ? { status: 200, body: this.blobs.get(key) } : { status: 404, body: "" };
  }

  #answer(path, input, headers) {
    const no = (errorCode) => ({ success: false, errorCode, errorMsg: `refused ${ACCOUNT}` });
    const open = () => { const token = `token-${randomUUID()}`; this.sessions.add(token); this.issued.push(token); return { success: true, token }; };
    if (path === "official/user/query/random/code") {
      const salt = randomUUID(); this.salts.add(salt);
      return { success: true, randomCode: salt, timestamp: 1797000000000 };
    }
    if (path === "official/user/account/login/new") {
      const good = [...this.salts].some((salt) => input.password === hash("sha256", hash("md5", PASSWORD) + salt));
      this.salts.clear();
      if (!good || input.account !== ACCOUNT) return no("E0019");
      return this.wantCode ? no("E1760") : open();
    }
    if (path === "user/mail/validcode") return { success: true, validCodeKey: "key-1" };
    if (path === "user/check/validcode") return input.validCode === CODE && input.validCodeKey === "key-1" ? { success: true } : no("E1756");
    if (path === "user/sms/login") return input.validCode === CODE ? open() : no("E1756");
    const token = headers["x-access-token"];
    if (!this.sessions.has(token)) return no("E0712");
    if (path === "user/logout") { if (this.revokeOnSignOut) this.sessions.delete(token); return { success: true }; }
    const name = input.path?.split("/").pop();
    const entry = (n) => { const f = this.files.get(n); return f && { tag: "file", id: f.id, name: n, path_display: FOLDER.slice(1), content_hash: hash("md5", f.bytes), size: f.bytes.length }; };
    if (path === "file/2/files/list_folder") return input.path === FOLDER ? { success: true, entries: [...this.files.keys()].map(entry) } : no("E0318");
    if (path === "file/3/files/query/by/path_v3") return { success: true, entriesVO: entry(name) ?? null };
    if (path === "file/3/files/download_v3") {
      const found = [...this.files].find(([, f]) => String(f.id) === input.id);
      if (!found) return no("E0318");
      this.blobs.set(`get-${input.id}`, found[1].bytes);
      return { success: true, url: `https://bucket.s3.eu-west-2.amazonaws.com/get-${input.id}?X-Amz-Signature=x`, content_hash: hash("md5", found[1].bytes) };
    }
    if (path === "file/3/files/upload/apply") {
      const key = `${randomUUID()}.note`;
      return { success: true, apiServer: "1", url: `https://bucket.s3.eu-west-2.amazonaws.com/${key}`, s3Authorization: `AWS4 ${key}`, xamzDate: "20261222T000000Z", innerName: key };
    }
    if (path === "file/2/files/upload/finish") {
      const bytes = this.blobs.get(input.innerName);
      if (!bytes || hash("md5", bytes) !== input.content_hash || bytes.length !== input.size) return no("E0324");
      const old = this.files.get(input.fileName);
      this.files.set(input.fileName, { id: old?.id ?? this.nextId++, bytes });
      if (!headers.channel) this.announce(input.fileName);
      return { success: true, ...entry(input.fileName) };
    }
    return no("E9999");
  }

  announce(originalName) {
    const message = JSON.stringify({ code: "200", msgType: "FILE-SYN", data: [{ messageType: "MODIFYFILE", fileType: "FILE", originalName }] });
    for (const send of this.sockets) send(`42${JSON.stringify(["ServerMessage", message])}`);
  }

  /** Whether a change channel with this address may open, by its token and signature. */
  accepts(url) {
    const q = new URL(url, "https://app-wss-file.supernote.com").searchParams;
    const mac = createHmac("sha256", "K+5xFzxbnB1iSZWqmu3Etw==").update(`${q.get("token")}_${q.get("type")}_${q.get("random")}`);
    return this.sessions.has(q.get("token")) && q.get("EIO") === "3" && q.get("sign") === mac.digest("base64").replace(/[^A-Za-z0-9]/g, "");
  }

  fetcher() {
    return async (address, options) => {
      const url = new URL(address);
      const headers = Object.fromEntries(Object.entries(options.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
      const { status, body } = this.handle(url.hostname, options.method ?? "GET", url.pathname + url.search, headers, Buffer.from(options.body ?? ""));
      return new Response(body, { status });
    };
  }
}
