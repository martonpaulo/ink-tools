// The release step of the extension (#974): checks a built extension against listing.json, then writes the
// one file the owner uploads to the store.
//   node extension/store/package.mjs <built extension> <folder for the package>
// It refuses an access of the manifest with no recorded reason, a reason nothing asks for, a site asked for
// at install, code from outside the package, and a file of a kind the extension does not have. It also writes
// no package while an access `waits` for a decision; remove that line of listing.json once it is made.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { zip } from '../zip.js'

const LISTING = new URL('listing.json', import.meta.url)
/** The manifest's keys that give no access. Any other key needs a reason under its own name. */
const PLAIN = new Set(['manifest_version', 'name', 'version', 'description', 'minimum_chrome_version', 'background',
  'action', 'icons', 'homepage_url', 'content_security_policy'])
const LISTS = ['permissions', 'optional_permissions', 'optional_host_permissions']
/** These reach a site as soon as the extension is installed; a connection asks when it is turned on. */
const AT_INSTALL = ['host_permissions', 'content_scripts']
/** Sources of a content security policy that stay inside the package. */
const INSIDE = new Set(["'self'", "'none'"])
const KINDS = new Set(['.html', '.css', '.js', '.json', '.png', '.wasm'])
/** The store's limit on the short description, in characters. */
const SHORT_DESCRIPTION = 132
/** One date for every file, so the same build gives the same package. */
const DATE = new Date(1980, 0, 1)

/** Every access `manifest` asks for, as the keys of listing.json's `access`. */
export function accessOf(manifest) {
  const asked = LISTS.flatMap((key) => (manifest[key] ?? []).map((one) => `${key} ${one}`))
  for (const [page, policy] of Object.entries(manifest.content_security_policy ?? {})) {
    if (page !== 'extension_pages') asked.push(`content_security_policy ${page}`)
    for (const directive of policy.split(';')) {
      const [name, ...sources] = directive.trim().split(/\s+/)
      asked.push(...sources.filter((source) => !INSIDE.has(source)).map((source) => `${name} ${source}`))
    }
  }
  const known = [...PLAIN, ...LISTS, ...AT_INSTALL]
  return [...asked, ...Object.keys(manifest).filter((key) => !known.includes(key))]
}

/** What brings code from outside the package, as `[what, pattern]`; a pattern matches the fault. */
const OUTSIDE = {
  '.js': [
    ['an import from outside the package', /\b(?:from|import)\s*\(?\s*(['"`])(?!\.\/)[^'"`]*\1/],
    ['an import of a computed name', /\bimport\s*\(\s*[^'"`\s]/],
    ['importScripts', /\bimportScripts\s*\(/],
    ['eval', /\beval\s*\(/],
    ['new Function', /\bnew\s+Function\b/],
    ['WebAssembly that is not a file of the package',
      /\bWebAssembly\s*\.\s*(?:compile|instantiate)\w*\s*\(\s*(?!fetch\(\s*'[\w-]+\.wasm'\s*\))/],
  ],
  '.html': [
    ['a script that is not a file of the package', /<script\b(?![^>]*\bsrc="[\w-]+\.js")/i],
    ['a script or a style by address', /<(?:script|link|iframe)\b[^>]*\b(?:src|href)="(?:[a-z][a-z+.-]*:|\/\/)/i],
  ],
}

/** The files of `folder` and of its folders, by their path in the package, in one order. */
function filesOf(folder) {
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((one) => !one.isDirectory())
    .map((one) => path.relative(folder, path.join(one.parentPath, one.name)).split(path.sep).join('/')).sort()
}

/** Why the built extension in `folder` cannot be published, one sentence each; none when it can. */
export function problems(folder, listing) {
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'))
  const found = []
  const asked = new Set(accessOf(manifest))
  for (const one of asked) {
    const { reason, issue } = listing.access[one] ?? {}
    if (!reason?.trim() || !Number.isInteger(issue)) found.push(`«${one}» has no reason and issue in listing.json`)
  }
  for (const one of Object.keys(listing.access)) if (!asked.has(one)) found.push(`listing.json gives a reason for «${one}», which the manifest does not ask for`)
  for (const key of AT_INSTALL) if (key in manifest) found.push(`«${key}» reaches a site at install; use optional_host_permissions and ask when the connection is turned on`)
  if (!manifest.description || manifest.description.length > SHORT_DESCRIPTION) found.push(`the manifest's description must have 1 to ${SHORT_DESCRIPTION} characters`)
  for (const file of filesOf(folder)) {
    const kind = path.extname(file)
    if (!KINDS.has(kind) || (kind === '.json' && file !== 'manifest.json')) found.push(`${file} is not a file of the extension`)
    const text = OUTSIDE[kind] ? fs.readFileSync(path.join(folder, file), 'utf8') : ''
    for (const [what, pattern] of OUTSIDE[kind] ?? []) if (pattern.test(text)) found.push(`${file} has ${what}`)
  }
  return found
}

/** Checks `folder` and writes its package into `out`; the package's path. */
export async function pack(folder, out, listing = JSON.parse(fs.readFileSync(LISTING, 'utf8'))) {
  const found = problems(folder, listing)
  for (const [one, { waits }] of Object.entries(listing.access)) if (waits) found.push(`«${one}» waits for ${waits}`)
  if (found.length > 0) throw new Error(`no package written:\n${found.map((one) => `- ${one}`).join('\n')}`)
  const { version } = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'))
  const entries = filesOf(folder).map((name) => ({ name, date: DATE, file: new Blob([fs.readFileSync(path.join(folder, name))]) }))
  const file = path.join(out, `ink-pages-${version}.zip`)
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(file, Buffer.from(await (await zip(entries)).arrayBuffer()))
  return file
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [folder, out] = process.argv.slice(2)
  if (!folder || !out) {
    console.error('usage: package.mjs <built extension> <folder for the package>')
    process.exit(2)
  }
  try {
    console.log(`package: ${await pack(folder, out)}`)
  } catch (error) {
    console.error(`package: ${error.message}`)
    process.exit(1)
  }
}
