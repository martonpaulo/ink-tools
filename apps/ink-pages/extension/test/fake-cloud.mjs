// A stand-in for Supernote Cloud (#363), for the tests of `cloud.js`: it answers each call as the trial of
// #967 and its research note recorded (trials/brave-extension, docs/research/2026-12-browser-extension.md):
// the salt, the sign-in with a code sent by email, the sign-out, the list of a folder, a note found by its
// path, its download from the file storage, an upload (a slot, the bytes put in the file storage, then the
// call that makes them the note, in place with its id), and the refusal of a request that carries an `Origin`. Every
// account, password, code and token here is made up; no request leaves this computer.
//   handle(host, method, path, headers, body)  answers one request: { status, body }
//   fetcher()                                   the same as a `fetch`, for Node
//   serve()                                     the same over HTTPS on 127.0.0.1, for Brave: { port, close }
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import https from 'node:https'
import os from 'node:os'
import path from 'node:path'

export const EMAIL = 'reader@example.com'
export const PASSWORD = 'Invented-Passw0rd-for-tests'
export const CODE = '305127'
/** The cloud's folder of notes, under which `hold` puts a note. */
export const NOTES = '/NOTE/Note'
const md5 = (bytes) => createHash('md5').update(bytes).digest('hex')
const sha256hex = (text) => createHash('sha256').update(text).digest('hex')
const STORAGE = 'bucket.s3.eu-west-2.amazonaws.com'
const CODE_KEY = 'code-key-1'
/** The service's codes, as the trial saw them: a wrong account or password, a code needed, a wrong code, a session gone, a path not there. */
const CODES = { wrong: 'E0019', needsCode: 'E1760', wrongCode: 'E1756', gone: 'E0712', missing: 'E0318', badUpload: 'E0324', unknown: 'E9999' }
const OK = 200
const FORBIDDEN = 403
const MISSING = 404

export class FakeCloud {
  requests = []
  /** The notes by their full path, such as `/NOTE/Note/Tests/One.note`. */
  files = new Map()
  sessions = new Set()
  issued = []
  salts = new Set()
  blobs = new Map()
  /** The keys of the file storage an upload may put bytes at. */
  slots = new Set()
  wantCode = true
  /** While above 0, the file storage refuses so many uploads, one each, as a storage that fails would. */
  refuseUploads = 0
  /** The name of a call at which every session ends, as after about 30 days, once: a session that ends in the middle of a save. */
  expireOn = null
  /** Called once each upload is in the file storage, before the call that makes it the note: a test changes the note there. */
  onStored = null
  nextId = 900719925474099301n

  /** Puts a note at `where`, or changes the one there, keeping its id as the cloud does; resolves `where`. */
  hold(where, bytes) {
    const old = this.files.get(where)
    this.files.set(where, { id: old?.id ?? this.nextId++, bytes: Buffer.from(bytes) })
    return where
  }

  /** Ends every session, as the service does after about 30 days. */
  expire() {
    this.sessions.clear()
  }

  /** The requests to the service's own host, by the name of the call. */
  calls(name) {
    return this.requests.filter(({ host, path: called }) => !host.endsWith('.amazonaws.com') && called === `/api/${name}`)
  }

  handle(host, method, address, headers, body) {
    this.requests.push({ host, method, path: address, headers, body: body.toString('latin1') })
    if (host.endsWith('.amazonaws.com')) return this.#storage(method, address, headers, body)
    // The service refuses a foreign origin with an empty 403, before any other check.
    if (headers.origin) return { status: FORBIDDEN, body: '' }
    const input = JSON.parse(body.toString() || '{}')
    const answer = this.#answer(address.replace(/^\/api\//, ''), input, headers)
    // Identifiers travel as bare numbers, past what a JavaScript number holds.
    const json = JSON.stringify(answer, (_, value) => (typeof value === 'bigint' ? `#${value}#` : value)).replace(/"#(\d+)#"/g, '$1')
    return { status: OK, body: json }
  }

