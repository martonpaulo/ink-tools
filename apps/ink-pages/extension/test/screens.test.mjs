// Which screens a change draws, the approved pictures and the measured layout (#885):
//   node --test extension/test/screens.test.mjs
// The tests in Brave also need a build: INK_PAGES_EXTENSION=<folder>.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { greyPixels, pngSize } from '../../scripts/lib/png.mjs'
import { drive } from './driver.mjs'
import { sample, samples } from './samples.mjs'
import { affected, differing, MAIN, MEASURE, ROOT, rule, SCREENS } from './screens.mjs'

const APP = 'apps/ink-pages'
const FIXTURES = path.join(import.meta.dirname, '../../NoteFormat/Tests/NoteFormatTests/Fixtures')
const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const inBrave = { skip: !extension ? 'no build: make extension' : !braveIsHere && 'no Brave on this computer' }
// Read from the folder, not from Git, so that the test runs in a copy with no repository, as in an image.
const files = (folder) => fs.readdirSync(path.join(ROOT, folder), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile()).map((entry) => path.relative(ROOT, path.join(entry.parentPath, entry.name)))

test('a change to one part draws only the screens that part shows, and says why', () => {
  const kept = ['start', 'reading', 'library', 'search-all', 'library-filters', 'library-copies', 'compare', 'compare-keep', 'remove', 'settings-developer', 'developer-structure', 'synced', 'sync-sending', 'sync-waiting', 'sync-cannot',
    'sync-unsent', 'sync-discarded', 'not-downloaded', 'downloaded', 'edit-waiting', 'edit-refused']
  const { draw, skip, quiet } = affected([`${APP}/extension/library.js`, 'docs/product.md'])
  assert.deepEqual(draw.map(({ screen }) => screen), kept)
  assert.match(draw[0].why, /extension\/library\.js \(keeps each note opened/)
  assert.deepEqual(skip, SCREENS.filter((screen) => !kept.includes(screen)))
  assert.deepEqual(quiet, ['docs/product.md'])
})

test('a change to the styles draws every screen, and one to a test of another part none', () => {
  assert.deepEqual(affected([`${APP}/extension/page.css`]).draw.map(({ screen }) => screen), SCREENS)
  assert.deepEqual(affected([`${APP}/extension/test/keep.test.mjs`]).draw, [])
})

test('every file of the extension, and every input of its screens, has its rule', () => {
  for (const file of [...files(`${APP}/extension`), ...files(`${APP}/Sources`), 'trials/brave-extension/open.mjs']) {
    assert.ok(rule(file), `${file} has no rule in extension/test/screens.mjs`)
  }
  assert.throws(() => affected([`${APP}/extension/new-part.js`]), /new-part\.js has no rule/)
})

test('every module the page loads draws at least one screen', () => {
  const folder = path.join(ROOT, APP, 'extension')
  const loaded = new Set(['page.js', 'note-worker.js', 'worker.js', 'shells/extension/background.js', 'shells/extension/page-shell.js'])
  for (const file of loaded) {
    const source = fs.readFileSync(path.join(folder, file), 'utf8')
    for (const [, imported, worker] of source.matchAll(/from '(?:\.\/|\.\.\/\.\.\/)([^']+)'|new Worker\('(?:\.\/)?([^']+)'/g)) {
      loaded.add(imported ?? worker)
    }
  }
  for (const file of loaded) assert.ok(rule(`${APP}/extension/${file}`).screens.length > 0, `${file} draws no screen`)
})

test('every main screen is a screen, and has its approved pictures', () => {
  for (const screen of MAIN) {
    assert.ok(SCREENS.includes(screen), screen)
    for (const look of ['light', 'dark']) {
      assert.ok(fs.existsSync(path.join(import.meta.dirname, 'approved', `extension-${screen}-${look}-default.png`)), `${screen} ${look}`)
    }
  }
})

test('two pictures are compared pixel by pixel', () => {
  const [one, other] = ['content-p1.png', 'content-p2.png'].map((name) => fs.readFileSync(path.join(FIXTURES, name)))
  assert.equal(differing(one, one), 0)
  assert.ok(differing(one, other) > 0)
  assert.equal(differing(one, fs.readFileSync(path.join(FIXTURES, 'landscape-p1.png'))), Infinity)
})

let page
before(async () => {
  if (!inBrave.skip) page = await drive(extension, { width: 320, height: 640 })
})
after(async () => { await page?.brave.finish() })

test('the measure finds cut text, overlap and sideways scroll', inBrave, async () => {
  assert.deepEqual(await page.evaluate(MEASURE), [])
  // The page's policy refuses a <style> element; a style sheet made in script is the way in.
  await page.evaluate(`(() => {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync('#start h1 { width: 1em; white-space: nowrap; overflow: hidden; }' +
      '#start img { position: relative; top: 90px; } #start p { width: 600px; }' +
      '#start .primary { width: 3em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }')
    document.adoptedStyleSheets = [sheet]
  })()`)
  const problems = await page.evaluate(MEASURE)
  assert.ok(problems.some((one) => one.startsWith('cut text: h1')), problems.join('\n'))
  assert.ok(problems.some((one) => one.startsWith('overlap: img')), problems.join('\n'))
  assert.ok(problems.some((one) => one.startsWith('sideways scroll')), problems.join('\n'))
  assert.ok(problems.some((one) => one.startsWith('cut text: button «Open Note…», shortened')), problems.join('\n'))
})

// The tablet writes its blackest grey as 0 on some pages and 1 on others, so no reader can match every
// one exactly: a pixel may differ by one grey level, and only there (#885).
test('every page the extension draws has the tablet picture\'s greys', inBrave, async () => {
  let compared = 0
  for (const note of samples.filter(({ file }) => path.dirname(file) === FIXTURES)) {
    const pictures = fs.readdirSync(FIXTURES).filter((name) => name.startsWith(`${note.name}-p`) && /-p\d+\.png$/.test(name))
    if (pictures.length === 0) continue
    await page.reload()
    await page.choose(sample(note.name).file)
    await page.until(`document.getElementById('name').textContent === '${note.name}.note'`)
    for (const picture of pictures) {
      const at = Number(picture.match(/-p(\d+)\.png$/)[1]) - 1
      const canvas = `document.querySelectorAll('#pages .page')[${at}].querySelector('.sheet canvas')`
      await page.evaluate(`document.querySelectorAll('#list button')[${at}].click()`)
      await page.until(`${canvas}.width > 0`)
      const shown = Buffer.from(await page.evaluate(`(() => {
        const canvas = ${canvas}
        const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
        let text = ''
        for (let at = 0; at < data.length; at += 4) text += String.fromCharCode(data[at])
        return btoa(text)
      })()`), 'base64')
      const png = fs.readFileSync(path.join(FIXTURES, picture))
      const tablet = greyPixels(png)
      const { width, height } = pngSize(png)
      assert.equal(shown.length, width * height, `${picture}: another size than the tablet's`)
      const off = tablet.reduce((count, grey, pixel) => count + (grey !== shown[pixel]), 0)
      const far = tablet.findIndex((grey, pixel) => Math.abs(grey - shown[pixel]) > 1)
      assert.equal(far, -1, `${picture}: pixel ${far} is ${shown[far]}, the tablet's ${tablet[far]}`)
      console.log(`${picture}: ${off} of ${tablet.length} pixels one grey level off the tablet's`)
      compared += 1
    }
  }
  assert.ok(compared > 0, 'no sample note has the tablet\'s picture beside it')
})

test('the measure lets a check box sit on the picture of its own label, and no other', inBrave, async () => {
  await page.evaluate(`(() => {
    const label = document.createElement('label')
    label.htmlFor = 'pick-test'
    const img = document.createElement('img')
    img.width = 40; img.height = 40
    img.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='
    label.append(img)
    const box = document.createElement('input')
    box.type = 'checkbox'; box.id = 'pick-test'
    box.style.cssText = 'position:absolute;top:0;left:0;width:20px;height:20px'
    const other = document.createElement('input')
    other.type = 'checkbox'; other.id = 'pick-other'
    other.style.cssText = 'position:absolute;top:0;left:0;width:20px;height:20px'
    const holder = document.createElement('div')
    holder.id = 'pick-holder'
    holder.style.cssText = 'position:relative;height:50px'
    holder.append(box, label)
    // Body, not #start: an earlier test's screen may have left #start hidden, and then nothing is measured.
    document.body.append(holder)
    window.__other = other
  })()`)
  assert.deepEqual((await page.evaluate(MEASURE)).filter((one) => one.includes('pick-')), [])
  await page.evaluate(`document.querySelector('#pick-holder').append(window.__other)`)
  const problems = await page.evaluate(MEASURE)
  assert.ok(problems.some((one) => one.includes('pick-other')), problems.join('\n'))
  await page.evaluate(`document.querySelector('#pick-holder').remove()`)
})
