// The extension as the page's shell (#997): the one place the page's side calls the extension's own interface.
// It gives the contract of `shell.js`, over the messages the background worker (`background.js`) answers.
import { CALLS, useShell } from '../../shell.js'

useShell({
  name: 'extension',
  version: chrome.runtime.getManifest().version,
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
  allowSites: (origins) => chrome.permissions.request({ origins }),
  dropSites: (origins) => chrome.permissions.remove({ origins }),
  // Only the extension's own requests: a page of another origin keeps its headers.
  keepRule: (rule) => chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [rule.id], addRules: [{ ...rule, condition: { ...rule.condition, initiatorDomains: [chrome.runtime.id] } }],
  }),
  dropRule: (id) => chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [id] }),
})
