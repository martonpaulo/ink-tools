import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import test from "node:test";
import { Cloud, parse } from "../extension/cloud.js";
import { loadNotes, newName } from "../extension/guard.js";
import { md5 } from "../extension/hash.js";
import { Tablet } from "../extension/mtp.js";
import { ACCOUNT, CODE, FakeCloud, PASSWORD } from "./fake-cloud.mjs";
import { FakeTablet } from "./fake-tablet.mjs";

const notes = await loadNotes(async (path) => new Uint8Array(fs.readFileSync(new URL(`../extension/${path}`, import.meta.url))));
const foreign = { bytes: new Uint8Array([1, 2, 3]), md5: md5(new Uint8Array([1, 2, 3])) };
const refused = { name: "Refused" };
async function signedIn() {
  const service = new FakeCloud(), cloud = new Cloud(service.fetcher());
  assert.equal(await cloud.signIn(ACCOUNT, PASSWORD), "code");
  await cloud.enterCode(CODE);
  return { service, cloud };
}
async function connected(options) {
  const device = new FakeTablet(), tablet = new Tablet(device, options);
  await tablet.open();
  return { device, tablet };
}

test("md5 equals the platform's, at every padding length and on a real note", () => {
  for (const bytes of [...Array.from({ length: 130 }, (_, n) => new Uint8Array(n).fill(n)), notes[1].bytes]) {
    assert.equal(md5(bytes), createHash("md5").update(bytes).digest("hex"));
  }
});

test("an identifier past 2^53 keeps every digit", () => {
  assert.deepEqual(parse('{"id":900719925474099301,"size":12}'), { id: "900719925474099301", size: 12 });
});

test("the cloud steps pass in order and leave other notes alone", async () => {
  const { service, cloud } = await signedIn();
  assert.equal(await cloud.count(), 1);
  const name = newName();
  await cloud.create(name, notes[0]);
  assert.equal(md5(await cloud.download()), notes[0].md5);
  assert.deepEqual(await cloud.replace(notes[1]), { sameNote: true });
  assert.equal(md5(await cloud.download()), notes[1].md5);
  assert.deepEqual([...service.files.keys()], ["someone-elses.note", name]);
  assert.equal(await cloud.signOut(), true);
  assert.equal(cloud.signedIn, false);
});

test("the password reaches one host once, only as its salted digest, and the token never reaches storage", async () => {
  const { service, cloud } = await signedIn();
  await cloud.create(newName(), notes[0]);
  await cloud.download();
  const all = service.requests.map((r) => JSON.stringify(r));
  assert.ok(!all.some((r) => r.includes(PASSWORD) || r.includes(md5(new TextEncoder().encode(PASSWORD)))));
  const signIns = service.requests.filter((r) => r.path.endsWith("login/new"));
  assert.equal(signIns.length, 1);
  assert.equal(signIns[0].host, "viewer.supernote.com");
  const storage = service.requests.filter((r) => r.host.endsWith("amazonaws.com"));
  assert.ok(storage.length >= 2 && !storage.some((r) => JSON.stringify(r).includes(service.issued[0])));
});

test("a failed sign-in is not sent again, and its message shows no personal data", async () => {
  const service = new FakeCloud(), cloud = new Cloud(service.fetcher());
  await assert.rejects(cloud.signIn(ACCOUNT, "wrong"), (error) => error.code === "E0019" && !error.message.includes(ACCOUNT));
  assert.equal(service.requests.filter((r) => r.path.endsWith("login/new")).length, 1);
});

