/**
 * The result of a sign-in (#770): one of six states, its HTTP status, its line on the tablet and its
 * page for the phone, all from `signInStates.json`, the one place their words and addresses live. The
 * states, statuses and page shape are Workbench's URL standard
 * (https://github.com/martonpaulo/workbench/blob/main/skills/bench-project-standards/references/url-standard.md,
 * workbench#2547); its kit replaces this file and the JSON when it lands.
 */
import SITE from './siteAssets.json';
import RESULT from './signInStates.json';

export type SignInResult = keyof typeof RESULT.states;

const fill = (text: string, service: string) => text.replace(/\{service\}/g, service);

/** The state's words for `service`: title, what happened, «Nothing was saved» when true, and Next. */
export function resultWords(result: SignInResult, service: string): string[] {
  const state = RESULT.states[result];
  return [fill(state.title, service), fill(state.what, service), ...(state.nothingSaved ? [RESULT.nothingSaved] : []), fill(state.next, service)];
}

/** The state as one line for the tablet's view: its words, the title ending with a full stop. */
export function resultLine(result: SignInResult, service: string): string {
  const [title, ...rest] = resultWords(result, service);
  return [`${title}.`, ...rest].join(' ');
}

/** The state's HTTP status; null for a state only the tablet shows. */
export const resultStatus = (result: SignInResult): number | null => RESULT.states[result].status;

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The state's page, a whole HTML document the tablet's listener answers the phone with: the site's
 * header, footer, stylesheet and logo (`siteAssets.json`, made from `site/` by
 * `scripts/site-assets.cjs`), all inline, as the listener's policy loads nothing; «<Title> | Ink
 * Tools», noindex, the words, and a link to the privacy page.
 */
export function resultPage(result: SignInResult, service: string): string {
  const [title, ...lines] = resultWords(result, service).map(escape);
  const body = [
    `<a class="skip-link" href="#main">${escape(RESULT.skipLink)}</a>`,
    SITE.header,
    '<main id="main">',
    `<section class="page-hero" aria-labelledby="page-title"><h1 id="page-title">${title}</h1></section>`,
    '<div class="page-body">',
    ...lines.map(line => `<p>${line}</p>`),
    `<p><a href="${RESULT.site}${RESULT.privacyPath}">${escape(RESULT.privacyLink)}</a></p>`,
    '</div></main>',
    SITE.footer,
  ].join('\n');
  return [
    '<!doctype html>',
    `<html lang="${RESULT.language}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex">',
    '<meta name="referrer" content="no-referrer">',
    `<title>${title} | ${escape(RESULT.brand)}</title>`,
    `<style>${SITE.css}</style>`,
    '</head>',
    '<body>',
    body,
    '</body>',
    '</html>',
  ].join('\n');
}
