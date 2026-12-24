// The tablet over Wi-Fi (#972): Device Link's `BrowserLink.java`, reached over plain HTTP, every request
// and answer after the pairing encrypted and authenticated with a key the pairing made. This file is
// the protocol only, with Web Crypto and fetch and nothing kept; `paired.js` keeps the pairing. The
// protocol and what an attacker on the same Wi-Fi can do: docs/security.md › Ink Pages over Wi-Fi.
//
// Pairing: ECDH on P-256, then the six digits the tablet shows proven one bit at a time with
// commitments (Bluetooth's passkey method), so a recording gives neither the key nor the code offline.
import { EDIT_LIMITS } from './edit-limits.js'

/** The tablet's port; its owner is `BrowserLink.PORT`, which tablet.test.mjs reads. */
export const PORT = 53318
const PAIR = '/inktools/v1/pair'
const CALL = '/inktools/v1/call'
const LABEL = 'inktools-browser/1 '
const ROUNDS = 20
const SIZES = { key: 91, id: 16, nonce: 16, mac: 32, iv: 12, counter: 8, tag: 16, frame: 4, keyBits: 256 }
const HTTP = { ok: 200 }
const SCHEME = 'http://'
/** The home networks of RFC 1918, and this computer for the tests: each a first byte and, for 172, the second's range. */
const NETWORKS = [[10], [127], [172, 16, 31], [192, 168]]
const MOST_OF = { byte: 255, port: 65535 }
/** The most a request may hold, `BrowserLink.MAX_CALL_BYTES` (tablet.test.mjs reads it), and an answer: a 30 MiB note and its JSON. */
export const MOST = { call: 1024 * 1024 + 1024, answer: 30 * 1024 * 1024 + 64 * 1024 + 64 }
/** How long each request may take, in ms: a pairing step, a call, and a pull of a large note. */
export const WAIT = { step: 10_000, call: 20_000, pull: 120_000 }

/**
 * The sentence of the first limit of one edit request that `request`, the helper's `{ path, ops }`, goes
 * past, or null (#894). The limits, their sentences and the examples test/limits.test.mjs runs are in
 * registry/edit-requests.json; a length counts UTF-16 units, as the helper's JavaScript does.
 */
export function limitRefusal(request) {
  const ops = Array.isArray(request?.ops) ? request.ops : []
  const over = (name, count, operation = 0) => {
    const { most, sentence } = EDIT_LIMITS[name]
    if (count <= most) return null
    return sentence.replaceAll('{most}', most).replaceAll('{count}', count).replaceAll('{operation}', operation)
  }
  const length = (text) => (typeof text === 'string' ? text.length : 0)
  let found = over('operations', ops.length)
  ops.forEach((op, index) => {
    const number = index + 1
    const elements = Array.isArray(op?.elements) ? op.elements : []
    const texts = elements.filter((element) => element?.kind === 'text').map((element) => element.text)
    if (op?.op === 'modifyElements') texts.push(op.text)
    found ??= over('elements', Math.max(elements.length, Array.isArray(op?.nums) ? op.nums.length : 0), number)
    for (const text of texts) found ??= over('text', length(text), number)
    if (op?.op === 'insertKeyword') found ??= over('keyword', length(op.text), number)
  })
  return found
}

const CURVE = { name: 'ECDH', namedCurve: 'P-256' }
const encoder = new TextEncoder()
const subtle = globalThis.crypto.subtle

/** A refusal or failure of the tablet route, by its kind; `status` is the HTTP status when one came. */
export class TabletError extends Error {
  constructor(kind, status = null) {
    super(`the tablet route failed: ${kind}`)
    this.kind = kind
    this.status = status
  }
}

/** An IPv4 address on a home network (or this computer, for the tests), and a port. */
export function tabletAddress(host, port = PORT) {
  const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(host))?.slice(1).map(Number)
  const home = ([first, low, high = low]) => parts[0] === first && (low === undefined || (parts[1] >= low && parts[1] <= high))
  const private4 = parts && parts.every((part) => part <= MOST_OF.byte) && NETWORKS.some(home)
  if (!private4 || !Number.isInteger(port) || port < 1 || port > MOST_OF.port) throw new TabletError('bad-address')
  return { host: parts.join('.'), port }
}

