// The tablet's file service (MTP 1.1 over PTP) through WebUSB, only the calls this trial needs.
import { md5 } from "./hash.js";
import { Refused, checkContent, checkName } from "./guard.js";

export const SUPERNOTE_USB = { vendorId: 0x2207 };
const OP = {
  openSession: 0x1002, closeSession: 0x1003, storages: 0x1004, handles: 0x1007, info: 0x1008, read: 0x1009,
  remove: 0x100b, announce: 0x100c, write: 0x100d, setProperty: 0x9804,
};
const READS = new Set([OP.openSession, OP.closeSession, OP.storages, OP.handles, OP.info, OP.read]);
const COMMAND = 1, DATA = 2, RESPONSE = 3;
const OK = 0x2001, ALREADY_OPEN = 0x201e;
const HEADER = 12, CHUNK = 1 << 18, TIMEOUT_MS = 15_000;
const WORD = 4;
/** Where each field starts, in a block's header and in a file's description. */
const BLOCK_AT = { length: 0, type: 4, code: 6, id: 8 };
const INFO_AT = { storage: 0, format: 4, size: 8, parent: 38, name: 52 }, EMPTY_TEXTS = 3;
const ROOT = 0xffffffff, FOLDER = 0x3001, UNDEFINED_FORMAT = 0x3000, FILE_NAME = 0xdc07;

export class CableError extends Error {
  constructor(message) { super(message); this.name = "CableError"; }
}

const text = (value) => {
  const out = new DataView(new ArrayBuffer(1 + (value.length + 1) * 2));
  out.setUint8(0, value.length + 1);
  [...value].forEach((letter, i) => out.setUint16(1 + i * 2, letter.charCodeAt(0), true));
  return new Uint8Array(out.buffer);
};
const readText = (view, at) => {
  const length = view.getUint8(at);
  let value = "";
  for (let i = 0; i < length - 1; i++) value += String.fromCharCode(view.getUint16(at + 1 + i * 2, true));
  return value;
};
const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const words = (bytes) => {
  const view = viewOf(bytes);
  return Array.from({ length: view.getUint32(0, true) }, (_, i) => view.getUint32((i + 1) * WORD, true));
};

function fileInfo(storage, folder, name, size) {
  const label = text(name);
  const out = new Uint8Array(INFO_AT.name + label.length + EMPTY_TEXTS);
  const view = viewOf(out);
  view.setUint32(INFO_AT.storage, storage, true);
  view.setUint16(INFO_AT.format, UNDEFINED_FORMAT, true);
  view.setUint32(INFO_AT.size, size, true);
  view.setUint32(INFO_AT.parent, folder, true);
  out.set(label, INFO_AT.name); // the two dates and the keywords stay empty strings
  return out;
}

export class Tablet {
  #device; #interface = null; #in; #out; #packet; #transaction = 0; #left = new Uint8Array(0);
  #storage; #tests = null; #made = new Map(); #expected = null; #timeout; #madeNames;

  /** `madeNames` outlives a pulled cable, so the next connection still knows this trial's notes. */
  constructor(device, { timeout = TIMEOUT_MS, madeNames = new Set() } = {}) {
    this.#device = device; this.#timeout = timeout; this.#madeNames = madeNames;
  }

