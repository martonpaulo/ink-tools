// Supernote Cloud (#363): the connection of the route `cloud` (`connection.js`, #903), one line of
// `destinations.js`. It signs in, lists the notes, downloads one and asks whether it changed, and saves a note
// whole: the cloud takes no edit, so `send` answers every edit { waits: WAITS.whole } with no request, and the
// queue writes the note with the shared writer and replaces it through `save.js`, over `stage`, `swap` and
// `discard` below. A note the cloud holds replaces only while it is the copy the edit was made on; else the
// queue keeps both copies (#360) and nothing is written over.
//
// The requests are the ones the trial of #967 made with a real account (trials/brave-extension, its research
// note docs/research/2026-12-browser-extension.md), ported from sncloud-swift, MIT License, whose notice is
// in apps/ink-pages/NOTICE.md. Changed: only the calls that reading and one upload need, no retry, and the
// session kept.
//
// What it keeps, in the store `sessions` of `store.js`: the email, the session's token, the device's id and
// the date. Never the password: it goes to the service once, inside the sign-in call, as a digest salted for
// that call (`md5.js`). The rules are in docs/security.md › Ink Pages over Supernote Cloud.
//
// The cloud refuses a request that carries an `Origin`, as a browser's page sends one: after the person
// allows the cloud's sites, `allow` adds one rule that removes that header from Ink Pages' own requests to it.
import { ConnectionError, KNOWS, REFUSED, SIGNED_OUT, STATES, WAITS } from './connection.js'
import { md5, passwordDigest } from './md5.js'
import { sha256 } from './save.js'
import { shell } from './shell.js'
import { answer, transaction } from './store.js'

/** The route of a note opened from Supernote Cloud. */
export const ROUTE = 'cloud'
const API = 'https://viewer.supernote.com/api/'
/** The sites the person allows when turning the connection on: the service and the file storage it names. */
export const SITES = Object.freeze(['https://*.supernote.com/*', 'https://*.amazonaws.com/*'])
const STORAGE = /\.(?:amazonaws|supernote)\.com$/
/** The cloud's folder of notes: `list` walks it and the folders inside. */
const NOTES = '/NOTE/Note'
/** At most so many folders are asked and so many notes listed; `more` says when the list stops there. */
const MOST = { folders: 200, notes: 2000 }
const TIMEOUT_MS = 30_000
/** As the trial signed in (#967): the service's version of the calls, and the platform it was told. */
const VERSION = '202407'
const PLATFORM = 'MACOS'

const PATHS = {
  salt: 'official/user/query/random/code',
  signIn: 'official/user/account/login/new',
  mailCode: 'user/mail/validcode',
  checkCode: 'user/check/validcode',
  codeSignIn: 'user/sms/login',
  signOut: 'user/logout',
  list: 'file/2/files/list_folder',
  find: 'file/3/files/query/by/path_v3',
  download: 'file/3/files/download_v3',
  apply: 'file/3/files/upload/apply',
  finish: 'file/2/files/upload/finish',
}
/** The service's codes, as the trial saw them: a session that ended, a code sent by email, a wrong code. */
const SESSION_GONE = new Set(['E0712', 'E0085'])
const CODE_SENT = 'E1760'
const WRONG_CODE = 'E1756'
const HTTP = { unauthorized: 401, forbidden: 403, missing: 404, server: 500 }

/** The one rule of Ink Pages' own requests to the service: without `Origin`, as a native program sends them. */
const RULE = {
  id: 1,
  priority: 1,
  action: { type: 'modifyHeaders', requestHeaders: [{ header: 'origin', operation: 'remove' }] },
  condition: { requestDomains: ['viewer.supernote.com'], resourceTypes: ['xmlhttprequest'] },
}

/** JSON with the identifiers past 2^53 kept as text, digit by digit, as the service sends them as numbers. */
function parse(text) {
  return JSON.parse(text, (_, value, context) =>
    typeof value === 'number' && !Number.isSafeInteger(value) && /^\d+$/.test(context?.source ?? '') ? context.source : value)
}

/**
 * The cloud's connection over `fetch`, `kept` (the session: `get`, `put`, `forget`), `permissions` (the
 * browser's `request` and `remove` of sites) and `rule` (`add` and `remove` of the one rule above), each
 * given so a test runs it in Node against a stand-in.
 */
