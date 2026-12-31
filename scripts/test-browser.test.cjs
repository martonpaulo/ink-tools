/** Each test browser starts through the shared launcher where it is installed, and as before where it is not (#1049). */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {after, before, test} = require('node:test');
const {testBrowser, testBrowserOptions} = require('./test-browser.cjs');

const kept = {HOME: process.env.HOME, PATH: process.env.PATH};
const chromium = {executablePath: () => '/pinned'};
let folder;
let launcher;

before(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-tools-test-browser-'));
  launcher = path.join(folder, '.local', 'bin', 'bench-browser');
  fs.writeFileSync(path.join(folder, 'a-browser'), '');
  Object.assign(process.env, {HOME: folder, PATH: folder});
});
after(() => {
  Object.assign(process.env, kept);
  fs.rmSync(folder, {recursive: true});
});

test('without the launcher, the browser starts itself with its own arguments', () => {
  assert.deepEqual(testBrowser('a-browser', {args: ['--one'], software: true}), {executablePath: 'a-browser', args: ['--one']});
  assert.deepEqual(testBrowserOptions(chromium, {software: true}), {});
  assert.deepEqual(testBrowserOptions(chromium, {program: '/other'}), {executablePath: '/other'});
});

test('with it, the launcher gets the full path of the browser and its arguments', () => {
  fs.mkdirSync(path.dirname(launcher), {recursive: true});
  fs.writeFileSync(launcher, '');
  const found = testBrowser('a-browser', {args: ['--one']});
  assert.equal(found.executablePath, launcher);
  assert.deepEqual(found.args, [`--bench-program=${path.join(folder, 'a-browser')}`, '--one']);
  assert.ok(found.timeout > 0);
  assert.deepEqual(testBrowser('/opt/b', {software: true}).args, ['--bench-program=/opt/b', '--bench-draw=software']);
  assert.deepEqual(testBrowserOptions(chromium).args, ['--bench-program=/pinned']);
  assert.deepEqual(testBrowserOptions(chromium, {program: '/other'}).args, ['--bench-program=/other']);
});
