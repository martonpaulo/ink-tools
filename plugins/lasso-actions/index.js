/**
 * @format
 */

import {AppRegistry} from 'react-native';
import App from './App';
import {captureConsole} from './src/profile';
import {displayName, name as appName} from './app.json';
import {setPluginName} from '@ink-tools/ui-kit/toast';
import {
  registerSettingsEntry,
  showPluginView,
  startButtonQueue,
} from '@ink-tools/sn-adapter/official';
import {clearChoice, openChoose} from './src/choose';
import {DEFINE_BUTTON_ID, defineLasso} from './src/definition';
import {SUMMARY_BUTTON_ID, summaryLasso} from './src/summary';
import {CHOOSE_BUTTON_ID, MODES, TRANSLATIONS} from './src/modes';
import {pictureLasso} from './src/pictures';
import {checkFirmware} from './src/firmware';
import {warmRanking} from '@ink-tools/picture-search';
import {syncModules} from './src/modules';
import {HEADINGS_ID} from './src/headings/buttons';
import {clearHeadingChoice, pressHeadings} from './src/headings/menu';
import {MERGE_ID, UNDO_MERGE_ID} from './src/merge/buttons';
import {DEVICE_HOST as MERGE_HOST, runMerge, UNDO_HOST} from './src/merge/run';
import {runUndoMerge} from './src/merge/undo';
import {BREAK_APART_ID, UNDO_BREAK_APART_ID} from './src/breakApart/buttons';
import {BREAK_APART_HOST, runBreakApart, runUndoBreakApart} from './src/breakApart/run';
import {RESTYLE_ID} from './src/restyle/buttons';
import {clearRestyle, pressRestyle} from './src/restyle/run';
import {getSettings, readText, saveSettings, writeText} from './src/profile';
import {myLanguagesStore} from '@ink-tools/ink-core/languages';
import {listedOrAll, removeRetiredButtons} from './src/buttons';
import {nativeTimers, startActionChannel} from '@ink-tools/sn-adapter/actions';
import {ACTION_PATH, settingsAction, TICKS_MODULE} from './src/actions';
import {translateLasso} from './src/translation';
import {DEVELOPER_TOOLS} from './src/developerTools';
import {working} from './src/working';
import {isEditorButton} from './src/image-editing/buttons';
import {leaveImageEditing, openEditor} from './src/image-editing/editor';

// Every console line also goes to the run log the Developer Tools show, and the saved Detailed Logs
// level holds from the start, not only once Settings opened (#766).
captureConsole();
DEVELOPER_TOOLS.read();

// Each plugin says its name once; every toast and problem view then names it (#879).
setPluginName(displayName);
AppRegistry.registerComponent(appName, () => App);

// The Settings entry always opens Settings, never a Choose, Headings, Restyle or Image Editing screen left
// from an earlier press (#717).
registerSettingsEntry(() => {
  clearChoice();
  clearHeadingChoice();
  clearRestyle();
  leaveImageEditing().catch(error => {
    console.error(`Lookup: image editing: ${error.message}`);
  });
  showPluginView();
}).catch(error => {
  console.error(`Lookup: ${error.message}`);
});

// «Insert Image» of earlier builds leaves the lasso menu (#754); nothing waits for the answer.
removeRetiredButtons();

// The saved switches register their lasso buttons (#142): a switch survives a restart. A module
// that is off registers none (#306). A file in Word Lookup's shape is written once in the new one.
// A direction registers only while My Languages lists both its languages (#726).
getSettings()
  .then(async settings => {
    if (settings.oldShape) {
      await saveSettings({...settings, oldShape: false});
    }
    const listed = await myLanguagesStore({readText, writeText}).read();
    await syncModules(
      settings,
      undefined,
      listedOrAll(listed, line => console.log(`Lookup: ${line}`)),
    );
  })
  .catch(error => {
    console.error(`Lookup: buttons: ${error.message}`);
  });

