// The one way the extension writes to the browser's console (#908). A line names a failure by what the code
// knows of it: the error's class, its kind and where it was thrown, and the same for each cause. It never holds
// a message: a message can come from the browser, the reader or a connection and name a note, a path or a
// search. The page tells the person what happened in its own words (`copy.js`), never from here.
// While Developer Tools are shown (#767), the same lines are kept for Export Logs (`developer.js`), and while
// Detailed Logs are on, `logStep` keeps one line of codes and numbers for each step it is given.
//   node --test extension/test/log.test.mjs
import { keepLines } from './developer.js'

/** How deep a chain of causes is followed: a cause that points back at itself ends here. */
const MOST_CAUSES = 5
/** The frames of a stack in Brave, `    at name (file:line:column)`; the first line of a stack is the message. */
const FRAME = /^\s+at\s/
/** The characters a kind may have: our kinds are codes such as `notSent` or `site-refused`. */
const KIND = /^[\w-]{1,40}$/
/**
 * A code a detailed line keeps, such as `refused-before` or `tablet`: letters and dashes, with no digit, space or
 * dot, so an edit's key, a path, a name with a space or a digit, and a number in words never pass.
 */
const CODE = /^[a-z][a-zA-Z-]{0,39}$/

/** The lines `logFailure` writes for `error`, with no message: exported for the test. */
export function failureLines(error) {
  const lines = []
  let seen = error
  for (let depth = 0; depth <= MOST_CAUSES && seen != null; depth += 1) {
    const kind = typeof seen.kind === 'string' && KIND.test(seen.kind) ? ` ${seen.kind}` : ''
    const name = seen instanceof Error ? seen.constructor.name : typeof seen
    lines.push(`${depth === 0 ? 'ink-pages:' : 'caused by:'} ${name}${kind}`)
    const stack = typeof seen.stack === 'string' ? seen.stack.split('\n') : []
    lines.push(...stack.filter((line) => FRAME.test(line)))
    seen = seen instanceof Error ? seen.cause : null
  }
  return lines
}

/** Writes `error` to the console as `failureLines` says. A rejected promise can end in `.catch(logFailure)`. */
export function logFailure(error) {
  const lines = failureLines(error)
  console.error(lines.join('\n'))
  keep([lines.join('\n')])
}

/**
 * The line `logStep` keeps for `step` and its `facts`: `step:` and the step's code, then each fact whose value is
 * a finite number, a boolean or a code (CODE), as `name=value`; every other fact, and a step that is no code, is
 * left out. Exported for the test.
 */
export function stepLine(step, facts = {}) {
  const kept = Object.entries(facts ?? {}).filter(([name, value]) => CODE.test(name)
    && ((typeof value === 'number' && Number.isFinite(value)) || typeof value === 'boolean' || (typeof value === 'string' && CODE.test(value))))
  return [`step: ${CODE.test(step) ? step : 'unnamed'}`, ...kept.map(([name, value]) => `${name}=${value}`)].join(' ')
}

/** Keeps one detailed line for `step` while Detailed Logs are on (#767); else nothing. Never in a hot loop. */
export function logStep(step, facts) {
  keep([stepLine(step, facts)], true)
}

/** Every keeping started so far, ended: what a test waits for before it reads the kept lines. */
let keeping = Promise.resolve()
export const keptAll = () => keeping

/** Keeps lines for Export Logs; a line that cannot be kept is lost, never logged, so no failure loops here. */
function keep(lines, detailed = false) {
  keeping = Promise.all([keeping, keepLines(lines, { detailed }).catch(() => {})])
}
