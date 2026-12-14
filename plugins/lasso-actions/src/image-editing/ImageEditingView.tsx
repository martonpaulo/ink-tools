/**
 * Image Editing's own screens, for the view of the plugin that hosts it (#717): the editor, which
 * the «Image Editing…» button opens (#226), and the Styles grid it opens (#133). Null while neither
 * is open, so the host shows its Settings. Back does what the open screen's «Close» does: it closes
 * the styles grid back to the editor or the editor, and does nothing while an edit runs (#204). In a
 * pen mode it leaves the mode: Erase keeps its strokes as «Apply» does, Crop drops its marks as
 * «Cancel» does (#278). PluginHost never sends React Native's Back event to a plugin view (#204), so
 * the host arms sn-adapter's native Back key module on its root (#226, #300); every screen keeps its
 * title bar's × too (#526).
 */
import React, {useEffect, useState} from 'react';
import {useBackKey} from '@ink-tools/ui-kit';
import {currentSettings, editOf} from './edits';
import {
  closeStyles,
  GridState,
  gridState,
  onGridState,
  pickStyle,
  retryStyles,
  toggleOption,
} from './styles';
import {StylesGrid} from './StylesGrid';
import {
  addMark,
  applyDrawing,
  cancelDrawing,
  cancelEditor,
  closeEditor,
  EditorState,
  editorState,
  finishErase,
  onEditorState,
  openEditor,
  openTab,
  redoMark,
  runEditorEdit,
  runEditorStyle,
  stylesDone,
  undoMark,
} from './editor';
import {Editor} from './EditorView';
import {working} from './working';

/** True while the editor or the Styles grid is open, so the host shows `ImageEditingView`. */
export function useImageEditingOpen(): boolean {
  const [grid, setGrid] = useState<GridState>(gridState());
  const [editor, setEditor] = useState<EditorState>(editorState());
  useEffect(() => onGridState(setGrid), []);
  useEffect(() => onEditorState(setEditor), []);
  return grid.phase !== 'idle' || editor.phase !== 'idle';
}

export function ImageEditingView({
  close,
}: {
  /** Closes the plugin view. */
  close: () => void;
}): React.JSX.Element | null {
  const [grid, setGrid] = useState<GridState>(gridState());
  const [editor, setEditor] = useState<EditorState>(editorState());
  useEffect(() => onGridState(setGrid), []);
  useEffect(() => onEditorState(setEditor), []);
  /** The grid's close: back to the editor when it opened the grid, else the view closes. */
  const closeGrid = () => {
    if (editorState().phase === 'idle') {
      close();
    }
  };
  const onBack = () => {
    if (working.isWorking()) {
      // The edit ends by itself, with its toast.
    } else if (grid.phase !== 'idle') {
      // «Making» is refused there too, as the grid's «Close» is disabled.
      closeStyles(closeGrid);
    } else if (editor.phase === 'ready' && editor.draw === 'erase') {
      // Strokes shown erased are kept, as «Apply» and «Close» keep them (#278).
      finishErase(close);
    } else if (editor.phase === 'ready' && editor.draw !== null) {
      cancelDrawing();
    } else if (editor.phase !== 'idle') {
      closeEditor(close);
    }
  };
  if (grid.phase !== 'idle') {
    return (
      <>
        <BackKey onBack={onBack} />
        <StylesGrid
          state={grid}
          onPick={style =>
            pickStyle(style, closeGrid).then(done => stylesDone(done))
          }
          onToggle={option => toggleOption(option)}
          onRetry={() => retryStyles()}
          onClose={() => closeStyles(closeGrid)}
        />
      </>
    );
  }
  if (editor.phase !== 'idle') {
    const drawing = editor.phase === 'ready' && editor.draw !== null;
    return (
      <>
        <BackKey onBack={onBack} />
        <Editor
          state={editor}
          // Read at each render: Settings may have changed a switch since the view opened.
          settings={currentSettings()}
          onEdit={edit => runEditorEdit(edit, close)}
          onStyle={style => runEditorStyle(style, close)}
          onTab={openTab}
          onMark={points => addMark(points)}
          onRevert={() => runEditorEdit(editOf('restore'), close)}
          onUndo={() =>
            drawing ? undoMark() : runEditorEdit(editOf('undo'), close)
          }
          onRedo={() =>
            drawing ? redoMark() : runEditorEdit(editOf('redo'), close)
          }
          onCancel={() => (drawing ? cancelDrawing() : cancelEditor(close))}
          onDone={() =>
            editor.phase === 'ready' && editor.draw === 'erase'
              ? finishErase(close)
              : editor.phase === 'ready' && editor.draw === 'crop'
              ? applyDrawing(editOf('crop'), close)
              : closeEditor(close)
          }
          onRetry={() => openEditor()}
          onClose={() => closeEditor(close)}
        />
      </>
    );
  }
  return null;
}

/**
 * The Back key of the editor, the grid and the working strip. Settings leaves it out: a parent's
 * handler is added after its child's and so answers first, which would close the view from a
 * Settings page that Back should leave for the list (#719).
 */
export function BackKey({onBack}: {onBack: () => void}): null {
  useBackKey(onBack);
  return null;
}
