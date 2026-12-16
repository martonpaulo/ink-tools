/**
 * The licence texts every package for the tablet carries at its top level (#913): `LICENSE`, the
 * GPL's own text, and `NOTICE.txt`, with every third-party notice of the code a package may hold.
 * Each `.snplg` (native-build.cjs) and each APK (the apps' build.cjs) gets the same two files.
 */
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const REPOSITORY = path.resolve(__dirname, '../..');
const LICENSE = 'LICENSE';
const NOTICE = 'NOTICE.txt';
/** The font licences a notice only links to, which the fonts' glyphs must ship with. */
const FONT_LICENSES = ['design/fonts/OFL-Figtree.txt', 'packages/picture-search/src/data/stroke-font-OFL.md'];

/** The notices a package of the subproject at `root` carries: the repository's, each shared package's, its own. */
function noticeFiles(root) {
  const packages = path.join(REPOSITORY, 'packages');
  const notices = [
    path.join(REPOSITORY, 'NOTICE.md'),
    ...fs.readdirSync(packages).sort().map(name => path.join(packages, name, 'NOTICE.md')),
    path.join(root, 'NOTICE.md'),
  ].filter(file => fs.existsSync(file));
  return [...notices, ...FONT_LICENSES.map(file => path.join(REPOSITORY, file))];
}

/** Writes both files into `folder`; their paths. */
function writeLicenseFiles(root, folder) {
  fs.mkdirSync(folder, {recursive: true});
  const license = path.join(folder, LICENSE);
  fs.copyFileSync(path.join(REPOSITORY, LICENSE), license);
  const notice = path.join(folder, NOTICE);
  const parts = noticeFiles(root).map(
    file => `==== ${path.relative(REPOSITORY, file)} ====\n\n${fs.readFileSync(file, 'utf8').trim()}\n`,
  );
  fs.writeFileSync(notice, parts.join('\n'));
  return [license, notice];
}

/** What is wrong with the licence files of the built `archive`; none when both are there. */
function licenseProblems(archive) {
  const entries = execFileSync('unzip', ['-Z1', archive], {encoding: 'utf8'}).split('\n');
  return [LICENSE, NOTICE].filter(name => !entries.includes(name)).map(name => `the package misses ${name}`);
}

module.exports = {licenseProblems, writeLicenseFiles};
