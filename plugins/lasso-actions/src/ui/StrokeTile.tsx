/**
 * A sticker tile's picture drawn from the strokes its insert pastes (#847), so what the person
 * chooses is what lands on the page. The plugin has no vector drawing library, so each segment is a
 * thin View turned to its angle, fitted inside the tile with its shape kept, ink on paper.
 * shortcut: about 600 Views a tile at the 600-point budget; if a page of tiles draws slowly on the
 * Manta, draw the strokes into a PNG natively instead (#847's device Task).
 * The line weight is ui-kit's mark stroke, not the pasted pen's: a sticker's strokes are one
 * fineliner of thickness 400 (`STICKER_PEN`), whose width in page pixels is not measured yet, so the
 * preview shows the shape, not the weight (#847 audit).
 */
import React, {useState} from 'react';
import {type LayoutChangeEvent, StyleSheet, View} from 'react-native';
import {metrics} from '@ink-tools/ui-kit';
import type {Polyline} from '../profile';

type Segment = {left: number; top: number; length: number; angle: number};

/** Every segment of `strokes`, fitted and centred in a `width` x `height` box. */
export function segments(strokes: readonly Polyline[], width: number, height: number): Segment[] {
  const points = strokes.flat();
  if (points.length === 0 || width <= 0 || height <= 0) {
    return [];
  }
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  const [minX, minY] = [Math.min(...xs), Math.min(...ys)];
  const spanX = Math.max(Math.max(...xs) - minX, 1);
  const spanY = Math.max(Math.max(...ys) - minY, 1);
  // ui-kit's gap between sections stays free around the strokes.
  const margin = metrics.sectionGap;
  const scale = Math.max(Math.min((width - 2 * margin) / spanX, (height - 2 * margin) / spanY), 0);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;
  const at = (p: {x: number; y: number}) => ({x: offsetX + (p.x - minX) * scale, y: offsetY + (p.y - minY) * scale});
  const found: Segment[] = [];
  for (const line of strokes) {
    for (let i = 1; i < line.length; i += 1) {
      const a = at(line[i - 1]);
      const b = at(line[i]);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      found.push({
        left: (a.x + b.x - length) / 2,
        top: (a.y + b.y) / 2,
        length,
        angle: Math.atan2(b.y - a.y, b.x - a.x),
      });
    }
  }
  return found;
}

export function StrokeTile({strokes}: {strokes: readonly Polyline[]}): React.JSX.Element {
  const [size, setSize] = useState({width: 0, height: 0});
  const onLayout = (event: LayoutChangeEvent) => {
    const {width, height} = event.nativeEvent.layout;
    setSize({width, height});
  };
  return (
    <View testID="stroke-tile" style={styles.box} onLayout={onLayout} importantForAccessibility="no-hide-descendants">
      {segments(strokes, size.width, size.height).map((s, index) => (
        <View
          // Segments never reorder: the index is their identity.
          key={index}
          style={[
            styles.segment,
            {
              // Each segment reaches half a stroke past its ends, so the joints close.
              left: s.left - metrics.markStroke / 2,
              top: s.top - metrics.markStroke / 2,
              width: s.length + metrics.markStroke,
              transform: [{rotate: `${s.angle}rad`}],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {flex: 1, backgroundColor: metrics.paper, overflow: 'hidden'},
  segment: {
    position: 'absolute',
    height: metrics.markStroke,
    borderRadius: metrics.markStroke / 2,
    backgroundColor: metrics.ink,
  },
});