  #storage(method, address, headers, body) {
    if (headers['x-access-token']) return { status: 400, body: 'a token was sent to the storage' }
    const key = address.slice(1).split('?')[0]
    if (method === 'PUT') {
      if (!this.slots.has(key) || headers.authorization !== `AWS4 ${key}`) return { status: FORBIDDEN, body: '' }
      if (this.refuseUploads > 0) {
        this.refuseUploads -= 1
        return { status: 500, body: '' }
      }
      this.blobs.set(key, Buffer.from(body))
      this.onStored?.()
      return { status: OK, body: '' }
    }
    if (method !== 'GET' || !this.blobs.has(key)) return { status: MISSING, body: '' }
    return { status: OK, body: this.blobs.get(key) }
  }

  #entry(where) {
    const file = this.files.get(where)
    return file && { tag: 'file', id: file.id, name: where.split('/').at(-1), content_hash: md5(file.bytes), size: file.bytes.length }
  }

  #list(folder) {
    const names = new Map()
    for (const [where] of this.files) {
      if (!where.startsWith(`${folder}/`)) continue
      const [first, ...rest] = where.slice(folder.length + 1).split('/')
      names.set(first, rest.length > 0 ? { tag: 'folder', id: 1, name: first } : this.#entry(where))
    }
    return [...names.values()]
  }

  #answer(call, input, headers) {
    const no = (errorCode) => ({ success: false, errorCode, errorMsg: `refused for ${EMAIL}` })
    const open = () => {
      const token = `token-${randomUUID()}`
      this.sessions.add(token)
      this.issued.push(token)
      return { success: true, token }
    }
    if (call === 'official/user/query/random/code') {
      const salt = randomUUID()
      this.salts.add(salt)
      return { success: true, randomCode: salt, timestamp: 1797000000000 }
    }
    if (call === 'official/user/account/login/new') {
      const good = [...this.salts].some((salt) => input.password === sha256hex(md5(PASSWORD) + salt))
      this.salts.clear()
      if (!good || input.account !== EMAIL) return no(CODES.wrong)
      return this.wantCode ? no(CODES.needsCode) : open()
    }
    if (call === 'user/mail/validcode') return { success: true, validCodeKey: CODE_KEY }
    const codeIsGood = input.validCode === CODE && input.validCodeKey === CODE_KEY
    if (call === 'user/check/validcode') return codeIsGood ? { success: true } : no(CODES.wrongCode)
    if (call === 'user/sms/login') return codeIsGood ? open() : no(CODES.wrongCode)
    if (call === this.expireOn) {
      this.expireOn = null
      this.expire()
    }
    const token = headers['x-access-token']
    if (!this.sessions.has(token)) return no(CODES.gone)
    // The real service answers success and keeps the session; this one ends it, so a test sees the call.
    if (call === 'user/logout') return (this.sessions.delete(token), { success: true })
    return this.#file(call, input) ?? no(CODES.unknown)
  }

  #file(call, input) {
    if (call === 'file/2/files/list_folder') {
      const entries = this.#list(input.path)
      return entries.length > 0 || input.path === NOTES ? { success: true, entries } : { success: false, errorCode: CODES.missing }
    }
    if (call === 'file/3/files/query/by/path_v3') return { success: true, entriesVO: this.#entry(input.path) ?? null }
    if (call === 'file/3/files/download_v3') {
      const found = [...this.files.values()].find(({ id }) => String(id) === input.id)
      if (!found) return { success: false, errorCode: CODES.missing }
      const key = `get-${randomUUID()}`
      this.blobs.set(key, found.bytes)
      return { success: true, url: `https://${STORAGE}/${key}?X-Amz-Signature=invented`, content_hash: md5(found.bytes) }
    }
    if (call === 'file/3/files/upload/apply') {
      const key = `${randomUUID()}.note`
      this.slots.add(key)
      return { success: true, url: `https://${STORAGE}/${key}`, s3Authorization: `AWS4 ${key}`, xamzDate: '20270101T000000Z', innerName: key }
    }
    if (call === 'file/2/files/upload/finish') {
      const bytes = this.blobs.get(input.innerName)
      if (!bytes || md5(bytes) !== input.content_hash || bytes.length !== input.size) return { success: false, errorCode: CODES.badUpload }
      const where = `/${input.path}${input.fileName}`
      this.slots.delete(input.innerName)
      this.hold(where, bytes)
      return { success: true, ...this.#entry(where) }
    }
    return null
  }

  fetcher() {
    return async (address, options = {}) => {
      const url = new URL(address)
      const headers = Object.fromEntries(Object.entries(options.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]))
      const { status, body } = this.handle(url.hostname, options.method ?? 'GET', url.pathname + url.search, headers, Buffer.from(options.body ?? ''))
      return new Response(status === OK || body.length > 0 ? body : null, { status })
    }
  }

  /** Serves this stand-in over HTTPS on 127.0.0.1, with a certificate made for the run. */
  async serve() {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-fake-cloud-'))
    const [key, cert] = [path.join(folder, 'key.pem'), path.join(folder, 'cert.pem')]
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=fake-cloud', '-keyout', key, '-out', cert], { stdio: 'ignore' })
    const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (request, response) => {
      const parts = []
      request.on('data', (part) => parts.push(part))
      request.on('end', () => {
        const { status, body } = this.handle(request.headers.host.split(':')[0], request.method, request.url, request.headers, Buffer.concat(parts))
        response.writeHead(status).end(body)
      })
    })
    await new Promise((done) => server.listen(0, '127.0.0.1', done))
    const close = async () => {
      server.closeAllConnections()
      await new Promise((done) => server.close(done))
      fs.rmSync(folder, { recursive: true, force: true })
    }
    return { port: server.address().port, close }
  }
}

/**
 * Brave's arguments that send the cloud's hosts, and only those, to the stand-in on `port`. A proxy of the computer
 * would resolve the hosts itself, past these rules, and reach the service: Brave uses none here (#1011).
 */
export const toStandIn = (port) => [
  `--host-resolver-rules=MAP viewer.supernote.com 127.0.0.1:${port}, MAP ${STORAGE} 127.0.0.1:${port}, MAP *.supernote.com ~NOTFOUND, MAP *.amazonaws.com ~NOTFOUND`,
  '--ignore-certificate-errors',
  '--no-proxy-server',
]
