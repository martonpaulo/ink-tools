/**
 * @format
 */

import {AppRegistry, Image} from 'react-native';
import {setPluginName, showToast} from '@ink-tools/ui-kit/toast';
import App from './App';
import {captureConsole} from '@ink-tools/plugin-files';
import {displayName, name as appName} from './app.json';
import {
  errorTip,
  hasPermission,
  initPlugin,
  onMotion,
  onPenUp,
  recycleElement,
  registerButton,
  registerSettingsEntry,
  requestPermission,
  showPluginView,
  startButtonQueue,
  unregisterButton,
} from '@ink-tools/sn-adapter/official';
import {Buttons, converterFor} from './src/modules/text/buttons';
import {checkFirmware} from './src/firmware';
import {
  DEVICE_CONVERT,
  DEVICE_UNDO,
} from './src/modules/text/device';
import {DEVICE as SHAPES_DEVICE} from './src/modules/shapes/device';
import {HoldTracker} from './src/modules/shapes/hold';
import {createRunner} from './src/modules/shapes/run';
import {STILL_RADIUS_PX} from './src/modules/shapes/settings';
import {createPenRouter} from './src/pen';
import {gestures} from './src/modules/gestures/live';
import {getSettings} from './src/profile';
import {applySettings, setModuleHost} from './src/runtime';
import {penActions, readActionFile, TICKS_MODULE} from './src/actions';
import {nativeTimers, startActionChannel} from '@ink-tools/sn-adapter/actions';
import {penLog, working} from './src/working';
import {nativeSleep} from './src/ticks';
import {DEVELOPER_TOOLS} from './src/developerTools';
import {tableButton} from './src/modules/table/button';
import {openView} from './src/view';

// Every console line also goes to the run log the Developer Tools show, and the saved Detailed Logs
// level holds from the start, not only once Settings opened (#766).
captureConsole();
DEVELOPER_TOOLS.read();

// Each plugin says its name once; every toast and problem view then names it (#879).
setPluginName(displayName);
AppRegistry.registerComponent(appName, () => App);

const log = penLog;

registerSettingsEntry(() => {
  openView('settings');
  return showPluginView();
}).catch(error => {
  console.error(`SmartPen: ${error.message}`);
});

// One pen-up listener for both modules: Smart Shapes decides first (#305).
const router = createPenRouter({onPenUp, recycleElement, log});

const buttons = new Buttons({
  register: registerButton,
  unregister: unregisterButton,
  hasPermission,
  requestPermission,
  makeConverter: () =>
    converterFor({...DEVICE_CONVERT, onPenUp: router.onTextPenUp}),
  undo: DEVICE_UNDO,
  toast: showToast,
  errorTip,
  fail: problem => working.hold(problem),
  needs: problem => working.hold(problem, 'needs'),
  dismiss: () => working.dismiss(),
  log,
  icons: {
    on: Image.resolveAssetSource(require('./assets/mode-on.png')).uri,
    off: Image.resolveAssetSource(require('./assets/mode-off.png')).uri,
    undo: Image.resolveAssetSource(require('./assets/undo.png')).uri,
  },
});

// «Insert Table…» opens the Table view (#876).
const table = tableButton({
  register: registerButton,
  unregister: unregisterButton,
  open: () => {
    openView('table');
    showPluginView();
  },
  icon: Image.resolveAssetSource(require('./assets/table.png')).uri,
  log,
});

const runner = createRunner(
  SHAPES_DEVICE,
  new HoldTracker(() => STILL_RADIUS_PX),
  {
    now: () => Date.now(),
    // The shapes clock waits while the pen writes, with no view open: on the native ticks (#298).
    sleep: nativeSleep,
  },
);
let stopMotion = null;
// Finger taps that pick a tool through the accessibility service of #270: `gestures`, from live.ts.

setModuleHost({
  startText: () => buttons.registerAll(),
  stopText: () => buttons.unregisterAll(),
  startShapes: () => {
    const motion = onMotion(runner.motion);
    if (motion.ok) {
      stopMotion = motion.value;
    } else {
      log(`shapes: motion listener failed: ${motion.message}`);
    }
    const penUp = router.setShapes(runner.penUp);
    if (!penUp.ok) {
      log(`shapes: pen-up listener failed: ${penUp.message}`);
    }
  },
  stopShapes: () => {
    if (stopMotion) {
      stopMotion();
      stopMotion = null;
    }
    router.setShapes(null);
  },
  startGestures: async () => {
    await gestures.start();
  },
  stopGestures: () => gestures.stop(),
  startTable: () => table.start(),
  stopTable: () => table.stop(),
});

// At start-up, before any view exists (Ink2Pic gotcha 11): every button runs with no view.
const listening = startButtonQueue(id => table.press(id) || buttons.press(id));
if (!listening.ok) {
  console.error(`SmartPen: button listener failed: ${listening.message}`);
}

// The pen recorder and replay by command (#298): inkctl's request file, read on the native timer,
// which ticks with no view open.
startActionChannel({
  plugin: 'smart-pen',
  read: () => readActionFile(),
  actions: penActions(),
  timers: nativeTimers(TICKS_MODULE),
});

// The modules start as the settings file says, once the plugin is initialised.
initPlugin()
  .then(started => {
    if (!started.ok) {
      log(`init: ${started.message}`);
    }
    return getSettings();
  })
  .then(applySettings)
  .catch(error => log(`start: ${String(error)}`));

// A firmware update that turned a feature off is told once, at start (#492).
checkFirmware().catch(error => log(`firmware check: ${String(error)}`));
