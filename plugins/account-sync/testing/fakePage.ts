/**
 * The tablet's sign-in page for a test (#791): it opens at `url`, a documentation address (RFC 5737)
 * and a 128-bit path as `Handover.url` writes them; `send` plays the token a phone sends.
 */
import {ok} from '@ink-tools/sn-adapter/official';
import type {TabletPorts} from '../src/handover/handover';

export function fakePage(url: string) {
  const listeners: {token?: (token: string) => void} = {};
  const ports = {
    start: jest.fn(async () => ok({url, verifier: 'v', challenge: 'c'})),
    answer: jest.fn(async () => ok(true)),
    stop: jest.fn(async () => ok(true)),
    onToken: jest.fn((listener: (token: string) => void) => {
      listeners.token = listener;
      return () => delete listeners.token;
    }),
    onCallback: jest.fn(() => () => {}),
    onEnded: jest.fn(() => () => {}),
    fetch: jest.fn(),
    now: () => 0,
    log: jest.fn(),
  };
  return {ports: ports as TabletPorts & typeof ports, send: async (token: string) => listeners.token?.(token)};
}

