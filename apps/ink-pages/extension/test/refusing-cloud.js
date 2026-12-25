// For cloud.test.mjs, in place of destinations.js in a copy of the build: the connections of the extension,
// with a Brave that refuses the cloud's sites, as a person who chose to deny them in Brave's question. Each
// question is counted in `sessionStorage`, so the test sees when it was asked.
import { connected } from './connection.js'
import { BROWSER, cloudConnectionOver } from './cloud.js'
import { tabletConnection } from './paired.js'

const refusing = {
  request: async () => {
    globalThis.sessionStorage?.setItem('asked', String(Number(sessionStorage.getItem('asked')) + 1))
    return false
  },
  remove: async () => true,
}

export const destinations = connected([tabletConnection, cloudConnectionOver({ ...BROWSER, permissions: refusing })])
