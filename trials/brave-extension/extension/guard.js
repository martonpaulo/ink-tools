// The one place that says what this trial may write: a synthetic note it carries, under a name it
// makes, in `Note/Tests`. Both clients ask here at the point where a request leaves.
import { md5 } from "./hash.js";

export const CLOUD_FOLDER = "/NOTE/Note/Tests";
const NAME = /^ink-tools-teste-[0-9a-f]{8}(-nova)?\.note$/;
const synthetic = new Set();

export class Refused extends Error {
  constructor(what) { super(`Recusado pela trava do teste: ${what}. Nada foi gravado.`); this.name = "Refused"; }
}

export function newName() {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `ink-tools-teste-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}.note`;
}

/** The three notes in the extension's own folder; nothing else ever counts as synthetic. */
export async function loadNotes(read) {
  const notes = [];
  for (const version of [1, 2, 3]) {
    const bytes = await read(`synthetic/v${version}.note`);
    const hash = md5(bytes);
    synthetic.add(hash);
    notes.push({ version, bytes, md5: hash });
  }
  return notes;
}

export function checkName(name) {
  if (typeof name !== "string" || !NAME.test(name)) throw new Refused("o nome não é de uma nota deste teste");
}

export function checkContent(hash) {
  if (!synthetic.has(hash)) throw new Refused("o conteúdo não é uma nota sintética deste teste");
}
