/**
 * Whether a Playwright browsers folder holds a build this computer can run (#287). A main checkout
 * whose `.scratch/pw255/` came from the Mac holds only `chrome-mac-arm64` builds; on Linux the
 * renders must then keep Playwright's own browsers folder, or every launch fails. Playwright unpacks
 * each build as `<browser>-<revision>/chrome[-headless-shell]-<platform>`, `linux64` or `mac-arm64`.
 * CommonJS, as the Jest config that calls it is.
 */
const fs = require('fs');
const path = require('path');

/** The word in a build's folder name for each Node platform Playwright builds Chromium for. */
const PLATFORM_WORDS = {darwin: 'mac', linux: 'linux'};

const listOrNone = dir => {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
};

/** True when one `<browser>-<revision>` folder of `browsers` has a Chromium build for `platform`. */
function holdsBuildFor(browsers, platform, list = listOrNone) {
  const word = PLATFORM_WORDS[platform];
  if (!word) {
    return false;
  }
  return list(browsers).some(build =>
    list(path.join(browsers, build)).some(folder => folder.startsWith('chrome') && folder.includes(`-${word}`)),
  );
}

module.exports = {holdsBuildFor};
