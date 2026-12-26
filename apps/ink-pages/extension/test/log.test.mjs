// No line the extension writes to the console holds a note's name, a path or a search (#908). In Node, with no
// browser: every failure goes through `log.js`, which keeps the class, the kind and the frames and drops each
// message; and no other file of the extension writes to the console.
//   node --test extension/test/log.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { ConnectionError } from '../connection.js'
import { failureLines, logFailure } from '../log.js'
import { ReaderError } from '../reader.js'
import { SaveError } from '../save.js'

const EXTENSION = path.join(import.meta.dirname, '..')
/** A note name, a path and a search that the test marks, so a line that holds one is found. */
const MARK = 'Marked Name 7Q4'
const MARKED = [`${MARK}.note`, `/Note/Tests/${MARK}.note`, `find «${MARK}»`]

/** What `logFailure` writes for `error`, read from a console that the test holds. */
function written(error) {
  const lines = []
  const { error: before } = console
  console.error = (...parts) => lines.push(parts.join(' '))
  try {
    logFailure(error)
  } finally {
    console.error = before
  }
  return lines.join('\n')
}

test('a failure keeps its class, kind and frames, and no message, of its own or of a cause', () => {
  for (const marked of MARKED) {
    const outside = new Error(`could not open ${marked}`)
    const failures = [
      outside,
      new SaveError('notSent', outside),
      new ConnectionError('refused', new SaveError('unknown', outside)),
      Object.assign(new ReaderError('damaged'), { message: marked }),
      new DOMException(`${marked} was not found`, 'NotFoundError'),
      marked,
      { kind: marked, message: marked },
    ]
    for (const failure of failures) {
      const line = written(failure)
      assert.ok(!line.includes(MARK), `the console line holds the mark: ${line}`)
      assert.match(line, /^ink-pages: /)
    }
  }
  const lines = failureLines(new SaveError('notSent', new ConnectionError('refused')))
  assert.deepEqual(lines.filter((line) => !/^\s+at\s/.test(line)), ['ink-pages: SaveError notSent', 'caused by: ConnectionError refused'])
  assert.ok(lines.some((line) => line.includes('log.test.mjs')), 'the frames say where it was thrown')
})

test('a chain of causes that points back at itself ends', () => {
  const looping = new Error(MARK)
  looping.cause = looping
  assert.ok(failureLines(looping).length > 1)
})

test('no file of the extension but log.js writes to the console', () => {
  const code = (folder) => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const where = path.join(folder, entry.name)
    if (entry.isDirectory()) return ['test', 'store', 'icons'].includes(entry.name) ? [] : code(where)
    return entry.name.endsWith('.js') ? [where] : []
  })
  const files = code(EXTENSION)
  assert.ok(files.some((file) => file.endsWith('page.js')) && files.some((file) => file.endsWith('background.js')))
  const writers = files.filter((file) => path.basename(file) !== 'log.js' && /\bconsole\s*\./.test(fs.readFileSync(file, 'utf8')))
  assert.deepEqual(writers.map((file) => path.relative(EXTENSION, file)), [], 'write a failure with logFailure of log.js')
})
