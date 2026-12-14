/**
 * The host's picture copies Retouch's lasso reads make (#641): each `getLassoElements` that holds a
 * picture leaves a copy at the root of `.data/plugin/`, and a press reads two or more times. The
 * copy is not the file `picture.picturePath` names (shift 33: that delete answered true and every
 * copy stayed), so every read goes through {@link noting}, which keeps the start time of the first
 * read that held a picture; {@link dropHostCopies} then removes, through sn-adapter's
 * `removeHostCopiesSince`, the copies written since then, only while FILE:DELETE is on Allow.
 * The editor drops them after its last read of a tap, the one that shows the edited picture again,
 * and when it closes (editor.ts); a lasso-row press drops them when it ends (press.ts).
 */
import {
  holdsPicture,
  removeHostCopiesSince,
  Result,
  type HostCopyRemoval,
} from '@ink-tools/sn-adapter/official';

/** The start of the first read since the last drop that held a picture; null when none did. */
let since: number | null = null;

/** `read`, keeping the start of the first answer that holds a picture for {@link dropHostCopies}. */
export function noting(
  read: () => Promise<Result<object[]>>,
  now: () => number = Date.now,
): () => Promise<Result<object[]>> {
  return async () => {
    const started = now();
    const answer = await read();
    if (answer.ok && holdsPicture(answer.value) && since === null) {
      since = started;
    }
    return answer;
  };
}

/** Removes the copies written since the first kept read, and logs one line a device round can check. */
export async function dropHostCopies(
  log: (line: string) => void,
  remove: (since: number) => Promise<HostCopyRemoval> = removeHostCopiesSince,
): Promise<void> {
  const from = since;
  since = null;
  if (from === null) {
    return;
  }
  const done = await remove(from);
  log(`host copies: removed ${done.removed} of ${done.of}${done.kept ? `; kept: ${done.kept}` : ''}`);
}
