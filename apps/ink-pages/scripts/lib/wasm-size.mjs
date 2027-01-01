// The size budget of a WebAssembly build the extension may carry (#969): note-facts, which wasm-compare.mjs runs,
// and page-reader, which the extension ships (#340). One limit for both.
// Usage: node scripts/lib/wasm-size.mjs FILE...
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'

// The largest WebAssembly file the extension may carry.
export const SIZE_LIMIT = 10_000_000

/** Prints the size of `file` and throws when it is over `limit`. */
export function checkSize(file, limit = SIZE_LIMIT) {
  const size = fs.statSync(file).size
  console.log(`wasm-check: ${file} is ${size} bytes, limit ${limit}`)
  assert.ok(size <= limit, `${file} is ${size} bytes, over the limit of ${limit}`)
  return size
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const files = process.argv.slice(2)
  if (files.length === 0) {
    console.error('usage: node scripts/lib/wasm-size.mjs FILE...')
    process.exit(2)
  }
  for (const file of files) checkSize(file)
}
