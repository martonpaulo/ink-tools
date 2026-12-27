/**
 * Google Calendar's «Web application» client for the phone sign-in (#788). The committed file holds
 * null: the client's secret never enters the repository. `prerelease-account-sync.yml` writes this
 * file from the repository secret `GOOGLE_WEB_CLIENT` before the release build, so only a release
 * build offers Google; `__tests__/googleWebClient.test.ts` keeps the committed value null.
 */
import type {GoogleWebClient} from '@ink-tools/sync-core/googleSignIn';

export const GOOGLE_WEB_CLIENT: GoogleWebClient | null = null;
