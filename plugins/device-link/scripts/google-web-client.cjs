#!/usr/bin/env node
/**
 * Writes `src/handover/googleWebClient.ts` from the environment variable GOOGLE_WEB_CLIENT, in the
 * release workflow's own checkout only, after the gate and before the build (#788). The value is
 * one JSON line, `{"clientId", "clientSecret"}`, or the file Google Cloud downloads for a «Web
 * application» client, `{"web": {"client_id", "client_secret"}}`. Nothing of it is printed. With no
 * value the committed null stays, and the build does not offer Google.
 */
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '../src/handover/googleWebClient.ts');

/** The client's two values from either form; throws, naming no value, on any other shape. */
function webClient(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    // The parser's message quotes the text, so it is not passed on.
    throw new Error(`GOOGLE_WEB_CLIENT is not JSON (${error.name})`);
  }
  const outer = parsed && typeof parsed === 'object' ? parsed : {};
  const web = outer.web && typeof outer.web === 'object' ? outer.web : outer;
  const clientId = web.clientId || web.client_id;
  const clientSecret = web.clientSecret || web.client_secret;
  if (typeof clientId !== 'string' || !clientId || typeof clientSecret !== 'string' || !clientSecret) {
    throw new Error('GOOGLE_WEB_CLIENT has no client id and client secret');
  }
  return {clientId, clientSecret};
}

/** The file's text with the client in place of null. */
function source(committed, client) {
  const line = 'export const GOOGLE_WEB_CLIENT: GoogleWebClient | null = null;';
  if (!committed.includes(line)) {
    throw new Error('googleWebClient.ts does not hold the committed null');
  }
  return committed.replace(line, `export const GOOGLE_WEB_CLIENT: GoogleWebClient | null = ${JSON.stringify(client)};`);
}

module.exports = {webClient, source};

if (require.main === module) {
  const value = process.env.GOOGLE_WEB_CLIENT || '';
  if (!value.trim()) {
    console.log('google-web-client: no GOOGLE_WEB_CLIENT, so this build does not offer Google Calendar');
    process.exit(0);
  }
  fs.writeFileSync(OUT, source(fs.readFileSync(OUT, 'utf8'), webClient(value)));
  console.log('google-web-client: wrote the Google client for this build');
}
