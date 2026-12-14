/**
 * The site's forwarding page (#770), `site/callback/forward.js`, run over a fake page: it sends the
 * service's answer only to the tablet listener Device Link's `state` names, on a private IPv4 address,
 * at `/callback/<service>` (Workbench's url-standard.md, workbench#2547), with the code or error and the state and nothing else,
 * and sends nothing for any other answer.
 */
import {readFileSync} from 'fs';
import {join} from 'path';
import {runInNewContext} from 'vm';
import {callbackState} from '../src/handover/handover';
import {resultLine} from '../src/handover/signInResult';

const SOURCE = readFileSync(join(__dirname, '../../../site/callback/forward.js'), 'utf8');
const PATH = '0f1e2d3c4b5a69788796a5b4c3d2e1f0';
const STATE = callbackState(`http://192.168.1.5:40000/${PATH}`)!;

/** Runs the script on a page opened with `search`; answers where it went and what it showed. */
function open(search: string, navigation = 'navigate', pathname = '/callback/todoist/', readyState = 'complete') {
  const status = {textContent: 'no script', getAttribute: (name: string) => name};
  const link = {href: null as string | null, setAttribute: (_: string, value: string) => (link.href = value)};
  const row = {hidden: true};
  const elements: Record<string, unknown> = {status, open: link, 'open-row': row};
  const went: string[] = [];
  const window = {
    location: {search, pathname, assign: (url: string) => went.push(url)},
    performance: {getEntriesByType: () => [{type: navigation}]},
    addEventListener: (name: string, listener: () => void) => (loaded[name] = listener),
  };
  const loaded: Record<string, () => void> = {};
  const document = {readyState, getElementById: (id: string) => elements[id]};
  // A fresh context, as a browser page: only the globals the script may use.
  runInNewContext(SOURCE, {window, document, URL, URLSearchParams});
  return {went, status: status.textContent, shown: !row.hidden, href: link.href, load: () => loaded.load?.()};
}

const query = (fields: Record<string, string>) => `?${new URLSearchParams(fields).toString()}`;

test('an approved answer goes to the tablet page the state names, with the code and the state only', () => {
  const page = open(query({code: 'synthetic-code-1', state: STATE, extra: 'https://elsewhere.example/'}));
  expect(page.went).toEqual([`http://192.168.1.5:40000/callback/todoist?code=synthetic-code-1&state=${encodeURIComponent(STATE)}`]);
  expect(page.href).toBe(page.went[0]);
  expect(page.shown).toBe(true);
  expect(page.status).toBe('data-opening');
});

test('a cancel goes to the tablet too, so it can say so', () => {
  const page = open(query({error: 'access_denied', state: STATE}));
  expect(page.went).toEqual([`http://192.168.1.5:40000/callback/todoist?error=access_denied&state=${encodeURIComponent(STATE)}`]);
});

test.each([
  ['a public address', query({code: 'c', state: `8.8.8.8.40000.${PATH}`})],
  ['an address past 255', query({code: 'c', state: `192.168.1.300.40000.${PATH}`})],
  ['port 0', query({code: 'c', state: `10.0.0.2.0.${PATH}`})],
  ['a port past 65535', query({code: 'c', state: `10.0.0.2.70000.${PATH}`})],
  ['a port with a leading zero', query({code: 'c', state: `10.0.0.2.08080.${PATH}`})],
  ['an octet with a leading zero, which a browser reads as octal', query({code: 'c', state: `10.0.0.010.40000.${PATH}`})],
  ['a short path', query({code: 'c', state: '10.0.0.2.40000.abc'})],
  ['no state', query({code: 'c'})],
  ['no code and no error', query({state: STATE})],
  ['a host name', query({code: 'c', state: `tablet.example.40000.${PATH}`})],
])('%s goes nowhere and says no answer came', (_, search) => {
  const page = open(search);
  expect(page.went).toEqual([]);
  expect(page.shown).toBe(false);
  expect(page.status).toBe('data-unknown');
});

test('every private range of RFC 1918 is a tablet address', () => {
  for (const address of ['10.1.2.3', '172.16.0.9', '172.31.255.1', '192.168.0.2']) {
    expect(open(query({code: 'c', state: `${address}.40000.${PATH}`})).went).toHaveLength(1);
  }
  expect(open(query({code: 'c', state: `172.32.0.1.40000.${PATH}`})).went).toEqual([]);
});

test('a page reached by Back forwards nothing again and offers the link', () => {
  const page = open(query({code: 'synthetic-code-1', state: STATE}), 'back_forward');
  expect(page.went).toEqual([]);
  expect(page.shown).toBe(true);
  expect(page.href).toBe(`http://192.168.1.5:40000/callback/todoist?code=synthetic-code-1&state=${encodeURIComponent(STATE)}`);
  expect(page.status).toBe('data-back');
});

test('a page at another path forwards nothing', () => {
  for (const pathname of ['/connect/todoist/', '/callback/', '/callback/todoist/extra']) {
    expect(open(query({code: 'c', state: STATE}), 'navigate', pathname).went).toEqual([]);
  }
});

test("the page's own words come from the sign-in result states, the one place they live", () => {
  const page = readFileSync(join(__dirname, '../../../site/callback/todoist/index.html'), 'utf8');
  const parts = [
    `data-unknown="${resultLine('linkOld', 'Todoist')}"`,
    '<title>Connect Todoist | Ink Tools</title>',
    '<meta name="robots" content="noindex">',
    'href="/privacy/',
  ];
  expect(parts.filter(part => !page.includes(part))).toEqual([]);
});

test('a page still loading goes only once it has loaded, so the logo is not cut off', () => {
  const page = open(query({code: 'synthetic-code-1', state: STATE}), 'navigate', '/callback/todoist/', 'interactive');
  expect(page.went).toEqual([]);
  page.load();
  expect(page.went).toHaveLength(1);
});

test("Google Calendar's answer goes to the tablet at its own service path (#788)", () => {
  const page = open(query({code: 'synthetic-code-2', state: STATE}), 'navigate', '/callback/google/');
  expect(page.went).toEqual([`http://192.168.1.5:40000/callback/google?code=synthetic-code-2&state=${encodeURIComponent(STATE)}`]);
});

test("Google Calendar's page names its service and keeps the shared words (#788)", () => {
  const page = readFileSync(join(__dirname, '../../../site/callback/google/index.html'), 'utf8');
  const parts = [
    `data-unknown="${resultLine('linkOld', 'Google Calendar')}"`,
    '<title>Connect Google Calendar | Ink Tools</title>',
    '<meta name="robots" content="noindex">',
    'href="/privacy/',
    '<script src="/callback/forward.js"',
  ];
  expect(parts.filter(part => !page.includes(part))).toEqual([]);
  expect(page).not.toContain('Todoist');
});
