/**
 * The entry `@ink-tools/ui-kit/QrCode` (#714): the QR code view, kept out of the package's main
 * entry so only a plugin that shows a code bundles the encoder. Metro reads this file; Jest and tsc
 * map the name to `src/QrCode.tsx`, as the `/problem` entry does.
 */
export * from './src/QrCode';