test("the cloud guard refuses every write but this trial's own note", async () => {
  const { service, cloud } = await signedIn();
  const before = service.requests.length;
  const apply = (path, fileName) => cloud.post("file/3/files/upload/apply", { path, fileName, size: 1 });
  await assert.rejects(apply("NOTE/Note/", newName()), refused);
  await assert.rejects(apply("NOTE/Note/Tests/", "someone-elses.note"), refused);
  await assert.rejects(apply("NOTE/Note/Tests/", "../Diary.note"), refused);
  await assert.rejects(cloud.post("file/2/files/upload/finish", { path: "NOTE/Note/Tests/", fileName: newName(), content_hash: foreign.md5 }), refused);
  await assert.rejects(cloud.post("file/3/files/delete_folder_v3", { id: "1" }), refused);
  await assert.rejects(cloud.create(newName(), foreign), refused);
  await assert.rejects(cloud.create("someone-elses.note", notes[0]), refused);
  await assert.rejects(cloud.replace(notes[1]), refused);
  assert.ok(!service.requests.slice(before).some((r) => /upload|delete/.test(r.path) || r.method === "PUT"));
  assert.equal(String(service.files.get("someone-elses.note").bytes), "not ours");
});

test("a note changed elsewhere is not replaced", async () => {
  const { service, cloud } = await signedIn();
  const name = newName();
  await cloud.create(name, notes[0]);
  service.files.get(name).bytes = Buffer.from("edited on the tablet");
  await assert.rejects(cloud.replace(notes[1]), refused);
  assert.equal(String(service.files.get(name).bytes), "edited on the tablet");
});

test("an ended session is told as one, a session still accepted fails the last step", async () => {
  const first = await signedIn();
  first.service.sessions.clear();
  await assert.rejects(first.cloud.count(), (error) => error.sessionGone);
  const second = await signedIn();
  second.service.revokeOnSignOut = false;
  assert.equal(await second.cloud.signOut(), false);
});

test("the cable steps replace and remove only their own note", async () => {
  const { device, tablet } = await connected();
  const name = newName();
  device.renameAnswersError = true; // as the Manta answers
  await tablet.create(name, notes[0]);
  assert.deepEqual(await tablet.replace(name, notes[1]), { cleanRename: false });
  assert.equal(md5(await tablet.readBack(name)), notes[1].md5);
  assert.equal(await tablet.count(), 2);
  assert.equal(await tablet.removeOwn(), 1);
  assert.deepEqual([...device.objects.values()].map((o) => o.name), ["Note", "Diary.note", "Tests", "Fixtures.note"]);
});

test("a cable pulled while the new note is written leaves the old one whole, and it can still be removed", async () => {
  const madeNames = new Set();
  const { device, tablet } = await connected({ madeNames });
  const name = newName();
  await tablet.create(name, notes[0]);
  device.unplugAt = 0x100d;
  await assert.rejects(tablet.replace(name, notes[1]), { name: "CableError" });
  assert.equal(md5(device.named(name).bytes), notes[0].md5);
  device.unplugAt = null;
  const again = new Tablet(device, { madeNames });
  await again.open();
  assert.equal(await again.removeOwn(), 2);
  assert.deepEqual([...device.objects.values()].map((o) => o.name), ["Note", "Diary.note", "Tests", "Fixtures.note"]);
});

test("the cable guard refuses every change but this trial's own note", async () => {
  const { device, tablet } = await connected();
  const sent = device.log.length;
  await assert.rejects(tablet.call(0x100b, [device.personal, 0]), refused);
  await assert.rejects(tablet.call(0x100b, [device.fixtures, 0]), refused);
  await assert.rejects(tablet.call(0x9804, [device.fixtures, 0xdc07], new Uint8Array(3)), refused);
  await assert.rejects(tablet.call(0x100d, [], notes[0].bytes), refused);
  await assert.rejects(tablet.call(0x100c, [0x10001, device.root], new Uint8Array(60)), refused);
  await assert.rejects(tablet.call(0x100f, [0x10001]), refused); // format the storage
  await assert.rejects(tablet.create("Fixtures.note", notes[0]), refused);
  await assert.rejects(tablet.create(newName(), foreign), refused);
  assert.equal(device.log.slice(sent).length, 0);
});

test("a tablet that stops answering ends the step", async () => {
  const { device, tablet } = await connected({ timeout: 20 });
  device.transferIn = () => new Promise(() => {});
  await assert.rejects(tablet.count(), { name: "CableError" });
});
