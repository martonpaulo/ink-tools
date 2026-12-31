/** Handwrite, recognise, lasso and insert on the page, shared by the plugins (#109). */
export const PACKAGE_NAME = 'ink-core';
export * from './apertium';
export * from './dictionary';
export * from './encyclopedia';
export {esperantoCorrector, xSystemToEsperanto} from './esperanto';
export * from './lasso';
export * from './lookupCheck';
export {MOON_LETTERS, recognizeMoonLetter, type MoonReading} from './moon';
export * from './outcome';
export * from './packDictionary';
export * from './pageArea';
export * from './pageText';
// The typed-text width alone, for a box another plugin writes (Lasso Actions' typed heading, #820),
// without the rest of the conversion engine's entry (#305).
export {typedWidth} from './conversion/typed';
export * from './pairs';
export * from './pinyin';
export * from './place';
export * from './table';
export * from './translation';
export * from './wiktionary';
