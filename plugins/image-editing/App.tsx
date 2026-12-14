import React, {useEffect, useState} from 'react';
import {useArmOnRoot, useWorking, WorkingStrip} from '@ink-tools/ui-kit';
import {
  armBackKey as armModule,
  closePluginView,
} from '@ink-tools/sn-adapter/official';
import {EditsForm} from './src/EditsForm';
import {currentSettings, rememberSettings} from './src/edits';
import {
  BackKey,
  ImageEditingView,
  useImageEditingOpen,
} from './src/ImageEditingView';
import {BACK_MODULE} from './src/native';
import {askFilePermissions} from './src/permissions';
import {working} from './src/working';

/**
 * Retouch's views: the editor and its Styles grid (`src/ImageEditingView.tsx`, #226, #133) while one
 * is open, else Settings, one switch per edit the editor shows (#136), every size and colour from
 * the shared ui-kit (#93). Settings is ui-kit's `SplitSettings`, which owns its Back (#719).
 * PluginHost never sends React Native's Back event to a plugin view (#204), so sn-adapter's native
 * Back key module turns the key into it (`BackKeyModule.java`, #226, #300), armed here on the root.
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
  useEffect(() => {
    askFilePermissions();
  }, []);
  const editing = useImageEditingOpen();
  if (useWorking(working)) {
    return (
      <>
        {/* The edit ends by itself, with its toast (#204). */}
        <BackKey onBack={() => {}} />
        <WorkingStrip working={working} />
      </>
    );
  }
  if (editing) {
    return <ImageEditingView close={close} />;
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
