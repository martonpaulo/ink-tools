/**
 * @format
 */

import {AppRegistry} from 'react-native';
import App from './App';
import {captureConsole} from '@ink-tools/plugin-files';
import {displayName, name as appName} from './app.json';
import {setPluginName} from '@ink-tools/ui-kit/toast';
import {bridgePace, bridgeSync} from './src/service';
import {deviceOnline, startAutoSync, todoInFront} from './src/autoSync';
import {readForegroundFile} from './src/foreground';
import {askNeedsCheck} from './src/needs';
import {onSettingsSaved} from './src/settingsStore';
import {watchProviders} from './src/providerWatch';
import {
  getPluginDirPath,
  nativeTimers,
  registerSettingsEntry,
  showPluginView,
  startActionChannel,
  watchForeground,
} from '@ink-tools/sn-adapter/official';
import {readActionFile, settingsAction, syncAction} from './src/actions';

// Every console line also goes to the run log the Developer Tools show (#766).
captureConsole();

// Each plugin says its name once; every toast and problem view then names it (#879).
setPluginName(displayName);
AppRegistry.registerComponent(appName, () => App);

// Settings only: Bridge never shows inside a note (docs/architecture.md).
registerSettingsEntry(() => showPluginView()).catch(error => {
  console.error(`Bridge: ${error.message}`);
});

// A JS timer stops while no Account Sync view shows (#283): both timers below tick from the native
// BridgeTicks module (BridgeFilesPackage.TICKS_MODULE) instead.
const timers = nativeTimers('BridgeTicks');

// The automatic sync (#28, #44, #370, #764): sync-core's one scheduler. One pass when PluginHost
// loads Bridge, then one every Settings' background interval while the host process lives, view or
// not (docs/supernote.md: every enabled plugin loads into one PluginHost process at its start), and
// every open interval while the To-Do app is in front, which Ink Tools Helper tells (#771); without
// Helper the background interval alone runs. A saved Settings change sets the pace at once.
const autoSync = startAutoSync({runner: bridgeSync, timers, pace: bridgePace, online: () => deviceOnline()});
onSettingsSaved(() => autoSync.paceChanged());
watchForeground({
  read: () => readForegroundFile(),
  timers,
  onChange: next => {
    if (next.status === 'not-available') {
      console.log(`[Bridge] foreground: not available: ${next.reason}: the background interval alone runs`);
    }
    autoSync.foreground(todoInFront(next));
    // The third moment the modules' needs are checked (#778): Helper's state may have changed.
    askNeedsCheck();
  },
});

// «Sync Now» by command from inkctl, with no screen (#283): `inkctl plugin action account-sync sync`;
// and the settings a device round sets and restores (#29): `… account-sync settings --set K=V`.
startActionChannel({
  plugin: 'account-sync',
  read: () => readActionFile(),
  actions: {sync: syncAction(bridgeSync), settings: settingsAction(getPluginDirPath)},
  timers,
});

// A tablet edit of the Calendar or the To-Do asks for a pass at once, beside the timer (#296).
watchProviders(() => autoSync.request());
