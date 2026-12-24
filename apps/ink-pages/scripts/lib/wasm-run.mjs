// One run of note-facts as WebAssembly, for scripts/wasm-compare.mjs, which starts a process for each
// (#891): node scripts/lib/wasm-run.mjs WASM MODE NOTE LAST FOLDER OUT. It writes what the run prints to
// OUT and prints the run's exit code, or the error that stopped it.
import fs from 'node:fs'
import path from 'node:path'
import { WASI } from 'node:wasi'

const [wasmFile, mode, note, last, folder, out] = process.argv.slice(2)
const stdout = fs.openSync(out, 'w')
const wasi = new WASI({
  version: 'preview1',
  args: ['note-facts', mode, `/note/${path.basename(note)}`, mode === 'damage' ? last : '/templates'],
  env: { TZ: 'UTC' },
  preopens: { '/note': path.dirname(note), '/templates': folder },
  stdout,
})
let code
try {
  const module = await WebAssembly.compile(fs.readFileSync(wasmFile))
  code = wasi.start(await WebAssembly.instantiate(module, wasi.getImportObject()))
} catch (error) {
  code = String(error)
} finally {
  fs.closeSync(stdout)
}
console.log(code)
