/**
 * The editor's option pictures (#672, design 6.5 › The option pictures): one fixed reference
 * drawing per option, never the person's image, so a tab opens with nothing to compute. Each PNG in
 * `assets/options/` is drawn from the SVG beside it, 400 x 280, as opaque 8-bit grey:
 * `rsvg-convert -w 400 -h 280 <id>.svg -o <id>.png`, then ImageMagick's
 * `convert <id>.png -background white -flatten -colorspace Gray -depth 8 <id>.png`.
 */
import {Image} from 'react-native';
import type {EditId} from './edits';
import type {StyleId} from './native';

/** The options that show a card: every tab edit and every style. */
export type OptionId = Exclude<EditId, 'undo' | 'redo' | 'restore'> | StyleId;

const SOURCES: Record<OptionId, number> = {
  enhance: require('../../assets/options/enhance.png'),
  lighter: require('../../assets/options/lighter.png'),
  darker: require('../../assets/options/darker.png'),
  invert: require('../../assets/options/invert.png'),
  crop: require('../../assets/options/crop.png'),
  trim: require('../../assets/options/trim.png'),
  rotate: require('../../assets/options/rotate.png'),
  mirror: require('../../assets/options/mirror.png'),
  flip: require('../../assets/options/flip.png'),
  document: require('../../assets/options/document.png'),
  background: require('../../assets/options/background.png'),
  erase: require('../../assets/options/erase.png'),
  sticker: require('../../assets/options/sticker.png'),
  styles: require('../../assets/options/styles.png'),
  photo: require('../../assets/options/photo.png'),
  line_art: require('../../assets/options/line_art.png'),
  black_white: require('../../assets/options/black_white.png'),
  dither: require('../../assets/options/dither.png'),
  atkinson: require('../../assets/options/atkinson.png'),
  poster: require('../../assets/options/poster.png'),
};

/** The picture of `id` as a URI for ui-kit's `OptionCard`; empty when the host cannot resolve it. */
export function optionPicture(id: OptionId): string {
  return Image.resolveAssetSource(SOURCES[id])?.uri ?? '';
}
