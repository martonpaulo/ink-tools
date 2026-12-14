/**
 * What each provider needs to connect on the tablet, declared in data (#487, the declared-dependency
 * rule of #245): the fields a person types and how they become the stored secret, the steps that
 * send it from the phone through Import & Export (#714, owner D173 B), or why that provider cannot
 * connect on the tablet yet. Settings draws the form from this table alone.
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
   * Sent from the phone (#714): Import & Export's one-time page writes the sign-in drop file, which
   * Settings takes when it opens and each sync takes first. Nothing is typed on the tablet. `where`
   * says where the code is, `steps` what the phone does there, `after` how the connection arrives
   * (#779).
   */
  | {kind: 'phone'; where: CopyKey; steps: CopyKey[]; after: CopyKey; about: CopyKey}
  /** No tablet route yet: the Needs state says why, with no step. */
  | {kind: 'unavailable'; reason: CopyKey};

const filled = (values: Record<string, string>, key: string) => (values[key] ?? '').trim();

/** What the phone does for an OAuth sign-in through Import & Export's code (#770, #779). */
const PHONE_STEPS: CopyKey[] = ['connect.phone.step.wifi', 'connect.phone.step.scan', 'connect.phone.step.allow'];

export const SIGN_IN_FORMS: Partial<Record<SecretProvider, SignInForm>> = {
  todoist: {
    kind: 'phone',
    where: 'connect.todoist.where',
    steps: PHONE_STEPS,
    after: 'connect.phone.after',
    about: 'connect.todoist.reset',
  },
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
  google: {
    kind: 'phone',
    where: 'connect.google.where',
    steps: PHONE_STEPS,
    after: 'connect.phone.after',
    about: 'connect.google.reset',
  },
  // Telegram signs in through TDLib on the tablet (phone, code, password), once its client lands (#42, D182 A).
  telegram: {kind: 'unavailable', reason: 'connect.telegram.unavailable'},
};
