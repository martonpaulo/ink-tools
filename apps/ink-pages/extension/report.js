// «Report a Bug» in Settings (#659): the address of this repository's bug form, with the form's own field ids
// (`.github/ISSUE_TEMPLATE/bug_report.yml`) filled with the version, the browser and the system, and nothing
// else: no note name, no text and no path. The person reads the form and sends it himself.

const FORM = 'https://github.com/martonpaulo/ink-tools/issues/new'
const TOOL = 'Ink Pages (browser extension)'

/** The browser and the system as one line each, from the page's `navigator`; never a note or a path. */
export function systemFacts(navigator) {
  const brands = (navigator.userAgentData?.brands ?? []).map(({ brand }) => brand).filter((brand) => !/^(Chromium|Not.*Brand)/i.test(brand))
  const browser = navigator.brave ? 'Brave' : (brands[0] ?? 'a Chromium browser')
  const system = navigator.userAgentData?.platform || navigator.platform || 'an unknown system'
  return { browser, system }
}

/** The prefilled form's address; each value is URL-encoded into the field of its id. */
export function reportBugUrl({ version, browser, system }) {
  const query = [
    ['template', 'bug_report.yml'],
    ['title', 'Ink Pages: '],
    ['tool', TOOL],
    ['version', version],
    ['system', `${browser} on ${system}`],
  ].map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&')
  return `${FORM}?${query}`
}
