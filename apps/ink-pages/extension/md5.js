// MD5, which Web Crypto does not give, for Supernote Cloud (#363, `cloud.js`): the cloud checks a note by its
// MD5, and a sign-in sends the password only as a digest salted once. Ported from the trial's `hash.js`
// (trials/brave-extension), whose sign-in is ported from sncloud-swift, MIT License; the notice is in
// apps/ink-pages/NOTICE.md.
const SHIFTS = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]]
const TABLE = Array.from({ length: 64 }, (_, at) => Math.floor(Math.abs(Math.sin(at + 1)) * 2 ** 32) | 0)
/** Which word each step of a round reads: `step * factor + offset`. */
const ORDER = [[1, 0], [5, 1], [3, 5], [7, 0]]
const BLOCK = 64
const WORD = 4
const WORDS = BLOCK / WORD
const LENGTH_FIELD = 8

export const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
const utf8 = (text) => new TextEncoder().encode(text)

/** The MD5 of `bytes`, in lowercase hex. */
export function md5(bytes) {
  const size = (Math.floor((bytes.length + LENGTH_FIELD) / BLOCK) + 1) * BLOCK
  const padded = new Uint8Array(size)
  padded.set(bytes)
  padded[bytes.length] = 0x80
  const view = new DataView(padded.buffer)
  view.setBigUint64(size - LENGTH_FIELD, BigInt(bytes.length) * 8n, true)
  const state = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476]
  for (let start = 0; start < size; start += BLOCK) {
    let [a, b, c, d] = state
    for (let step = 0; step < BLOCK; step++) {
      const round = Math.floor(step / WORDS)
      const [factor, offset] = ORDER[round]
      const mix = [(b & c) | (~b & d), (d & b) | (~d & c), b ^ c ^ d, c ^ (b | ~d)][round]
      const word = (step * factor + offset) % WORDS
      const sum = (a + mix + TABLE[step] + view.getInt32(start + word * WORD, true)) | 0
      const shift = SHIFTS[round][step % WORD]
      ;[a, d, c, b] = [d, c, b, (b + ((sum << shift) | (sum >>> (32 - shift)))) | 0]
    }
    ;[a, b, c, d].forEach((value, at) => { state[at] = (state[at] + value) | 0 })
  }
  const out = new DataView(new ArrayBuffer(state.length * WORD))
  state.forEach((value, at) => out.setInt32(at * WORD, value, true))
  return hex(new Uint8Array(out.buffer))
}

/** What a sign-in sends in place of the password: hex(SHA-256(hex(MD5(password)) + salt)). */
export async function passwordDigest(password, salt) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(md5(utf8(password)) + salt))))
}
