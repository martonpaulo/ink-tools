/**
 * What a tool reports when it cannot go on (#245, #255): after a check, what it needs; after a
 * failure, what failed. Screens draw it with `Needs` or `ErrorView`; the value holds no view.
 */
import tokens from './tokens.json';

/**
 * The one fix: an action the tool runs itself, or the exact steps only the owner can do, with the
 * one command they name, shown in ui-kit's CodeBlock, with its Copy (#405).
 */
export type Fix = {label: string; run: () => void} | {steps: string[]; command?: string};

/** Steps as a screen numbers them, «1. Open Settings.», the one owner of that form (#714). */
export const numberedSteps = (steps: readonly string[]): string[] =>
  steps.map((step, index) => `${index + 1}. ${step}`);

export type Problem = {
  /** What is missing or what failed, in plain words. */
  what: string;
  /** Why the tool needs it, or why it failed, when known. */
  reason?: string;
  fix?: Fix;
};

/** The one name of the button that closes a full view (#255, card D69), shared with the Android apps through tokens.json (#526). */
export const CLOSE_TEXT = tokens.word.close.value;
/**
 * A reason line's first step when the view must close before the next try: it names the title
 * bar's ×, the one Close, never a «Close» button (#526).
 */
export function closeThen(next: string): string {
  return `${CLOSE_TEXT} with the × at the top left, then ${next}`;
}
/** The spoken name of a fix's command (#405). */
export const COMMAND_TEXT = 'Command';
/** The button that runs a failed action again. */
export const RETRY_TEXT = 'Retry';

/** The reason a thrown value gives, or none: an empty or missing message is no reason. */
export function reasonOf(error: unknown): string | undefined {
  const text = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return text.trim() || undefined;
}
