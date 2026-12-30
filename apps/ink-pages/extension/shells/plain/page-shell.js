// A plain page as the page's shell (#997), for tests only: it opens a note and shows it with no extension. It
// keeps no edit and sends none, and says so in `offers`, so the page never offers what it cannot do. It can
// allow no site, so no connection that needs one turns on here.
import { useShell } from '../../shell.js'

useShell({
  name: 'plain',
  version: 'plain',
  offers: { keep: false },
  keep: async () => ({ failure: 'this shell keeps no edit' }),
  send: async () => {},
  allowSites: async () => false,
  dropSites: async () => false,
  keepRule: async () => { throw new Error('this shell keeps no request rule') },
  dropRule: async () => {},
})
