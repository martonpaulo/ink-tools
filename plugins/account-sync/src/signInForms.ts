/**
 * What each provider needs to connect on the tablet, declared in data (#487, the declared-dependency
 * rule of #245): the fields a person types and how they become the stored secret, the code a phone
 * scans to send it (#714, owner D173 B, #791), or why that provider cannot connect on the tablet yet.
 * Settings draws the form from this table alone.
 */
import {composeICloudSignIn, type SecretProvider} from '@ink-tools/sync-core/secrets';
import type {CopyKey} from './copy';

export type SignInField = {
  key: string;
  label: CopyKey;
  /** A password or token: typed hidden. */
  secure: boolean;
  email?: boolean;
};

export type Composed = {ok: true; secret: string} | {ok: false; problem: CopyKey};

export type SignInForm =
  | {
      kind: 'typed';
      fields: SignInField[];
      /** Where the person finds the value, under the fields. */
      about: CopyKey;
      compose(values: Record<string, string>): Composed;
    }
  /**
   * Sent from the phone (#714, #791): the Connect page shows the code of a one-time page on the
   * Wi-Fi, and the sign-in it takes is saved at once. Nothing is typed on the tablet. `about` says
   * what Log Out ends.
   */
  | {kind: 'phone'; about: CopyKey}
  /** No tablet route yet: the Needs state says why, with no step. */
  | {kind: 'unavailable'; reason: CopyKey};

const filled = (values: Record<string, string>, key: string) => (values[key] ?? '').trim();

export const SIGN_IN_FORMS: Partial<Record<SecretProvider, SignInForm>> = {
  todoist: {kind: 'phone', about: 'connect.todoist.reset'},
  icloud: {
    kind: 'typed',
    fields: [
      {key: 'appleId', label: 'connect.icloud.appleId', secure: false, email: true},
      {key: 'password', label: 'connect.icloud.appSpecific', secure: true},
    ],
    about: 'connect.icloud.about',
    compose: values => {
      const appleId = filled(values, 'appleId');
      const password = filled(values, 'password');
      if (!appleId || !password) {
        return {ok: false, problem: 'connect.empty'};
      }
      if (appleId.includes(':')) {
        return {ok: false, problem: 'connect.icloud.colon'};
      }
      return {ok: true, secret: composeICloudSignIn(appleId, password)};
    },
  },
  // Google signs in through the published app's own sign-in, approved on the phone (#372, #788).
  google: {kind: 'phone', about: 'connect.google.reset'},
  // Telegram signs in through TDLib on the tablet (phone, code, password), once its client lands (#42, D182 A).
  telegram: {kind: 'unavailable', reason: 'connect.telegram.unavailable'},
};
