// The one way the extension writes to the browser's console (#908). A line names a failure by what the code
// knows of it: the error's class, its kind and where it was thrown, and the same for each cause. It never holds
// a message: a message can come from the browser, the reader or a connection and name a note, a path or a
// search. The page tells the person what happened in its own words (`copy.js`), never from here.
//   node --test extension/test/log.test.mjs

/** How deep a chain of causes is followed: a cause that points back at itself ends here. */
const MOST_CAUSES = 5
/** The frames of a stack in Brave, `    at name (file:line:column)`; the first line of a stack is the message. */
const FRAME = /^\s+at\s/
/** The characters a kind may have: our kinds are codes such as `notSent` or `site-refused`. */
const KIND = /^[\w-]{1,40}$/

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
  console.error(failureLines(error).join('\n'))
}
