// A stand-in for the tablet's file service behind the WebUSB calls the trial uses.
const ROOT = 0xffffffff, STORAGE = 0x10001, FOLDER = 0x3001;
const u32 = (...values) => { const b = Buffer.alloc(values.length * 4); values.forEach((v, i) => b.writeUInt32LE(v, i * 4)); return b; };
const text = (s) => Buffer.concat([Buffer.from([s.length + 1]), Buffer.from(`${s}\0`, "utf16le")]);
const readText = (b, at) => b.toString("utf16le", at + 1, at + 1 + (b[at] - 1) * 2);

export class FakeTablet {
  objects = new Map(); log = []; #next = 1; #out = []; #pending = null; #announced = null; configuration; unplugAt = null; renameAnswersError = false;

  constructor() {
    const endpoints = [{ type: "bulk", direction: "in", endpointNumber: 1, packetSize: 512 }, { type: "bulk", direction: "out", endpointNumber: 2, packetSize: 512 }];
    const events = { type: "interrupt", direction: "in", endpointNumber: 2, packetSize: 28 };
    // As the Manta shows them: the adb service first here, so a wrong pick fails.
    this.configuration = { interfaces: [
      { interfaceNumber: 1, alternates: [{ interfaceClass: 255, interfaceSubclass: 66, endpoints }] },
      { interfaceNumber: 0, alternates: [{ interfaceClass: 255, interfaceSubclass: 1, endpoints: [...endpoints, events] }] },
    ] };
    this.root = this.add(ROOT, "Note", null);
    this.personal = this.add(this.root, "Diary.note", Buffer.from("private"));
    this.tests = this.add(this.root, "Tests", null);
    this.fixtures = this.add(this.tests, "Fixtures.note", Buffer.from("fixtures"));
  }
  add(parent, name, bytes) { const id = this.#next++; this.objects.set(id, { parent, name, bytes }); return id; }
  named(name) { return [...this.objects.values()].find((o) => o.name === name); }

  async open() {} async close() {} async claimInterface(number) { if (number !== 0) throw new Error("the adb service"); }
  async transferOut(_, block) {
    const b = Buffer.from(block);
    if (!b.length) return { status: "ok", bytesWritten: 0 };
    const [type, code, id] = [b.readUInt16LE(4), b.readUInt16LE(6), b.readUInt32LE(8)];
    if (type === 1) {
      const params = Array.from({ length: (b.length - 12) / 4 }, (_, i) => b.readUInt32LE(12 + i * 4));
      this.log.push({ code, params });
      if (this.unplugAt === code) throw new Error("device disconnected");
      if ([0x100c, 0x100d, 0x9804].includes(code)) this.#pending = { code, id, params }; else this.#run(code, id, params, null);
    } else { const { code: c, id: i, params } = this.#pending; this.#run(c, i, params, b.subarray(12)); }
    return { status: "ok", bytesWritten: b.length };
  }
  async transferIn() {
    const block = this.#out.shift();
    if (!block) return new Promise(() => {});
    return { status: "ok", data: new DataView(block.buffer, block.byteOffset, block.length) };
  }
  #block(type, code, id, payload) { const h = Buffer.alloc(12); h.writeUInt32LE(12 + payload.length, 0); h.writeUInt16LE(type, 4); h.writeUInt16LE(code, 6); h.writeUInt32LE(id, 8); this.#out.push(Buffer.concat([h, payload])); }
  #run(code, id, p, data) {
    const answer = (payload, response = 0x2001, ...values) => { if (payload) this.#block(2, code, id, payload); this.#block(3, response, id, u32(...values)); };
    const object = this.objects.get(p[0]);
    if (code === 0x1002 || code === 0x1003) answer(null);
    else if (code === 0x1004) answer(u32(1, STORAGE));
    else if (code === 0x1007) { const ids = [...this.objects].filter(([, o]) => o.parent === p[2]).map(([i]) => i); answer(u32(ids.length, ...ids)); }
    else if (code === 0x1008) {
      const head = Buffer.alloc(52);
      head.writeUInt16LE(object.bytes ? 0x3000 : FOLDER, 4); head.writeUInt32LE(object.bytes?.length ?? 0, 8); head.writeUInt32LE(object.parent === ROOT ? 0 : object.parent, 38);
      answer(Buffer.concat([head, text(object.name), Buffer.alloc(3)]));
    } else if (code === 0x1009) answer(object.bytes);
    else if (code === 0x100b) { this.objects.delete(p[0]); answer(null); }
    else if (code === 0x100c) { this.#announced = this.add(p[1], readText(data, 52), Buffer.alloc(0)); answer(null, 0x2001, p[0], p[1], this.#announced); }
    else if (code === 0x100d) { this.objects.get(this.#announced).bytes = Buffer.from(data); answer(null); }
    else if (code === 0x9804) { object.name = readText(data, 0); answer(null, this.renameAnswersError ? 0x2002 : 0x2001); }
    else answer(null, 0x2005);
  }
}
