/**
 * The editor view (#226), as design 6.5 of #672 lays it out: the black title bar with Cancel and
 * Done, the lassoed picture, the status line, the segmented tabs Adjust, Crop & Rotate, Cut Out and
 * Style beside the history pill (Revert, Undo, Redo), then the open tab's option cards, each a fixed
 * picture of its effect over a short label. Every option switched off in Settings has no card.
 * Erase and Crop turn the picture into a pen canvas and reuse the same controls: the bar's Cancel
 * drops every mark and its Apply applies them, the pill's Undo and Redo act on the strokes, Revert,
 * the other tabs and the other cards are off, and the tool's card is black. A pen move draws
 * nothing, so it costs no refresh (#278); when the pen lifts, Erase shows the picture with that
 * stroke erased and Crop shows the stroke's dots, one refresh per stroke. No slider and no live
 * preview.
 */
import React, {useRef, useState} from 'react';
import {
  GestureResponderEvent,
  Image,
  LayoutChangeEvent,
  StyleSheet,
  View,
} from 'react-native';
import {
  ErrorView,
  HistoryPill,
  LoadingView,
  metrics,
  Needs,
  OptionCard,
  OptionGrid,
  SegmentedTabs,
  shared,
  StatusLine,
  TitleBar,
} from '@ink-tools/ui-kit';
import type {PenPoint} from '@ink-tools/sn-adapter/official';
import {copy} from './copy';
import {EDITOR_TABS, EditorState, EditorTab} from './editor';
import {EditDefinition, EditId, enabledEdits, enabledStyles, RetouchSettings} from './edits';
import {sizeOf} from './edit';
import type {StyleId} from './native';
import {optionPicture} from './options';

/** A drawn point joins its stroke only this far, in view pixels, from the last: one per refresh. */
const MIN_STEP = 6;
/** The side of a drawn dot, in view pixels. */
const DOT = 6;
/**
 * The least height the picture keeps, as a share of the screen: the edit list takes the height it
 * needs first, so every button shows when it fits, and scrolls past this (#279).
 */
const PICTURE_FLOOR = '30%';

export type EditorProps = {
  state: EditorState;
  settings: RetouchSettings;
  onEdit: (edit: EditDefinition) => void;
  /** A style's card on the Style tab (#672). */
  onStyle: (style: StyleId) => void;
  onTab: (tab: EditorTab) => void;
  /** A stroke drawn on the picture, in page pixels, when the pen lifts. */
  onMark: (points: PenPoint[]) => void;
  /** The history pill (#672): on the picture, or on the strokes in a pen mode. */
  onRevert: () => void;
  onUndo: () => void;
  onRedo: () => void;
  /** The title bar's Cancel and Done (#672): of the editor, or of a pen mode. */
  onCancel: () => void;
  onDone: () => void;
  /** A failed opening's Retry: reads the lasso again (#528). */
  onRetry: () => void;
  onClose: () => void;
};

type Box = {width: number; height: number};

