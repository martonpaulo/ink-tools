/** The settings' defaults have one owner and stay inside the choices the view offers (#253). */
import {REGISTRY} from '@ink-tools/sn-adapter/registry';
import {
  DEFAULT_SETTINGS,
  MIN_SIZE_CHOICES_MM,
  minSizePx,
  PX_PER_MM,
} from '../src/modules/shapes/settings';

test("every shape's default minimum size is one of the choices, about two handwriting lines", () => {
  for (const mm of Object.values(DEFAULT_SETTINGS.minSizeMm)) {
    expect(MIN_SIZE_CHOICES_MM).toContain(mm);
  }
  expect(Object.keys(DEFAULT_SETTINGS.minSizeMm).sort()).toEqual(Object.keys(DEFAULT_SETTINGS.shapes).sort());
  expect(minSizePx(DEFAULT_SETTINGS).circle).toBeCloseTo(16 * PX_PER_MM);
});

test("the millimetre size reads the screen's pixels per inch from the registry (#295)", () => {
  expect(PX_PER_MM * 25.4).toBeCloseTo(REGISTRY.systemScreen.pixelsPerInch);
});

test('every shape starts on', () => {
  expect(Object.values(DEFAULT_SETTINGS.shapes)).toEqual([
    true,
    true,
    true,
    true,
    true,
  ]);
});
