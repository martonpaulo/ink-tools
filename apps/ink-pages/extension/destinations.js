// The connections of the extension (#903), for the queue (`queue.js`): each one is a file of its own that
// gives the contract of `connection.js`, and one line here. A connection left out, or turned off, leaves
// the rest working, and the edits of its notes wait (`test/connections.test.mjs` removes each in turn).
// The paired tablet over Wi-Fi is the first (#972, #493), then Supernote Cloud (#363). The cable (#918) adds
// its import and its name in the list below. A connection that saves a whole note adds the calls of
// save.js, the one way it replaces a note (#891), and runs test/save-contract.mjs on itself.
import { cloudConnection } from './cloud.js'
import { connected } from './connection.js'
import { tabletConnection } from './paired.js'

export const destinations = connected([tabletConnection, cloudConnection])