// MARK: Bytes

const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}
const label = (name) => encoder.encode(LABEL + name)
const random = (size) => globalThis.crypto.getRandomValues(new Uint8Array(size))
const same = (one, other) => one.length === other.length && one.every((byte, at) => byte === other[at])
const bit = (code, index) => (code >> index) & 1
function length(size) {
  const bytes = new Uint8Array(SIZES.frame)
  new DataView(bytes.buffer).setUint32(0, size)
  return bytes
}
function counterBytes(counter) {
  const bytes = new Uint8Array(SIZES.counter)
  new DataView(bytes.buffer).setBigUint64(0, BigInt(counter))
  return bytes
}

/** The next counter of a call: past the last one sent, and past the clock, so a lost count still rises. */
export const nextCounter = (last, now = Date.now()) => Math.max(last + 1, now)

// MARK: HTTP

/** One POST to the tablet; resolves `{ status, bytes }`, rejects `unreachable` when no answer came. */
async function post(address, path, body, wait) {
  // The manifest can name the port only, so every request is held to a home network here (#972).
  const { host, port } = tabletAddress(address.host, address.port)
  let reply
  try {
    reply = await fetch(`${SCHEME}${host}:${port}${path}`, {
      method: 'POST', body, headers: { 'Content-Type': 'application/octet-stream' },
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(wait),
    })
  } catch {
    throw new TabletError('unreachable')
  }
  if (Number(reply.headers.get('content-length') ?? 0) > MOST.answer) throw new TabletError('too-large', reply.status)
  const bytes = new Uint8Array(await reply.arrayBuffer().catch(() => { throw new TabletError('unreachable') }))
  if (bytes.length > MOST.answer) throw new TabletError('too-large', reply.status)
  return { status: reply.status, bytes }
}

const PAIR_REFUSED = { 400: 'refused', 403: 'wrong-code', 409: 'busy', 410: 'expired', 423: 'locked' }
const CALL_REFUSED = { 403: 'refused', 409: 'replayed', 413: 'too-large' }

// MARK: Pairing

const hmac = async (key, data) => new Uint8Array(await subtle.sign('HMAC',
  await subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), data))

/** One side's commitment to bit `index` of the code, bound to this exchange's two keys. */
const commit = (nonce, side, { sid, pkE, pkT }, index, value) =>
  hmac(nonce, join(label('commit'), encoder.encode(side), sid, [index], pkE, pkT, [value]))

const hkdf = (salt, info) => ({ name: 'HKDF', hash: 'SHA-256', salt, info })

/**
 * Starts a pairing: the tablet shows its code. Resolves what `finishPairing` needs, which holds the
 * ephemeral private key and must stay in this page's memory only.
 */
export async function startPairing(address) {
  const keys = await subtle.generateKey(CURVE, false, ['deriveBits'])
  const pkE = new Uint8Array(await subtle.exportKey('spki', keys.publicKey))
  const { status, bytes } = await post(address, PAIR, join([0], pkE), WAIT.step)
  if (status !== HTTP.ok) throw new TabletError(PAIR_REFUSED[status] ?? 'refused', status)
  if (bytes.length !== SIZES.id + SIZES.key) throw new TabletError('not-the-tablet')
  const sid = bytes.slice(0, SIZES.id)
  const pkT = bytes.slice(SIZES.id)
  let theirs
  try {
    theirs = await subtle.importKey('spki', pkT, CURVE, false, [])
  } catch {
    throw new TabletError('not-the-tablet')
  }
  const dh = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: theirs }, keys.privateKey, SIZES.keyBits))
  return { address, sid, pkE, pkT, dh }
}

/**
 * Proves the code the person typed, 20 rounds in 21 requests, and resolves the pairing: its id and two
 * keys that cannot be exported. Each opening leaves only once the tablet's commitment for that round
 * is here, and each of the tablet's openings is checked before the next of ours leaves.
 */
