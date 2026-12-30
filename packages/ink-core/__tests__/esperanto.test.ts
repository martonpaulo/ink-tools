import {esperantoCorrector, xSystemToEsperanto} from '../src/esperanto';

const correct = esperantoCorrector(['ĉu', 'ĝis', 'aŭ', 'ci', 'ĉi', 'kaj', 'ŝatas', 'cu']);
const fixOnly = esperantoCorrector(['ĉu', 'ĝis', 'aŭ', 'kaj']);

test('each x-system pair turns into its letter, in lower and upper case', () => {
  expect(xSystemToEsperanto('cx gx hx jx sx ux')).toBe('ĉ ĝ ĥ ĵ ŝ ŭ');
  expect(xSystemToEsperanto('Cx GX hX jx SX Ux')).toBe('Ĉ Ĝ ĥ ĵ Ŝ Ŭ');
  expect(xSystemToEsperanto('cxu gxis sxatas')).toBe('ĉu ĝis ŝatas');
});

test('an x after any other letter, and a plain word, stay', () => {
  expect(xSystemToEsperanto('exu taxi kaj')).toBe('exu taxi kaj');
});

test('«aux» becomes «aŭ», and a word the list holds as written stays', () => {
  expect(fixOnly('aux')).toBe('aŭ');
  expect(esperantoCorrector(['aux'])('aux')).toBe('aux');
});

test('the breve the tablet gives «ŭ» is read as «ŭ»', () => {
  expect(xSystemToEsperanto('jaúdon')).toBe('jaŭdon');
});

test('a word that lost its hat becomes the list word, keeping its case', () => {
  expect(fixOnly('gis cu')).toBe('ĝis ĉu');
  expect(fixOnly('Gis CU Cu')).toBe('Ĝis ĈU Ĉu');
});

test('a word the list does not hold comes back unchanged', () => {
  expect(fixOnly('domo gis')).toBe('domo ĝis');
  expect(fixOnly('domo')).toBe('domo');
});

test('a word the list holds is not changed', () => {
  expect(correct('cu ci')).toBe('cu ci');
});

test('a spelling two list words share is left alone', () => {
  expect(esperantoCorrector(['ŝus', 'ŝŭs'])('sus')).toBe('sus');
});
