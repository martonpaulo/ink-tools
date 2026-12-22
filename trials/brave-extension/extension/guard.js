// The one place that says what this trial may write: a synthetic note it carries, under a name it
// makes, in `Note/Tests`. Both clients ask here at the point where a request leaves.
import { md5 } from "./hash.js";

export const CLOUD_FOLDER = "/NOTE/Note/Tests";
const NAME = /^ink-tools-trial-[0-9a-f]{8}(-new)?\.note$/;
const synthetic = new Set();
const VERSIONS = [1, 2], NAME_BYTES = 4;

export class Refused extends Error {
  constructor(what) { super(`Refused by the trial's guard: ${what}. Nothing was written.`); this.name = "Refused"; }
}

export function newName() {
  const bytes = crypto.getRandomValues(new Uint8Array(NAME_BYTES));
  return `ink-tools-trial-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}.note`;
}

/** The two notes in the extension's own folder; nothing else ever counts as synthetic. */
export async function loadNotes(read) {
  const notes = [];
  for (const version of VERSIONS) {
    const bytes = await read(`synthetic/v${version}.note`);
    const hash = md5(bytes);
    synthetic.add(hash);
    notes.push({ version, bytes, md5: hash });
  }
  return notes;
}

export function checkName(name) {
  if (typeof name !== "string" || !NAME.test(name)) throw new Refused("the name is not one of this trial's notes");
}

export function checkContent(hash) {
  if (!synthetic.has(hash)) throw new Refused("the content is not one of this trial's synthetic notes");
}
