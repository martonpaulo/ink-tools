// The background worker of the extension adapter (#970, #971, #997). The build flattens `../../` to `./`
// (scripts/extension.sh). Brave stops it after 30 s with nothing to do, so it holds nothing
// in memory: the waiting edits are in the database, and it sends them when Brave opens again and after
// each edit it keeps.
import { aimOnCopy, copyOnlyCopy, inkMovedOnCopy, placedAfter, wordsOfCopy, writeOnCopy } from '../../aim.js'
import { destinations } from '../../destinations.js'
import { logFailure } from '../../log.js'
import { keep, sendWaiting } from '../../queue.js'
import { CALLS } from '../../shell.js'

// The toolbar button opens the page in a new tab, one note in each (#970).
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: 'page.html' }))

// Brave's start, and an install or update, which is also what a folder loaded with --load-extension gets
// at each start: the tests see that one.
const send = () => sendWaiting(destinations, aimOnCopy, wordsOfCopy, writeOnCopy, placedAfter, copyOnlyCopy, inkMovedOnCopy)
const resume = () => void send().catch(logFailure)
chrome.runtime.onStartup.addListener(resume)
chrome.runtime.onInstalled.addListener(resume)

const calls = {
  [CALLS.keep]: async ({ edit }) => {
    const kept = await keep(edit)
    void send().catch(logFailure)
    return { kept }
  },
  [CALLS.send]: async () => {
    await send()
    return { sent: true }
  },
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const call = calls[message?.call]
  // Only this extension's own pages are answered.
  if (sender.id !== chrome.runtime.id || !call) return false
  call(message).then(reply, (error) => reply({ failure: error.kind ?? 'stopped' }))
  return true
})