export function Editor({
  state,
  settings,
  onEdit,
  onStyle,
  onTab,
  onMark,
  onRevert,
  onUndo,
  onRedo,
  onCancel,
  onDone,
  onRetry,
  onClose,
}: EditorProps): React.JSX.Element {
  const [box, setBox] = useState<Box | null>(null);
  // The stroke being drawn lives outside React state: a move renders nothing (#278).
  const stroke = useRef<PenPoint[]>([]);
  if (state.phase === 'needs') {
    return (
      <Needs
        problem={{
          what: copy['needs.lasso'],
          reason: copy['needs.lassoReason'],
          fix: {steps: [...copy['needs.lassoSteps']]},
        }}
        onClose={onClose}
      />
    );
  }
  if (state.phase === 'failed') {
    // A failed opening ends the view: ui-kit's ErrorView, with the reason and Retry (#528).
    return (
      <ErrorView
        title={copy.title}
        problem={{what: copy['editor.failed'], reason: state.message}}
        onRetry={onRetry}
        onClose={onClose}
      />
    );
  }
  if (state.phase !== 'ready') {
    // The lasso is read before the picture can show: ui-kit's LoadingView (#528), with no × while
    // the read runs, since Close waits for it (#311).
    return (
      <LoadingView
        title={copy.title}
        text={copy['editor.opening']}
        onClose={state.phase === 'opening' ? undefined : onClose}
      />
    );
  }
  const picture = sizeOf(state.rect);
  const scale = box
    ? Math.min(box.width / picture.width, box.height / picture.height)
    : 0;
  const toPage = (point: PenPoint): PenPoint => ({
    x: state.rect.left + point.x / scale,
    y: state.rect.top + point.y / scale,
  });
  const toView = (point: PenPoint): PenPoint => ({
    x: (point.x - state.rect.left) * scale,
    y: (point.y - state.rect.top) * scale,
  });
  const at = (event: GestureResponderEvent): PenPoint => ({
    x: event.nativeEvent.locationX,
    y: event.nativeEvent.locationY,
  });
  const drawing = state.draw !== null && state.busy === null && scale > 0;
  const start = (event: GestureResponderEvent) => {
    stroke.current = [at(event)];
  };
  const move = (event: GestureResponderEvent) => {
    const point = at(event);
    const last = stroke.current[stroke.current.length - 1];
    if (!last || Math.hypot(point.x - last.x, point.y - last.y) >= MIN_STEP) {
      stroke.current.push(point);
    }
  };
  const end = () => {
    if (stroke.current.length > 0) {
      onMark(stroke.current.map(toPage));
    }
    stroke.current = [];
  };
  const erasing = state.draw === 'erase';
  // Erase shows its strokes erased in the picture, never as dots; Crop shows its marks' dots.
  const dots = erasing ? [] : state.marks.map(mark => mark.map(toView));
  const picturePath = state.strokes[state.strokes.length - 1] ?? state.preview;
  const busy = state.busy !== null;
  const pen = state.draw !== null;
  const on = new Set<EditId>(enabledEdits(settings).map(edit => edit.id));
  const edits = enabledEdits(settings);
  const tab = EDITOR_TABS.find(each => each.key === state.tab) ?? EDITOR_TABS[0];
  const cards = tab.edits.flatMap(id => edits.filter(edit => edit.id === id));
  const styleCards = state.tab === 'style' ? enabledStyles(settings) : [];
  const status = busy ? copy['editor.working'] : state.message ?? undefined;

  return (
    <View style={shared.screen}>
      <TitleBar
        title={copy.title}
        // While an edit runs both are off, and look it (#672's audit).
        cancel={{label: copy['editor.cancel'], onPress: onCancel, disabled: busy}}
        action={{label: copy[pen ? 'editor.apply' : 'editor.done'], onPress: onDone, disabled: busy}}
      />
      <View
        style={styles.stage}
        onLayout={(event: LayoutChangeEvent) =>
          setBox({
            width: event.nativeEvent.layout.width,
            height: event.nativeEvent.layout.height,
          })
        }>
        {scale > 0 ? (
          <View
            testID="editor-canvas"
            style={[
              shared.outline,
              {width: picture.width * scale, height: picture.height * scale},
            ]}
            onStartShouldSetResponder={() => drawing}
            onMoveShouldSetResponder={() => drawing}
            onResponderGrant={start}
            onResponderMove={move}
            onResponderRelease={end}
            onResponderTerminate={end}>
            <Image
              accessibilityLabel={copy['editor.picture']}
              source={{uri: `file://${picturePath}`}}
              resizeMode="stretch"
              // Android fades a new picture in over 300 ms: refreshes on e-ink (brief 8.4).
              fadeDuration={0}
              style={styles.picture}
            />
            {dots.flatMap((mark, k) =>
              mark.map((point, i) => (
                <View
                  key={`${k}-${i}`}
                  pointerEvents="none"
                  style={[
                    styles.dot,
                    {left: point.x - DOT / 2, top: point.y - DOT / 2},
                  ]}
                />
              )),
            )}
          </View>
        ) : null}
      </View>
      <StatusLine text={status} />
      <View style={shared.row}>
        <View style={styles.fill}>
          <SegmentedTabs
            items={EDITOR_TABS.map(each => ({key: each.key, label: copy[`tab.${each.key}`]}))}
            openKey={state.tab}
            onOpen={onTab}
            disabled={busy || pen}
          />
        </View>
        <HistoryPill
          onRevert={onRevert}
          onUndo={onUndo}
          onRedo={onRedo}
          canRevert={!pen && on.has('restore') && state.steps.revert}
          canUndo={pen ? state.marks.length > 0 : on.has('undo') && state.steps.undo}
          canRedo={pen ? state.undoneMarks.length > 0 : on.has('redo') && state.steps.redo}
          disabled={busy}
        />
      </View>
      <OptionGrid>
        {[
          ...styleCards.map(style => (
            <OptionCard
              key={style}
              label={cardLabel(style, copy[`style.${style}`])}
              spokenLabel={copy[`style.${style}`]}
              image={optionPicture(style)}
              disabled={busy || pen}
              onPress={() => onStyle(style)}
            />
          )),
          ...cards.map(edit => (
            <OptionCard
              key={edit.id}
              label={cardLabel(edit.id, edit.name)}
              spokenLabel={edit.name}
              image={optionPicture(edit.id as Exclude<EditId, 'undo' | 'redo' | 'restore'>)}
              active={state.draw === edit.id}
              disabled={busy || (pen && state.draw !== edit.id)}
              onPress={() => onEdit(edit)}
            />
          )),
        ]}
      </OptionGrid>
    </View>
  );
}

/** A card's short label from the copy review (#672), else the option's full name. */
function cardLabel(id: string, name: string): string {
  const short = (copy as Record<string, unknown>)[`card.${id}`];
  return typeof short === 'string' ? short : name;
}

const styles = StyleSheet.create({
  stage: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minHeight: PICTURE_FLOOR,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // White behind the picture, so a transparent edit never lies on black.
  picture: {...StyleSheet.absoluteFillObject, backgroundColor: metrics.paper},
  dot: {
    position: 'absolute',
    width: DOT,
    height: DOT,
    backgroundColor: metrics.ink,
  },
  // The tabs take the row the history pill leaves.
  fill: {flex: 1},
});
