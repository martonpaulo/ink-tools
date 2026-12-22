#!/usr/bin/env node
// The cable steps on a real tablet, in a headless Brave. Not part of the test run: it needs the cable.
//   node test/tablet.mjs SERIAL PRODUCT_ID
// The one thing it cannot show is the window where the person picks the tablet: the throwaway profile
// starts with that permission already written.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { EXTENSION } from "../open.mjs";
import { SUPERNOTE_USB } from "../extension/mtp.js";
import { drive } from "./driver.mjs";

const [serial, product] = process.argv.slice(2);
if (!serial || !product) { console.error("usage: tablet.mjs SERIAL PRODUCT_ID"); process.exit(2); }
// Chromium names an unpacked extension after its folder: the hash of the path, in letters from a to p.
const id = createHash("sha256").update(EXTENSION).digest("hex").slice(0, 32).replace(/./g, (d) => String.fromCharCode(97 + parseInt(d, 16)));
const allowed = { name: "Supernote", "vendor-id": SUPERNOTE_USB.vendorId, "product-id": Number(product), "serial-number": serial };
const run = await drive({ preferences: { profile: { content_settings: { exceptions: { usb_chooser_data: {
  [`chrome-extension://${id}/,*`]: { setting: { "chosen-objects": [allowed] } },
} } } } } });
let failed = false;
try {
  for (const step of [1, 2, 3, 4, 5]) {
    const said = await run.press(`cable-${step}`, 40_000).catch((error) => `Falhou: ${error.message.split(";")[0]}`);
    console.log(`${step}. ${said}`);
    failed ||= !said.startsWith("Passou");
    if (failed && step < 5) { console.log(`5. ${await run.press("cable-5", 40_000).catch(() => "nothing to remove")}`); break; }
  }
  if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, "cable.png"), await run.shot());
} finally { await run.brave.finish(); }
process.exit(failed ? 1 : 0);
