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
import { BRAVE, WAIT } from "../open.mjs";
import { drive } from "./driver.mjs";
import { ACCOUNT, CODE, FakeCloud, PASSWORD } from "./fake-cloud.mjs";

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "ink-tools-fake-cloud-"));
let service, server, args;
const needsBrave = { skip: fs.existsSync(BRAVE) ? false : "no Brave on this computer; BRAVE=<path> names one" };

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
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const at = `127.0.0.1:${server.address().port}`;
  args = [`--host-resolver-rules=MAP * ${at}`, "--ignore-certificate-errors"];
});
after(() => { server.closeAllConnections(); server.close(); fs.rmSync(folder, { recursive: true }); });

const filesOf = (profile) => fs.readdirSync(profile, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name));

test("every cloud step passes, and the profile holds no secret and is deleted", needsBrave, async () => {
  service = new FakeCloud();
  const run = await drive({ args });
  const { profile } = run.brave;
  try {
    await run.fill("sign-in", { account: ACCOUNT, password: PASSWORD });
    await run.until("!document.getElementById('code-form').hidden");
    assert.equal(await run.evaluate("document.getElementById('password').value + document.getElementById('account').value"), "");
    await run.fill("code-form", { code: CODE });
    for (const step of [1, 2, 3, 4]) await run.until(`/^Passed/.test(document.getElementById('cloud-${step}-result').textContent)`); // they run by themselves
    if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, "cloud.png"), await run.shot());
    assert.match(await run.press("cloud-5"), /^Passed/);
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

test("a wrong password is sent once and told plainly", needsBrave, async () => {
  service = new FakeCloud();
  const run = await drive({ args });
  try {
    await run.fill("sign-in", { account: ACCOUNT, password: "wrong" });
    await run.until("/^Failed/.test(document.getElementById('sign-in-result').textContent)");
    assert.match(await run.text("sign-in-result"), /wrong email or password/);
    assert.equal(service.requests.filter((r) => r.path.endsWith("login/new")).length, 1);
  } finally { await run.brave.finish(); }
});

test("a tab closed in the middle signs out", needsBrave, async () => {
  service = new FakeCloud(); service.wantCode = false;
  const run = await drive({ args });
  try {
    await run.fill("sign-in", { account: ACCOUNT, password: PASSWORD });
    await run.until("/^Passed/.test(document.getElementById('sign-in-result').textContent)");
    assert.equal(service.sessions.size, 1);
    await run.brave.send("Target.closeTarget", { targetId: run.targetId });
    await run.page.close;
    for (const end = Date.now() + WAIT.signOut; service.sessions.size && Date.now() < end;) await new Promise((r) => setTimeout(r, 50));
    assert.equal(service.sessions.size, 0);
  } finally { await run.brave.finish(); }
});
