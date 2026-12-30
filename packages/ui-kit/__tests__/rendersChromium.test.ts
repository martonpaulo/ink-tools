/** The Chromium the renders launch (#736): Playwright's own when present, else the newest build of the shared folder. */
import {chooseChromium} from '../renders/chromium';

const WANTED = '/browsers/chromium-1300/chrome-linux64/chrome';
const fake = (files: string[]) => ({
  exists: (file: string) => files.some(present => present === file || present.startsWith(`${file}/`)),
  list: (dir: string) => [...new Set(files.filter(file => file.startsWith(`${dir}/`)).map(file => file.slice(dir.length + 1).split('/')[0]))],
});

describe('chooseChromium (#736)', () => {
  test('keeps Playwright\'s own Chromium when its revision is installed', () => {
    const {exists, list} = fake([WANTED, '/browsers/chromium-1243/chrome-linux64/chrome']);
    expect(chooseChromium(WANTED, '/browsers', exists, list)).toEqual({note: null});
  });

  test('launches the newest other build, and says so, when the pinned revision is missing', () => {
    const {exists, list} = fake(['/browsers/chromium-1200/chrome-linux64/chrome', '/browsers/chromium-1243/chrome-linux64/chrome', '/browsers/chromium_headless_shell-1250/chrome-linux/headless_shell', '/browsers/chromium-1260/README']);
    const choice = chooseChromium(WANTED, '/browsers', exists, list);
    expect(choice.executablePath).toBe('/browsers/chromium-1243/chrome-linux64/chrome');
    expect(choice.note).toContain('using /browsers/chromium-1243/chrome-linux64/chrome');
  });

  test('searches the folder that holds Playwright\'s own build when no folder is set (#287)', () => {
    const wanted = '/cache/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';
    const {exists, list} = fake(['/cache/chromium-1260/chrome-linux64/chrome', '/cache/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell']);
    expect(chooseChromium(wanted, undefined, exists, list).executablePath).toBe('/cache/chromium-1260/chrome-linux64/chrome');
  });

  test('leaves the launch to Playwright when no folder or no build stands in', () => {
    const {exists, list} = fake(['/browsers/ffmpeg-1011/ffmpeg']);
    expect(chooseChromium(WANTED, undefined, exists, list)).toEqual({note: null});
    expect(chooseChromium(WANTED, '/browsers', exists, list)).toEqual({note: null});
  });
});
