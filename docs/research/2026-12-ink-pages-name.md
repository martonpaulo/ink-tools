# Is the name Ink Pages free for the browser extension?

Status: research for [#925](https://github.com/martonpaulo/ink-tools/issues/925), 2026-12-24. Read from `main` at
`903a944`. The name under check is the extension's `name` in `apps/ink-pages/extension/manifest.json`:
«Ink Pages», a browser extension that reads and searches `.note` files. The owner's answer is still open.

**This note is not legal advice.** It records what one automated session could open, and it is no
clearance search. A trademark lawyer, or a search the owner runs in each register, is the only
reliable answer.

## Contents

- [Method](#method)
- [What each register returned](#what-each-register-returned)
- [What a web search showed](#what-a-web-search-showed)
- [Recommendation](#recommendation)
- [What is still open](#what-is-still-open)

## Method

- When: 2026-12-24, from 01:54 to 02:05 UTC.
- From where: a cloud session whose network allows only a short list of hosts.
- Terms: «Ink Pages», «InkPages» and «PAGES» alone, in software: Nice classes 9 (downloadable software)
  and 42 (software as a service).
- How: a direct HTTPS request to each register's search page, then the same address through the
  session's page fetcher. A register that refused both is written as «not reached». Nothing below is
  guessed from memory.

## What each register returned

| Register | Address tried | Searched | Result |
| :--- | :--- | :--- | :--- |
| European Union: EUIPO eSearch and TMview | `euipo.europa.eu/eSearch/`, `www.tmdn.org/tmview/` | «Ink Pages», «PAGES» | **not reached**: the session's network refused both hosts (HTTP 403 at the proxy; the name did not resolve for the fetcher) |
| United States: USPTO Trademark Search and TSDR | `tmsearch.uspto.gov`, `tsdr.uspto.gov` | «Ink Pages», «PAGES» | **not reached**: refused the same way |
| Brazil: INPI pePI | `busca.inpi.gov.br/pePI/` | «Ink Pages», «PAGES» | **not reached**: refused the same way |
| WIPO Global Brand Database (all three, as a cross-check) | `branddb.wipo.int` | «Ink Pages», «PAGES» | **not reached**: refused the same way |
| Chrome Web Store | `chromewebstore.google.com/search/ink%20pages` | «Ink Pages» | **not reached**: refused the same way |

No register gave a result. No register row above says the name is free or taken.

## What a web search showed

The session's web search tool did answer. Its results are index snippets, not register records: they
can be old or wrong. The two pages tried behind them (the Firefox listing and the Justia copy) refused this network, and the others were not opened. They are leads
for the real search, not findings.

- «Ink Pages» in stores: the search showed a Firefox add-on named **InkPages** («inkpages-reader»,
  by a developer named JK), described as a reader that turns web articles into paginated pages for
  e-ink devices, version 1.0.9, updated 2026-02-02
  ([listing](https://addons.mozilla.org/en-US/firefox/addon/inkpages-reader/)). The same search showed
  no Chrome Web Store item named «Ink Pages»; nearby names were «Ink — A quiet place to write», «EZ Ink»,
  «E-ink Viewable» and «Eink Mode». The search is not the store's own search, so «no Chrome item» is
  not proven.
- «Ink Pages» as a mark: the search showed no trademark record.
- «PAGES» alone: the search showed a United States mark PAGES owned by Apple Inc., serial 78425029,
  registration 3044896, class 9, filed 2004-05-25, with a second renewal in 2025
  ([Justia copy](https://trademark.justia.com/784/25/pages-78425029.html)); a second PAGES record in
  class 42, serial 90333927, registration 6642557, registered 2022-02-15, owner not confirmed
  ([copy](https://markinton.com/trademark/pages-90333927)); and Apple's own trademark list, which
  names Pages as its application program ([Apple](https://www.apple.com/legal/intellectual-property/trademark/appletmlist.html)).
  Apple's word processor is a well-known software product, and its owner opposes other PAGES marks
  before the USPTO's appeal board (the search showed TTABVUE oppositions with Apple Inc. as the
  plaintiff, for example [91254342](https://ttabvue.uspto.gov/ttabvue/v?pno=91254342&pty=OPP)).

## Recommendation

**Change the name before the first public release**, or at least before [#974](https://github.com/martonpaulo/ink-tools/issues/974) publishes.

Reasons, strongest first:

1. **A same-purpose product already uses the name.** InkPages is a browser add-on for reading pages on
   e-ink devices. Ink Pages would be a browser extension for reading pages of an e-ink tablet's notes.
   In a store, people would confuse the two, and the other one was public first. This holds whether
   or not anyone registered the mark.
2. **«PAGES» in software is a strong, defended mark.** The index shows Apple's PAGES registered in
   class 9 since 2006 and opposed by Apple when others file it. «Ink Pages» adds a common word to it,
   for a product that also shows documents. That raises the risk of an objection, and the cost of a
   rename grows after release.
3. **Nothing was cleared.** Every register refused this network, so no evidence supports keeping the
   name.

The best reason against: none of this is a register record. InkPages may be a small hobby add-on with
no registered mark, and Apple's mark covers a word processor, not a note reader. A real register
search could show that «Ink Pages» is free in all three regions. Even then, reason 1 stays, because
it is about the store, not the register.

Cheapest next step: run the five searches in the table from a browser on the owner's computer (each
takes a few minutes), add the results to this note, and choose a new name with the same searches.

## What is still open

- Every register row: «not reached» from this session, still to be searched from a normal network.
- The owner's answer, keep or change, before the extension is published: asked by the owner's Mac run.
