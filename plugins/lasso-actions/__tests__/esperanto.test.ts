/** «Recognize as Esperanto» (#1043): one press over a fake lasso and pack, on synthetic text. */
import {LassoPlace} from '@ink-tools/ink-core';
import {fail, ok} from '@ink-tools/sn-adapter/official';
import {BUTTONS, isOn} from '../src/buttons';
import {copy} from '../src/copy';
import {ESPERANTO_BUTTON_ID, EsperantoDeps, esperantoLasso, noEsperantoPack} from '../src/esperanto';
import {defaultSettings} from '../src/settings';

const place: LassoPlace = {
  rect: {left: 372, top: 300, right: 572, bottom: 380},
  page: 0,
  pageSize: {width: 1920, height: 2560},
};

/** A pack's words, as `build_pack.py` writes them: upper case, with their accents. */
const WORDS = ['ĈU', 'ĜIS', 'KAJ', 'AŬ', 'ŜATAS'];

function press(query: string, words: EsperantoDeps['words'] = async () => WORDS) {
  const deps: EsperantoDeps = {
    read: async () => ok({query, place}),
    words,
    insert: jest.fn(async () => ok(true)),
    log: jest.fn(),
    fail: jest.fn(),
    needs: jest.fn(),
  };
  return deps;
}

test('the recognized text goes in below the ink with its Esperanto letters, as one flowing text', async () => {
  const deps = press('Cxu gis kaj\nsatas aux xyz');
  expect(await esperantoLasso(deps)).toEqual({ok: true, text: 'Ĉu ĝis kaj ŝatas aŭ xyz'});
  expect(deps.insert).toHaveBeenCalledWith(expect.objectContaining({text: 'Ĉu ĝis kaj ŝatas aŭ xyz'}));
  const [[box]] = (deps.insert as jest.Mock).mock.calls;
  expect(box.rect.top).toBeGreaterThanOrEqual(place.rect.bottom);
});

test('with no Esperanto pack the press shows the download step and writes nothing', async () => {
  const deps = press('cxu', async () => null);
  expect(await esperantoLasso(deps)).toEqual({ok: false, text: copy['esperanto.noPack.what']});
  expect(deps.needs).toHaveBeenCalledWith(noEsperantoPack());
  expect(noEsperantoPack().fix).toEqual({
    steps: [copy['definition.noPack.open'], 'Tap Download beside Esperanto.', copy['esperanto.noPack.again']],
  });
  expect(copy['esperanto.noPack.again']).toContain(copy['button.esperanto']);
  expect(deps.insert).not.toHaveBeenCalled();
});

test('a pack that fails its check is an error with its step, never a half correction', async () => {
  const deps = press('cxu', async () => {
    throw new Error('HASH_MISMATCH: changed');
  });
  expect((await esperantoLasso(deps)).ok).toBe(false);
  expect(deps.fail).toHaveBeenCalledWith({what: copy['esperanto.noPack.what'], reason: copy['esperanto.packFailed']});
  expect(deps.log).toHaveBeenCalledWith('esperanto: pack: HASH_MISMATCH: changed');
  expect(deps.insert).not.toHaveBeenCalled();
});

test('a failed lasso read inserts nothing', async () => {
  const deps = press('cxu');
  deps.read = async () => fail(1503, 'no permission');
  expect(await esperantoLasso(deps)).toEqual({ok: false, text: 'no permission'});
  expect(deps.insert).not.toHaveBeenCalled();
});

test('its button is off in a new install and shares its id with no other', () => {
  const button = BUTTONS.find(({id}) => id === ESPERANTO_BUTTON_ID);
  expect(button?.name).toBe('Recognize as Esperanto');
  expect(button && isOn(defaultSettings, button)).toBe(false);
  expect(new Set(BUTTONS.map(({id}) => id)).size).toBe(BUTTONS.length);
});