export function cloudConnectionOver({ fetch, kept, permissions, rule }) {
  /** One sign-in under way, in this page's memory only: the email and the key of the code the service sent. */
  let underWay = null

  async function request(url, options) {
    try {
      return await fetch(url, { ...options, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) })
    } catch (error) {
      throw new ConnectionError('unreachable', error)
    }
  }

  /** One call to the service, its answer's JSON; a refusal rejects with its `kind`, and `code`, the service's own. */
  async function post(path, body, session = null) {
    const headers = { 'Content-Type': 'application/json', version: VERSION, equipmentNo: `${PLATFORM}_${session?.device ?? underWay?.device}` }
    if (session?.token) {
      headers['x-access-token'] = session.token
      if (path.startsWith('file/')) headers.channel = `${session.token}_${PLATFORM}${session.device}_${session.started}`
    }
    const response = await request(API + path, { method: 'POST', headers, body: JSON.stringify(body) })
    let said = null
    try {
      said = parse(await response.text())
    } catch {
      // Told below by the status.
    }
    const code = typeof said?.errorCode === 'string' ? said.errorCode.trim() : ''
    if (response.status === HTTP.unauthorized || SESSION_GONE.has(code)) {
      if (session) await kept.put({ email: session.email, ended: true })
      throw new ConnectionError(SIGNED_OUT)
    }
    // An empty 403 is the service's refusal of a request that carries an `Origin`.
    if (response.status === HTTP.forbidden && !code) throw new ConnectionError('blocked')
    if (response.status >= HTTP.server || !said || !response.ok || !(said.success ?? code === '')) {
      throw Object.assign(new ConnectionError('failed'), { code })
    }
    return said
  }

  /** The session kept, or a rejection that says the person must sign in. */
  async function session() {
    const held = await kept.get()
    if (!held?.token) throw new ConnectionError(SIGNED_OUT)
    return held
  }

  async function keep(token) {
    if (typeof token !== 'string' || token === '') throw new ConnectionError('failed')
    const { email, device } = underWay
    underWay = null
    await kept.put({ email, token, device, started: String(Date.now()), made: Date.now() })
  }

  /** The note at `where`, as the service describes it, or null when it has none there. */
  async function entryAt(held, where) {
    const { entriesVO: found } = await post(PATHS.find, { equipmentNo: `${PLATFORM}-${held.device}`, path: where }, held)
    return found ?? null
  }

  /** The note at `where`, as the service describes it, or the contract's `gone`. */
  async function find(held, where) {
    const found = await entryAt(held, where)
    if (!found) throw new ConnectionError('gone')
    return found
  }

  /** A file storage address the service gave, only over HTTPS on its own storage. */
  function storageAddress(address) {
    const url = new URL(address)
    if (url.protocol !== 'https:' || !STORAGE.test(url.hostname)) throw new ConnectionError('failed')
    return url
  }

  async function read(where) {
    const held = await session()
    const found = await find(held, where)
    const link = await post(PATHS.download, { equipmentNo: `${PLATFORM}-${held.device}`, id: String(found.id) }, held)
    const url = storageAddress(link.url)
    const response = await request(url.href, { method: 'GET' })
    if (response.status === HTTP.missing) throw new ConnectionError('gone')
    if (!response.ok) throw new ConnectionError('failed')
    const bytes = new Uint8Array(await response.arrayBuffer())
    const declared = (link.content_hash || found.content_hash)?.toLowerCase()
    if (declared && md5(bytes) !== declared) throw new ConnectionError('incomplete')
    return { bytes, hash: await sha256(bytes) }
  }

  /**
   * The copies `stage` put in the file storage, by the note's `where`: what `finish` needs to make one the note.
   * In this page's or worker's memory for the one save of `save.js` only: a worker stopped between `stage` and
   * `swap` loses it, and `swap` then rejects, which `save.js` reads as an answer lost and tries again.
   */
  const staged = new Map()

  /** The folder of `where` as the upload names it, with no slash first and one last, and the file's name. */
  function placeOf(where) {
    const at = where.lastIndexOf('/')
    const name = where.slice(at + 1)
    if (at <= 0 || !/\.note$/iu.test(name)) throw new ConnectionError('failed')
    return { folder: `${where.slice(1, at)}/`, name }
  }

  /**
   * Whether the cloud holds at `where` the note whose MD5 is `seen`, null for none, asked by its description
   * only: the last look before the one step that replaces it. A description with no MD5 reads the note again.
   */
  async function stillHolds(held, where, seen) {
    const found = await entryAt(held, where)
    if (!found || seen === null) return !found && seen === null
    const declared = typeof found.content_hash === 'string' ? found.content_hash.toLowerCase() : ''
    return declared ? declared === seen : md5((await read(where)).bytes) === seen
  }

  /**
   * `save.js`'s step that writes beside the note: the bytes go to the file storage the service names, where no
   * list and no tablet sees them until `swap` asks the service to make them the note. The storage gives nothing
   * back to read, so the copy's SHA-256 is that of the bytes it took whole; `finish` checks them by their MD5.
   */
  async function stage(where, bytes) {
    const held = await session()
    const { folder, name } = placeOf(where)
    staged.delete(where)
    const equipmentNo = `${PLATFORM}-${held.device}`
    const slot = await post(PATHS.apply, { equipmentNo, path: folder, fileName: name, size: bytes.length }, held)
    const target = slot.url || slot.s3Url
    if (typeof target !== 'string' || typeof slot.s3Authorization !== 'string') throw new ConnectionError('failed')
    const url = storageAddress(target)
    const date = slot.xamzDate ?? slot.xAmzDate
    const stored = await request(url.href, {
      method: 'PUT',
      body: bytes,
      headers: { Authorization: slot.s3Authorization, 'x-amz-content-sha256': 'UNSIGNED-PAYLOAD', ...(date && { 'x-amz-date': date }) },
    })
    if (!stored.ok) throw new ConnectionError('failed')
    const innerName = slot.innerName || decodeURIComponent(url.pathname.split('/').at(-1))
    const copy = { innerName, md5: md5(bytes), size: bytes.length, hash: await sha256(bytes) }
    staged.set(where, copy)
    return copy.hash
  }

  /**
   * `save.js`'s one step: makes the staged copy the note at `where`, only while the cloud's note is the one
   * whose SHA-256 is `replacing` (null for none), which it reads whole to tell. Resolves false, writing nothing,
   * when it is another one. The service replaces a note in place, with its id (docs/supernote.md).
   * shortcut: the service has no upload that names the copy it replaces, so a change made on the tablet between
   * the last look (`stillHolds`, one request) and `finish` is written over; ask the service for a conditional
   * upload, or compare after `finish` and put the tablet's copy back, if that window is ever seen.
   */
  async function swap(where, part, replacing) {
    const copy = staged.get(where)
    if (copy?.hash !== part) throw new ConnectionError('failed')
    const held = await session()
    let now = null
    let seen = null
    try {
      const { bytes, hash } = await read(where)
      now = hash
      seen = md5(bytes)
    } catch (error) {
      if (error?.kind !== REFUSED.gone) throw error
    }
    if (now !== replacing || !await stillHolds(held, where, seen)) return false
    const { folder, name } = placeOf(where)
    await post(PATHS.finish, {
      equipmentNo: `${PLATFORM}-${held.device}`, path: folder, fileName: name, content_hash: copy.md5, innerName: copy.innerName, size: copy.size,
    }, held)
    staged.delete(where)
    return true
  }

  const state = async () => {
    const held = await kept.get()
    if (!held?.token) return { is: STATES.needs, account: null, ...(held?.ended && { ended: true }) }
    return { is: held.off ? STATES.off : STATES.on, account: { email: held.email, made: held.made } }
  }

  const steps = Object.freeze([
    {
      // The email and the password, in one step: the password is in this call's memory only.
      ask: 'account',
      async go(email, password) {
        underWay = null
        const account = String(email).trim()
        const device = crypto.randomUUID()
        underWay = { email: account, device }
        const { randomCode, timestamp } = await post(PATHS.salt, { account, countryCode: null })
        if (typeof randomCode !== 'string') throw new ConnectionError('failed')
        let token
        try {
          ;({ token } = await post(PATHS.signIn, {
            account, equipment: 2, loginMethod: 2, password: await passwordDigest(String(password), randomCode), countryCode: null,
            equipmentNo: null, timestamp, browser: null, language: 'EN', devices: PLATFORM,
          }))
        } catch (error) {
          if (error.code !== CODE_SENT) throw error.code ? new ConnectionError('refused', error) : error
          // The service sent a code by email: the next step asks for it.
          const { validCodeKey } = await post(PATHS.mailCode, { email: account, language: 'EN' })
          underWay = { email: account, device, validCodeKey }
          return {}
        }
        await keep(token)
        return { done: true }
      },
    },
    {
      ask: 'code',
      // A wrong code asks for the code again; the service's key of it stays.
      again: ['wrong-code'],
      async go(typed) {
        if (!underWay?.validCodeKey) throw new ConnectionError('failed')
        const { email, validCodeKey } = underWay
        const validCode = String(typed).replace(/\s/g, '')
        try {
          await post(PATHS.checkCode, { validCode, validCodeKey })
          const { token } = await post(PATHS.codeSignIn, { countryCode: null, equipment: 2, telephone: null, validCode, validCodeKey, devices: PLATFORM, email })
          await keep(token)
        } catch (error) {
          throw error.code === WRONG_CODE ? new ConnectionError('wrong-code', error) : error
        }
      },
    },
  ])

  return {
    route: ROUTE,
    steps,
    state,
    on: async () => (await state()).is === STATES.on,
    /** Asks for the cloud's sites from the person's press, before any await, then adds the rule of `Origin`. */
    async allow() {
      if (!await permissions.request([...SITES])) throw new ConnectionError('site-refused')
      await rule.add()
    },
    async turn(on) {
      const held = await session()
      await kept.put({ ...held, off: !on })
    },
    /** Sign Out: the service is asked to end the session, and the session is deleted here in any case. */
    async forget() {
      const held = await kept.get()
      try {
        if (held?.token) await post(PATHS.signOut, {}, held)
      } catch (error) {
        // A session the service already ended has nothing more to end.
        if (error?.kind !== SIGNED_OUT) throw error
      } finally {
        underWay = null
        await kept.forget()
        await Promise.allSettled([rule.remove(), permissions.remove([...SITES])])
      }
    },
    async list() {
      const held = await session()
      const notes = []
      const folders = [NOTES]
      let asked = 0
      let more = false
      while (folders.length > 0 && !more) {
        if (asked === MOST.folders) {
          more = true
          break
        }
        const folder = folders.shift()
        asked += 1
        const { entries } = await post(PATHS.list, { equipmentNo: `${PLATFORM}-${held.device}`, path: folder, recursive: false }, held)
        for (const { tag, name } of entries ?? []) {
          if (typeof name !== 'string') continue
          if (tag === 'folder') folders.push(`${folder}/${name}`)
          else if (/\.note$/iu.test(name)) {
            if (notes.length === MOST.notes) more = true
            else notes.push({ where: `${folder}/${name}`, name: name.replace(/\.note$/iu, '') })
          }
        }
      }
      return { notes, more }
    },
    read,
    // shortcut: the cloud tells only a note's MD5, so this and `swap` read the whole note to give its SHA-256;
    // keep the MD5 each copy was read with and compare that instead if a save of a large note is ever slow.
    look: async (where) => (await read(where)).hash,
    // The cloud takes whole notes only: the queue writes the edit into the note and saves it through `save.js`.
    send: async () => ({ waits: WAITS.whole }),
    // `send` writes nothing; a whole save whose answer was lost is settled by the note's bytes (`queue.js`).
    knows: async () => KNOWS.absent,
    stage,
    swap,
    /** Forgets the staged copy. shortcut: the service has no call that removes an upload never finished. */
    discard: async (where) => {
      staged.delete(where)
    },
  }
}

/** The session, in the extension's own database. */
const keptSession = {
  get: () => transaction(['sessions'], 'readonly', ({ sessions }) => answer(sessions.get(ROUTE))),
  put: (record) => transaction(['sessions'], 'readwrite', ({ sessions }) => answer(sessions.put({ ...record, route: ROUTE }))),
  forget: () => transaction(['sessions'], 'readwrite', ({ sessions }) => answer(sessions.delete(ROUTE))),
}

/** Brave's own parts: its `fetch`, and the site permissions and the request rule, which the shell asks (#997). */
export const BROWSER = Object.freeze({
  fetch: (...asked) => fetch(...asked),
  kept: keptSession,
  permissions: {
    request: (origins) => shell.allowSites(origins),
    remove: (origins) => shell.dropSites(origins),
  },
  rule: {
    add: () => shell.keepRule(RULE),
    remove: () => shell.dropRule(RULE.id),
  },
})

/** Supernote Cloud's connection, on while a session is kept and the person did not turn it off. */
export const cloudConnection = cloudConnectionOver(BROWSER)