  async open() {
    const device = this.#device;
    await device.open();
    if (!device.configuration) await device.selectConfiguration(1);
    // The Manta's file service has no name here and a vendor class, as its adb service does; of the
    // two, only the file service has an endpoint for events.
    const found = device.configuration.interfaces.find(({ alternates: [a] }) =>
      a.endpoints.map((e) => e.type).sort().join() === "bulk,bulk,interrupt");
    if (!found) throw new CableError("the tablet does not show its file service");
    await device.claimInterface(found.interfaceNumber);
    this.#interface = found.interfaceNumber;
    const bulk = found.alternates[0].endpoints.filter((e) => e.type === "bulk");
    this.#in = bulk.find((e) => e.direction === "in").endpointNumber;
    this.#out = bulk.find((e) => e.direction === "out").endpointNumber;
    this.#packet = bulk.find((e) => e.direction === "out").packetSize;
    await this.call(OP.openSession, [1], null, [OK, ALREADY_OPEN]);
    await this.#findTests();
    for (const [name, handle] of this.#madeNames.size ? await this.#names() : []) {
      if (this.#madeNames.has(name)) this.#made.set(handle, { name, md5: md5(await this.read(handle)) });
    }
  }

  async close() {
    try { if (this.#interface !== null) await this.call(OP.closeSession, []); } catch { /* the cable may be gone */ }
    try { await this.#device.close(); } catch { /* as above */ }
    this.#interface = null;
  }

  async #findTests() {
    for (const storage of words((await this.call(OP.storages, [])).data)) {
      const note = await this.#child(storage, ROOT, "Note");
      const tests = note && await this.#child(storage, note, "Tests");
      if (tests) { this.#storage = storage; this.#tests = tests; return; }
    }
    throw new CableError("the tablet has no folder Note/Tests");
  }

  async #child(storage, parent, name) {
    for (const handle of words((await this.call(OP.handles, [storage, 0, parent])).data)) {
      const info = await this.info(handle);
      if (info.folder && info.name === name) return handle;
    }
    return null;
  }

  async info(handle) {
    const view = viewOf((await this.call(OP.info, [handle])).data);
    return { folder: view.getUint16(INFO_AT.format, true) === FOLDER, name: readText(view, INFO_AT.name) };
  }

  async #names() {
    const names = new Map();
    for (const handle of words((await this.call(OP.handles, [this.#storage, 0, this.#tests])).data)) {
      names.set((await this.info(handle)).name, handle);
    }
    return names;
  }

  async count() { return words((await this.call(OP.handles, [this.#storage, 0, this.#tests])).data).length; }

  /** Whether this trial may send `code`; every change of the tablet passes here, or is refused. */
  #allow(code, params, data) {
    if (READS.has(code)) return;
    if (code === OP.announce) {
      const view = viewOf(data);
      if (!this.#tests || params[0] !== this.#storage || params[1] !== this.#tests || view.getUint32(INFO_AT.parent, true) !== this.#tests) {
        throw new Refused("the folder is not Note/Tests");
      }
      checkName(readText(view, INFO_AT.name));
    } else if (code === OP.write) {
      if (this.#expected === null) throw new Refused("no note was announced");
      checkContent(md5(data));
    } else if (code === OP.remove || code === OP.setProperty) {
      if (!this.#made.has(params[0])) throw new Refused("this trial did not make this note");
      if (code === OP.remove && params[1]) throw new Refused("one note is deleted at a time");
      if (code === OP.setProperty) {
        if (params[1] !== FILE_NAME) throw new Refused("only the name may change");
        checkName(readText(viewOf(data), 0));
      }
    } else throw new Refused("the client does not know this call");
  }

  /** One MTP operation: the command, the data either way, and the tablet's answer. */
  async call(code, params, data = null, accepted = [OK]) {
    this.#allow(code, params, data);
    const id = code === OP.openSession ? 0 : ++this.#transaction;
    const head = new DataView(new ArrayBuffer(params.length * WORD));
    params.forEach((value, i) => head.setUint32(i * WORD, value, true));
    await this.#send(COMMAND, code, id, new Uint8Array(head.buffer));
    if (data) await this.#send(DATA, code, id, data);
    let received = new Uint8Array(0);
    for (;;) {
      const block = await this.#receive();
      if (block.id !== id) continue; // an answer left over from an earlier session
      if (block.type === DATA) { received = block.payload; continue; }
      if (block.type !== RESPONSE) throw new CableError("an answer that is not from the file service");
      if (!accepted.includes(block.code)) throw new CableError(`the tablet answered 0x${block.code.toString(16)}`);
      const view = viewOf(block.payload);
      return { data: received, values: Array.from({ length: block.payload.length / WORD }, (_, i) => view.getUint32(i * WORD, true)) };
    }
  }

  async #send(type, code, id, payload) {
    const block = new Uint8Array(HEADER + payload.length);
    const view = viewOf(block);
    view.setUint32(BLOCK_AT.length, block.length, true); view.setUint16(BLOCK_AT.type, type, true);
    view.setUint16(BLOCK_AT.code, code, true); view.setUint32(BLOCK_AT.id, id, true);
    block.set(payload, HEADER);
    const { status, bytesWritten } = await this.#bounded(this.#device.transferOut(this.#out, block));
    if (status !== "ok" || bytesWritten !== block.length) throw new CableError("the send stopped midway");
    if (type === DATA && block.length % this.#packet === 0) await this.#bounded(this.#device.transferOut(this.#out, new Uint8Array(0)));
  }

  async #receive() {
    await this.#fill(HEADER);
    const length = viewOf(this.#left).getUint32(0, true);
    if (length < HEADER) throw new CableError("an answer of an impossible size");
    await this.#fill(length);
    const block = this.#left.slice(0, length);
    this.#left = this.#left.slice(length);
    const view = viewOf(block);
    return { type: view.getUint16(BLOCK_AT.type, true), code: view.getUint16(BLOCK_AT.code, true), id: view.getUint32(BLOCK_AT.id, true), payload: block.slice(HEADER) };
  }

  async #fill(length) {
    const parts = [this.#left];
    let size = this.#left.length;
    while (size < length) {
      const { status, data } = await this.#bounded(this.#device.transferIn(this.#in, CHUNK));
      if (status !== "ok") throw new CableError("the read stopped midway");
      const part = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      parts.push(part); size += part.length;
    }
    if (parts.length === 1) return;
    this.#left = new Uint8Array(size);
    let at = 0;
    for (const part of parts) { this.#left.set(part, at); at += part.length; }
  }

  async #bounded(transfer) {
    let timer;
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new CableError("the tablet did not answer in time")), this.#timeout);
    });
    try { return await Promise.race([transfer, late]); } catch (error) {
      throw error instanceof CableError ? error : new CableError("the cable was pulled, or the tablet stopped answering");
    } finally { clearTimeout(timer); }
  }

  async #write(name, note) {
    checkName(name); checkContent(note.md5);
    if ((await this.#names()).has(name)) throw new Refused("a note with that name exists");
    this.#madeNames.add(name);
    const answer = await this.call(OP.announce, [this.#storage, this.#tests], fileInfo(this.#storage, this.#tests, name, note.bytes.length));
    const handle = answer.values[2];
    this.#made.set(handle, { name, md5: note.md5 });
    this.#expected = handle;
    try { await this.call(OP.write, [], note.bytes); } finally { this.#expected = null; }
    if (md5(await this.read(handle)) !== note.md5) throw new CableError("the note read back has other bytes");
    return handle;
  }

  async read(handle) { return (await this.call(OP.read, [handle])).data; }

  /** The handle of this trial's note under `name`, checked on the tablet itself. */
  async #own(name) {
    const handle = (await this.#names()).get(name);
    const made = this.#made.get(handle);
    if (!made || made.name !== name) throw new Refused("the note on the tablet is not the one this trial made");
    if (md5(await this.read(handle)) !== made.md5) throw new Refused("the note changed on the tablet since the last send");
    return handle;
  }

  async create(name, note) { await this.#write(name, note); }

  /** The new note is written and read back beside the old one, which goes only then. */
  async replace(name, note) {
    const old = await this.#own(name);
    const beside = name.replace(/\.note$/, "-new.note");
    const fresh = await this.#write(beside, note);
    await this.call(OP.remove, [old, 0]);
    this.#made.delete(old);
    let clean = true;
    // The tablet may answer a rename with an error and still have done it, so its name decides.
    try { await this.call(OP.setProperty, [fresh, FILE_NAME], text(name)); } catch (error) {
      if (!(error instanceof CableError)) throw error;
      clean = false;
    }
    if ((await this.info(fresh)).name !== name) throw new CableError(`the rename failed; the new note is whole, as ${beside}`);
    this.#made.get(fresh).name = name;
    return { cleanRename: clean };
  }

  async readBack(name) { return this.read(await this.#own(name)); }

  /** Removes every note this trial made and nothing else; answers how many went. */
  async removeOwn() {
    const names = await this.#names();
    let gone = 0;
    for (const [handle, { name }] of [...this.#made]) {
      if (names.get(name) === handle) { await this.call(OP.remove, [handle, 0]); gone++; }
      this.#made.delete(handle);
    }
    return gone;
  }
}
