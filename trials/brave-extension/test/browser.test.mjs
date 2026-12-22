// The unchanged extension in a real, headless Brave, against a stand-in for the cloud on this
// computer. Brave is told to find Supernote's hosts there, so no request leaves the machine.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { SIGN_OUT_MS } from "../open.mjs";
import { drive } from "./driver.mjs";
import { ACCOUNT, CODE, FakeCloud, PASSWORD } from "./fake-cloud.mjs";

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "ink-tools-fake-cloud-"));
let service, server, args;

/** The server's half of a WebSocket, for short text frames. */
function channel(socket, service) {
  const send = (text) => {
    const body = Buffer.from(text);
    const head = body.length < 126 ? Buffer.from([0x81, body.length]) : Buffer.from([0x81, 126, body.length >> 8, body.length & 255]);
    socket.write(Buffer.concat([head, body]));
  };
  socket.on("error", () => {});
  socket.on("close", () => service.sockets.delete(send));
  send('0{"sid":"1","pingInterval":1000,"pingTimeout":5000}');
  send("40");
  service.sockets.add(send);
}

before(async () => {
  const [key, cert] = [path.join(folder, "key.pem"), path.join(folder, "cert.pem")];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=fake-cloud", "-keyout", key, "-out", cert], { stdio: "ignore" });
  server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (request, response) => {
    const parts = [];
    request.on("data", (part) => parts.push(part));
    request.on("end", () => {
      const { status, body } = service.handle(request.headers.host, request.method, request.url, request.headers, Buffer.concat(parts));
      response.writeHead(status).end(body);
    });
  });
  server.on("upgrade", (request, socket) => {
    service.origin = request.headers.origin;
    if (!service.accepts(request.url)) { socket.end("HTTP/1.1 404 Not Found\r\n\r\n"); return; }
    const answer = createHash("sha1").update(`${request.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${answer}\r\n\r\n`);
    channel(socket, service);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const at = `127.0.0.1:${server.address().port}`;
  args = [`--host-resolver-rules=MAP * ${at}`, "--ignore-certificate-errors"];
});
after(() => { server.closeAllConnections(); server.close(); fs.rmSync(folder, { recursive: true }); });

const filesOf = (profile) => fs.readdirSync(profile, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name));

test("every cloud step passes, and the profile holds no secret and is deleted", async () => {
  service = new FakeCloud();
  const run = await drive({ args });
  const { profile } = run.brave;
  try {
    await run.fill("sign-in", { account: ACCOUNT, password: PASSWORD });
    await run.until("!document.getElementById('code-form').hidden");
    assert.equal(await run.evaluate("document.getElementById('password').value + document.getElementById('account').value"), "");
    await run.fill("code-form", { code: CODE });
    for (const step of [1, 2, 3, 4, 5]) await run.until(`/^Passou/.test(document.getElementById('cloud-${step}-result').textContent)`); // they run by themselves
    assert.match(service.origin, /^chrome-extension:/, "Brave sends Origin on a WebSocket whatever the rule says");
    if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, "cloud.png"), await run.shot());
    assert.match(await run.press("cloud-6"), /^Passou/);
    assert.equal(service.sessions.size, 0);
    const shown = await run.evaluate("document.documentElement.outerHTML");
    const md5 = createHash("md5").update(PASSWORD).digest("hex");
    const secrets = [ACCOUNT, PASSWORD, md5, CODE, ...service.issued];
    for (const secret of secrets) assert.ok(!shown.includes(secret), "the page shows a secret");
    await run.brave.quit();
    const files = filesOf(profile);
    assert.ok(files.length > 10);
    for (const file of files) {
      const bytes = fs.readFileSync(file);
      for (const secret of secrets) assert.ok(!bytes.includes(secret) && !bytes.includes(Buffer.from(secret, "utf16le")), `${file} holds a secret`);
    }
  } finally { await run.brave.finish(); }
  assert.ok(!fs.existsSync(profile));
});

test("a wrong password is sent once and told plainly", async () => {
  service = new FakeCloud();
  const run = await drive({ args });
  try {
    await run.fill("sign-in", { account: ACCOUNT, password: "wrong" });
    await run.until("/^Falhou/.test(document.getElementById('sign-in-result').textContent)");
    assert.match(await run.text("sign-in-result"), /e-mail ou senha errados/);
    assert.equal(service.requests.filter((r) => r.path.endsWith("login/new")).length, 1);
  } finally { await run.brave.finish(); }
});

test("a tab closed in the middle signs out", async () => {
  service = new FakeCloud(); service.wantCode = false;
  const run = await drive({ args });
  try {
    await run.fill("sign-in", { account: ACCOUNT, password: PASSWORD });
    await run.until("/^Passou/.test(document.getElementById('sign-in-result').textContent)");
    assert.equal(service.sessions.size, 1);
    await run.brave.send("Target.closeTarget", { targetId: run.targetId });
    await run.page.close;
    for (const end = Date.now() + SIGN_OUT_MS; service.sessions.size && Date.now() < end;) await new Promise((r) => setTimeout(r, 50));
    assert.equal(service.sessions.size, 0);
  } finally { await run.brave.finish(); }
});
