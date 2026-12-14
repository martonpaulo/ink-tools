/** Every option card has its own picture, drawn from its SVG and shipped in the plugin (#672). */
import {existsSync, readFileSync} from 'fs';
import {join} from 'path';
import {EDITOR_TABS} from '../../src/image-editing/editor';
import {STYLE_ORDER} from '../../src/image-editing/edits';

const ASSETS = join(__dirname, '..', '..', 'assets', 'options');

test('each tab option and style has a PNG and its SVG source, and options.ts requires each', () => {
  const ids = [...EDITOR_TABS.flatMap(tab => tab.edits), ...STYLE_ORDER];
  const source = readFileSync(join(__dirname, '..', '..', 'src', 'image-editing', 'options.ts'), 'utf8');
  for (const id of ids) {
    expect([id, existsSync(join(ASSETS, `${id}.png`)), existsSync(join(ASSETS, `${id}.svg`))]).toEqual([id, true, true]);
    expect(source).toContain(`require('../../assets/options/${id}.png')`);
  }
});