// At start-up, before the view exists (Ink2Pic gotcha 11). Every lasso button runs here, with no
// view (#111, #115, #174), under the «Loading…» strip (#103); each button itself follows its
// Settings switch (src/buttons.ts).
const listening = startButtonQueue(id => {
  if (isEditorButton(id)) {
    // Image Editing (#226, #717): the host shows the view (`showType` 1), and the editor reads the
    // lassoed picture (src/image-editing/editor.ts).
    console.log('Lookup: Image Editing pressed');
    showPluginView();
    openEditor().catch(error => {
      console.error(`Lookup: image editing: ${error.message}`);
    });
    return true;
  }
  if (id === CHOOSE_BUTTON_ID) {
    // Reads the lasso, then opens the view on the Choose screen (#156).
    openChoose();
    return true;
  }
  if (id === MERGE_ID) {
    // Merge (#712): the lasso becomes one picture in its place, the originals deleted by number.
    working
      .run(() => runMerge(MERGE_HOST))
      .catch(error => {
        console.error(`Lookup: merge: ${error.message}`);
      });
    return true;
  }
  if (id === UNDO_MERGE_ID) {
    // Undo Merge (#712): the last merge's picture becomes its original elements again.
    working
      .run(() => runUndoMerge(UNDO_HOST))
      .catch(error => {
        console.error(`Lookup: undo merge: ${error.message}`);
      });
    return true;
  }
  if (id === BREAK_APART_ID) {
    // Break Apart (#848): the lassoed pieces become their parts in place, a merged picture its originals.
    working
      .run(() => runBreakApart(BREAK_APART_HOST))
      .catch(error => {
        console.error(`Lookup: break apart: ${error.message}`);
      });
    return true;
  }
  if (id === UNDO_BREAK_APART_ID) {
    // Undo Break Apart (#848): the last press's pieces come back in place of their parts.
    working
      .run(() => runUndoBreakApart(BREAK_APART_HOST))
      .catch(error => {
        console.error(`Lookup: undo break apart: ${error.message}`);
      });
    return true;
  }
  if (id === RESTYLE_ID) {
    // Restyle (#877): reads the lasso, then opens the view on the Restyle panel.
    pressRestyle();
    return true;
  }
  if (id === HEADINGS_ID) {
    // Headings (#820): reads the lasso, then opens the view on the Headings screen.
    pressHeadings();
    return true;
  }
  if (id === DEFINE_BUTTON_ID) {
    working.run(defineLasso).catch(error => {
      console.error(`Lookup: define: ${error.message}`);
    });
    return true;
  }
  if (id === SUMMARY_BUTTON_ID) {
    working.run(summaryLasso).catch(error => {
      console.error(`Lookup: summary: ${error.message}`);
    });
    return true;
  }
  const translation = TRANSLATIONS.find(each => each.buttonId === id);
  if (translation) {
    working
      .run(() => translateLasso(translation.direction))
      .catch(error => {
        console.error(`Lookup: translate: ${error.message}`);
      });
    return true;
  }
  const mode = MODES.find(each => each.buttonId === id);
  if (!mode) {
    return false;
  }
  working
    .run(() => pictureLasso(mode))
    .catch(error => {
      console.error(`Lookup: picture: ${error.message}`);
    });
  return true;
});
if (!listening.ok) {
  console.error(`Lookup: button listener failed: ${listening.message}`);
}

// The settings a device round sets by command (#252): inkctl's request file, read on the native
// timer, which ticks with no view open.
startActionChannel({
  plugin: 'lasso-actions',
  read: async () => {
    const text = await readText(ACTION_PATH);
    if (!text.ok) {
      throw new Error(text.message);
    }
    return text.value;
  },
  actions: {settings: settingsAction({getSettings, saveSettings})},
  timers: nativeTimers(TICKS_MODULE),
});

// Once per JS instance, after the buttons are registered: the first press then ranks as fast as
// the next one, since the scorers' first-run cost is spent here (#19).
setTimeout(() => {
  try {
    warmRanking();
  } catch (error) {
    console.error(`Lookup: warm-up: ${error.message}`);
  }
}, 0);

// A firmware update that turned a feature off is told once, at start (#492).
checkFirmware().catch(error => {
  console.error(`Lookup: firmware check: ${error.message}`);
});
