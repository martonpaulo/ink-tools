import React, {useEffect, useState} from 'react';
import {
  useArmOnRoot,
  useBackKey,
  useWorking,
  WorkingStrip,
} from '@ink-tools/ui-kit';
import {
  armBackKey as armModule,
  closePluginView,
} from '@ink-tools/sn-adapter/official';
import {EditsForm} from './src/EditsForm';
import {currentSettings, rememberSettings} from './src/edits';
import {
  closeStyles,
  GridState,
  gridState,
  onGridState,
  pickStyle,
  retryStyles,
  toggleOption,
} from './src/styles';
import {StylesGrid} from './src/StylesGrid';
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
} from './src/editor';
import {editOf} from './src/edits';
import {Editor} from './src/EditorView';
import {BACK_MODULE} from './src/native';
import {askFilePermissions} from './src/permissions';
import {working} from './src/working';

/**
 * Retouch's views: the editor, which the «Image Editing» lasso button opens (#226), the Styles
 * grid it opens (#133), and Settings, one switch per edit the editor shows (#136), every size and
 * colour from the shared ui-kit (#93). Back does what the open screen's «Close» does: it closes
 * the styles grid back to the editor or the editor, and does nothing while an edit runs (#204);
 * Settings is ui-kit's `SplitSettings`, which owns its Back (#719). In a pen mode it leaves the
 * mode: Erase keeps its strokes as «Apply» does, Crop drops its marks as «Cancel» does (#278). PluginHost never sends React Native's Back event to a plugin view
 * (#204), so sn-adapter's native Back key module turns the key into it (`BackKeyModule.java`,
 * #226, #300); every screen keeps its title bar's × too (#526).
 */
export default function App({
  close = () => closePluginView(),
  armBackKey = rootTag => armModule(BACK_MODULE, rootTag),
}: {
  /** Closes the plugin view; tests pass a fake. */
  close?: () => void;
  /** Arms the shared Back key module on this view's root (#226, #300); tests pass a fake. */
  armBackKey?: (rootTag: number) => void;
}) {
  // Once per root view, through the shared hook every plugin view uses (#300).
  useArmOnRoot(armBackKey);
  const [settings, setSettings] = useState(currentSettings());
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
  useEffect(() => {
    askFilePermissions();
  }, []);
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
  if (useWorking(working)) {
    return (
      <>
        <BackKey onBack={onBack} />
        <WorkingStrip working={working} />
      </>
    );
  }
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
          settings={settings}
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
  return (
    <EditsForm
      settings={settings}
      onChange={next => {
        setSettings(next);
        rememberSettings(next);
      }}
      onClose={close}
    />
  );
}

/**
 * The Back key of the editor, the grid and the working strip. Settings leaves it out: a parent's
 * handler is added after its child's and so answers first, which would close the view from a
 * Settings page that Back should leave for the list (#719).
 */
function BackKey({onBack}: {onBack: () => void}): null {
  useBackKey(onBack);
  return null;
}
