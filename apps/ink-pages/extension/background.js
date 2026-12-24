// The background worker (#970, #971). Brave stops it after 30 s with nothing to do, so it holds nothing
// in memory: the waiting edits are in the database, and it sends them when Brave opens again and after
// each edit it keeps.
import { aimOnCopy, placedAfter, wordsOfCopy, writeOnCopy } from './aim.js'
import { destinations } from './destinations.js'
import { keep, sendWaiting } from './queue.js'

// The toolbar button opens the page in a new tab, one note in each (#970).
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: 'page.html' }))

// Brave's start, and an install or update, which is also what a folder loaded with --load-extension gets
// at each start: the tests see that one.
const resume = () => void sendWaiting(destinations, aimOnCopy, wordsOfCopy, writeOnCopy, placedAfter).catch(console.error)
chrome.runtime.onStartup.addListener(resume)
chrome.runtime.onInstalled.addListener(resume)

const calls = {
  keep: async ({ edit }) => {
    const kept = await keep(edit)
    void sendWaiting(destinations, aimOnCopy, wordsOfCopy, writeOnCopy, placedAfter).catch(console.error)
    return { kept }
  },
  send: async () => {
    await sendWaiting(destinations, aimOnCopy, wordsOfCopy, writeOnCopy, placedAfter)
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
