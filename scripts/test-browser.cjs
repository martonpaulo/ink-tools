// How Ink Tools starts a test browser: through `bench-browser`, which draws on the graphics card, waits for a free
// place and keeps every test browser of the computer under one CPU limit, or directly where it is not installed, as on
// CI (#1049). The CommonJS form of Workbench's `test-browser.mjs` (martonpaulo/workbench#3616), since the renders run
// in Jest, which loads no ES module. Node built-ins only.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const launcher = () => path.join(os.homedir(), '.local', 'bin', 'bench-browser');
/** In ms: a start limit that covers the wait for a free place. */
const START = 180_000;

/** The file that `program` names, searched on PATH as a spawn does; the launcher takes only a path. */
function onPath(program) {
  if (program.includes(path.sep)) return program;
  return (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)
    .map(folder => path.join(folder, program)).find(file => fs.existsSync(file)) ?? program;
}

/**
 * Launch options for `program`, the browser the project pins. `software` asks for software drawing, for a test that
 * compares exact pixels or a picture shared with CI. `args` are the browser's own.
 */
function testBrowser(program, {args = [], software = false} = {}) {
  if (!fs.existsSync(launcher())) return {executablePath: program, args};
  return {
    executablePath: launcher(),
    args: [`--bench-program=${onPath(program)}`, ...(software ? ['--bench-draw=software'] : []), ...args],
    timeout: START,
  };
}

/**
 * `testBrowser` for Playwright's `chromium.launch()`: `program` is the build to start in place of Playwright's own.
 * Without the launcher, Playwright chooses as it does with no options.
 */
function testBrowserOptions(chromium, {program, software = false} = {}) {
  if (!fs.existsSync(launcher())) return program ? {executablePath: program} : {};
  return testBrowser(program ?? chromium.executablePath(), {software});
}

module.exports = {testBrowser, testBrowserOptions};
