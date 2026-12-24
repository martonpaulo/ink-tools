/**
 * The tablet's sign-in result page (#770) looks like the site and loads nothing: the listener answers
 * it under `default-src 'none'` from a local http address, so a stylesheet, logo or font fetched from
 * the site never arrives (on the phone, 2026-12-09: Times, blue links and an empty logo box). Its look
 * comes from `site/` through `scripts/site-assets.cjs`, never a hand copy.
 */
import SITE from '../src/handover/siteAssets.json';
import RESULT from '../src/handover/signInStates.json';
import {resultPage, SignInResult} from '../src/handover/signInResult';

const {siteAssets, usedStyle, FRAME} = require('../scripts/site-assets.cjs');

test('the inline look is the one site/ makes now; run node scripts/site-assets.cjs after a site change', () => {
  expect(siteAssets()).toEqual(SITE);
});

test.each(Object.keys(RESULT.states) as SignInResult[])('the %s page loads no asset and carries the site look', result => {
  const page = resultPage(result, 'Todoist');
  // An asset is anything a browser fetches on its own: only links, which wait for a tap, may leave.
  const fetched = [/<link\b/, /<img\b/, /<script\b/, /<iframe\b/, /\ssrc=/, /\bsrcset=/, /url\(/, /@import/];
  expect(fetched.filter(pattern => pattern.test(page))).toEqual([]);
  const tagsWithHref = page.match(/<[a-z]+\b[^>]*\shref=/g) ?? [];
  expect(tagsWithHref.filter(tag => !tag.startsWith('<a '))).toEqual([]);
  expect(page).toContain('<svg aria-hidden="true"');
  const style = page.slice(page.indexOf('<style>'), page.indexOf('</style>'));
  expect(['--', '.site-header{', '.brand{', '.site-footer{', '.skip-link{', 'body{'].filter(part => !style.includes(part))).toEqual([]);
});

test('the inline style was made for every class the page has, since the tablet filters no rule (#988)', () => {
  const classes = (html: string) => [...html.matchAll(/class="([^"]*)"/g)].flatMap(list => list[1].split(' '));
  const kept = new Set(classes(`${FRAME}${SITE.header}${SITE.footer}`));
  expect(classes(resultPage('signedIn', 'Todoist')).filter(name => !kept.has(name))).toEqual([]);
});

test('the inline style keeps the rules the page can match and drops the others', () => {
  const css = ':root{--x:1}a{color:red}.button{color:blue}a:not(.button)::after{content:""}@media (x){.page{margin:0}.hero{margin:1px}}@media (y){.hero{margin:2px}}';
  expect(usedStyle(css, '<main class="page"><a href="#">x</a></main>')).toBe(
    ':root{--x:1}a{color:red}a:not(.button)::after{content:""}@media (x){.page{margin:0}}',
  );
});
