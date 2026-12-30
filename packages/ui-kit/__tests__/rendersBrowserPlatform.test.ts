/** The shared Playwright copy's browsers are used only when they hold a build for this platform (#287). */
const {holdsBuildFor} = require('../renders/browserPlatform');

const fake = (folders: Record<string, string[]>) => (dir: string) => folders[dir] ?? [];

describe('holdsBuildFor (#287)', () => {
  const macCopy = fake({
    '/copy/browsers': ['chromium-1255', 'chromium_headless_shell-1255', 'ffmpeg-1013'],
    '/copy/browsers/chromium-1255': ['chrome-mac-arm64', 'INSTALLATION_COMPLETE'],
    '/copy/browsers/chromium_headless_shell-1255': ['chrome-headless-shell-mac-arm64'],
    '/copy/browsers/ffmpeg-1013': ['ffmpeg-mac'],
  });

  test('a copy made on the Mac serves the Mac', () => {
    expect(holdsBuildFor('/copy/browsers', 'darwin', macCopy)).toBe(true);
  });

  test('a copy made on the Mac does not serve Linux', () => {
    expect(holdsBuildFor('/copy/browsers', 'linux', macCopy)).toBe(false);
  });

  test('a Linux build serves Linux', () => {
    const linuxCopy = fake({'/b': ['chromium_headless_shell-1260'], '/b/chromium_headless_shell-1260': ['chrome-headless-shell-linux64']});
    expect(holdsBuildFor('/b', 'linux', linuxCopy)).toBe(true);
  });

  test('a missing folder or another platform serves nothing', () => {
    expect(holdsBuildFor('/none', 'linux', fake({}))).toBe(false);
    expect(holdsBuildFor('/copy/browsers', 'win32', macCopy)).toBe(false);
  });
});
