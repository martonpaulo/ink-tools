// The extension as the page's shell (#997): the one place the page's side calls the extension's own interface.
// It gives the contract of `shell.js`, over the messages the background worker (`background.js`) answers.
import { CALLS, useShell } from '../../shell.js'

useShell({
  name: 'extension',
  offers: { keep: true },
  async keep(edit) {
    try {
      return (await chrome.runtime.sendMessage({ call: CALLS.keep, edit })) ?? { failure: 'the worker gave no answer' }
    } catch (error) {
      return { failure: error.message }
    }
  },
  async send() {
    await chrome.runtime.sendMessage({ call: CALLS.send }).catch(() => {})
  },
})
