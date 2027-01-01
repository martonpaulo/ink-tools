// Tests the size budget of wasm-size.mjs (#340): a file at the limit passes, one byte over fails.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { checkSize, SIZE_LIMIT } from './wasm-size.mjs'

test('a WebAssembly file passes at the limit and fails one byte over it', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'wasm-size.'))
  try {
    const file = path.join(folder, 'page-reader.wasm')
    fs.writeFileSync(file, Buffer.alloc(8))
    assert.equal(checkSize(file, 8), 8)
    assert.throws(() => checkSize(file, 7), /over the limit of 7/)
    assert.equal(SIZE_LIMIT, 10_000_000)
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
})