export async function finishPairing(started, typed) {
  if (!/^\d{6}$/.test(String(typed))) throw new TabletError('bad-code')
  const code = Number(typed)
  let opening = new Uint8Array(SIZES.nonce)
  let theirs = null
  for (let index = 0; index <= ROUNDS; index += 1) {
    const nonce = random(SIZES.nonce)
    const ours = index === ROUNDS ? new Uint8Array(SIZES.mac) : await commit(nonce, 'extension', started, index, bit(code, index))
    const { status, bytes } = await post(started.address, PAIR, join([1], started.sid, [index], opening, ours), WAIT.step)
    if (status !== HTTP.ok) throw new TabletError(PAIR_REFUSED[status] ?? 'refused', status)
    if (bytes.length !== SIZES.nonce + (index === ROUNDS ? SIZES.id + SIZES.mac : SIZES.mac)) throw new TabletError('not-the-tablet')
    if (index > 0) {
      const expected = await commit(bytes.slice(0, SIZES.nonce), 'tablet', started, index - 1, bit(code, index - 1))
      // A tablet that does not know the code, or someone who answers in its place.
      if (!same(expected, theirs)) throw new TabletError('not-the-tablet')
    }
    if (index === ROUNDS) return keys(started, bytes.slice(SIZES.nonce, SIZES.nonce + SIZES.id), bytes.slice(SIZES.nonce + SIZES.id))
    theirs = bytes.slice(SIZES.nonce)
    opening = nonce
  }
  throw new TabletError('not-the-tablet')
}

/** The pairing's keys, derived as `BrowserLink.finish` does, once the tablet's tag proves it holds them. */
async function keys({ address, sid, pkE, pkT, dh }, id, tag) {
  const salt = new Uint8Array(await subtle.digest('SHA-256', join(sid, pkE, pkT)))
  const shared = await subtle.importKey('raw', dh, 'HKDF', false, ['deriveBits'])
  const bits = new Uint8Array(await subtle.deriveBits(hkdf(salt, join(label('key'), id)), shared, SIZES.keyBits))
  const base = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey'])
  bits.fill(0)
  dh.fill(0)
  const derive = (use, algorithm, usages) => subtle.deriveKey(hkdf(id, label(use)), base, algorithm, false, usages)
  const confirm = await derive('confirm', { name: 'HMAC', hash: 'SHA-256', length: SIZES.keyBits }, ['verify'])
  if (!await subtle.verify('HMAC', confirm, tag, join(label('tablet'), sid))) throw new TabletError('not-the-tablet')
  return {
    ...address, id,
    request: await derive('request', { name: 'AES-GCM', length: SIZES.keyBits }, ['encrypt']),
    answer: await derive('answer', { name: 'AES-GCM', length: SIZES.keyBits }, ['decrypt']),
  }
}

// MARK: Calls

/**
 * One request to a paired tablet with the counter `counter`, which the caller kept before: resolves
 * `{ json, bytes }`, the tablet's answer and, for a pull, the note after it. An answer that does not
 * open for this very request is `not-the-tablet`, never data.
 */
export async function callTablet(pairing, counter, request, { wait = WAIT.call } = {}) {
  const text = encoder.encode(JSON.stringify(request))
  const count = counterBytes(counter)
  const iv = random(SIZES.iv)
  if (text.length + SIZES.frame + SIZES.id + SIZES.counter + SIZES.iv + SIZES.tag > MOST.call) throw new TabletError('too-large')
  const sealed = new Uint8Array(await subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: join(label('request'), pairing.id, count) }, pairing.request, join(length(text.length), text)))
  const { status, bytes } = await post(pairing, CALL, join(pairing.id, count, iv, sealed), wait)
  if (status !== HTTP.ok) throw new TabletError(CALL_REFUSED[status] ?? 'failed', status)
  let plain
  try {
    plain = new Uint8Array(await subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, SIZES.iv), additionalData: join(label('answer'), pairing.id, count) },
      pairing.answer, bytes.slice(SIZES.iv)))
  } catch {
    throw new TabletError('not-the-tablet')
  }
  const size = plain.length < SIZES.frame ? Infinity : new DataView(plain.buffer).getUint32(0)
  if (size > plain.length - SIZES.frame) throw new TabletError('not-the-tablet')
  return { json: JSON.parse(new TextDecoder().decode(plain.subarray(SIZES.frame, SIZES.frame + size))), bytes: plain.slice(SIZES.frame + size) }
}
