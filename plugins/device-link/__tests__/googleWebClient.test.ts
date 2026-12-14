/** The committed Google client is null, so no secret enters the repository (#788). */
import {readFileSync} from 'fs';
import {join} from 'path';
import {GOOGLE_WEB_CLIENT} from '../src/handover/googleWebClient';
import {canSignIn} from '../src/handover/handover';

test('the committed Google client is null, and this build does not offer Google', () => {
  expect(GOOGLE_WEB_CLIENT).toBeNull();
  expect(readFileSync(join(__dirname, '../src/handover/googleWebClient.ts'), 'utf8')).toMatch(
    /^export const GOOGLE_WEB_CLIENT: GoogleWebClient \| null = null;$/m,
  );
  expect(canSignIn('google')).toBe(false);
  expect(canSignIn('todoist')).toBe(true);
});

const {webClient, source} = require('../scripts/google-web-client.cjs');

test('the release step reads the client from either form and writes it in place of the committed null', () => {
  const client = {clientId: 'synthetic-web.apps.example', clientSecret: 'synthetic-web-secret'};
  expect(webClient(JSON.stringify(client))).toEqual(client);
  expect(webClient(JSON.stringify({web: {client_id: client.clientId, client_secret: client.clientSecret, project_id: 'p'}}))).toEqual(client);
  for (const bad of ['not json', '{}', '{"web":{"client_id":"x"}}']) {
    expect(() => webClient(bad)).toThrow(/GOOGLE_WEB_CLIENT/);
    try {
      webClient(bad);
    } catch (e) {
      expect((e as Error).message).not.toContain('synthetic');
    }
  }
  const committed = readFileSync(join(__dirname, '../src/handover/googleWebClient.ts'), 'utf8');
  const written = source(committed, client);
  expect(written).toContain(`= ${JSON.stringify(client)};`);
  expect(() => source(written, client)).toThrow('does not hold the committed null');
});
