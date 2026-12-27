/**
 * The site's look for the tablet's sign-in result page (#770), taken from the site itself: the rules
 * of its stylesheets the page can match, its logo, and the header and footer of the forwarding page. The tablet serves that page
 * from its own address under `default-src 'none'`, so nothing on it may load from elsewhere: the
 * stylesheet goes inline, the logo inline as SVG, and each site path becomes the site's full address
 * (a link, never an asset).
 *
 *   node scripts/site-assets.cjs           writes src/handover/siteAssets.json from site/
 *   node scripts/site-assets.cjs --check   fails when the JSON differs (the site gate, #770)
 *
 * `__tests__/siteAssets.test.ts` checks the same from Account Sync's side, so a site change reaches
 * the tablet's page with no hand copy.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '../../..');
const OUT = path.join(__dirname, '../src/handover/siteAssets.json');
const SITE = 'https://inktools.martonpaulo.com';
/** The classes of the result page beside its header and footer (`signInResult.ts`). */
const FRAME = '<a class="skip-link"></a><section class="page-hero"></section><div class="page-body"></div>';

const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

/** The one element `tag` of class `name` in `html`, whole; throws when the page has none. */
function element(html, tag, name) {
  const start = html.indexOf(`<${tag} class="${name}">`);
  const closing = `</${tag}>`;
  const end = html.indexOf(closing, start);
  if (start < 0 || end < 0) {
    throw new Error(`site-assets: no <${tag} class="${name}"> in the forwarding page`);
  }
  return html.slice(start, end + closing.length);
}

const squeeze = text => text.replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim();

/** Each class name a selector needs; a class under `:not()` is one the element must lack. */
const classesOf = selector => (selector.replace(/:not\([^)]*\)/g, '').match(/\.[A-Za-z][\w-]*/g) ?? []).map(name => name.slice(1));

/** `selectors` split at its top commas: one inside `:is()` or `:where()` splits nothing. */
const splitList = selectors => selectors.split(/,(?![^(]*\))/);

/**
 * The rules of `css` the page can match: each rule with a selector whose classes all appear in
 * `html`, `:root` and element rules, and each at-rule block that keeps one. It runs here and not on
 * the tablet, so the plugin carries no rule of the site library its page cannot use (#988). shortcut:
 * classes only, so an element rule the page cannot match stays, and a class inside `:is()` or
 * `:where()` counts as needed; upgrade to matching elements when the page grows.
 */
function usedStyle(css, html) {
  const used = new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap(list => list[1].split(' ')));
  let kept = '';
  let at = 0;
  while (at < css.length) {
    const open = css.indexOf('{', at);
    if (open < 0) {
      break;
    }
    const prelude = css.slice(at, open).trim();
    let depth = 1;
    let close = open + 1;
    for (; close < css.length && depth > 0; close++) {
      depth += css[close] === '{' ? 1 : css[close] === '}' ? -1 : 0;
    }
    const body = css.slice(open + 1, close - 1);
    if (prelude.startsWith('@')) {
      const inner = usedStyle(body, html);
      kept += inner ? `${prelude}{${inner}}` : '';
    } else if (splitList(prelude).some(selector => classesOf(selector).every(name => used.has(name)))) {
      kept += `${prelude}{${body}}`;
    }
    at = close;
  }
  return kept;
}

/** Every stylesheet of `page`, in its order, on one line, with no comment, font file or picture. */
function styles(page) {
  return [...page.matchAll(/<link rel="stylesheet" href="\/([^"]+)">/g)]
    .map(sheet => read(`site/${sheet[1]}`))
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@font-face\s*\{[^}]*\}/g, '')
    .replace(/[\w-]+\s*:\s*url\("[^"]*"\)\s*;/g, '')
    .replace(/\s+/g, ' ')
    .replace(/ ?([{};,>]) ?/g, '$1')
    .replace(/: /g, ':')
    .trim();
}

function siteAssets() {
  const logo = squeeze(read('site/favicon.svg').replace(/<!--[\s\S]*?-->/g, ''))
    .replace('<svg ', '<svg aria-hidden="true" focusable="false" ')
    .replace(/ width="\d+" height="\d+"/, ' width="28" height="28"');
  const page = read('site/callback/todoist/index.html');
  // A root-relative link goes to the site; the logo's <img> becomes the drawing itself.
  const local = html =>
    squeeze(html)
      .replace(/href="\//g, `href="${SITE}/`)
      .replace(/<img src="\/favicon\.svg"[^>]*>/, logo);
  const header = local(element(page, 'header', 'site-header'));
  const footer = local(element(page, 'footer', 'site-footer'));
  return {css: usedStyle(styles(page), `${FRAME}${header}${footer}`), header, footer};
}

module.exports = {siteAssets, usedStyle, FRAME, OUT};

if (require.main === module) {
  const made = `${JSON.stringify(siteAssets(), null, 2)}\n`;
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(OUT, 'utf8') !== made) {
      console.error('site-assets: src/handover/siteAssets.json differs from site/; run node plugins/account-sync/scripts/site-assets.cjs');
      process.exit(1);
    }
  } else {
    fs.writeFileSync(OUT, made);
  }
}
