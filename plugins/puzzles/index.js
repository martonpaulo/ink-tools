/**
 * @format
 */

import {AppRegistry, Image} from 'react-native';
import App from './App';
import {captureConsole} from '@ink-tools/plugin-files';
import {displayName, name as appName} from './app.json';
import {setPluginName} from '@ink-tools/ui-kit/toast';
import {
  BUTTON_TYPE_SIDEBAR,
  initPlugin,
  registerButton,
  resultLine,
  SHOW_FULL_VIEW,
  startButtonQueue,
} from '@ink-tools/sn-adapter/official';
import {copy} from './src/copy';
import {onToolbarPress, PUZZLES_ID} from './src/toolbar';

// Every console line also goes to the run log the Developer Tools show (#766).
captureConsole();

// Each plugin says its name once; every toast and problem view then names it (#879).
setPluginName(displayName);
AppRegistry.registerComponent(appName, () => App);

function report(what, result) {
  if (!result.ok) {
    console.error(`Puzzles: ${resultLine(what, result)}`);
  }
}

initPlugin().then(result => report('init', result));

registerButton(BUTTON_TYPE_SIDEBAR, ['NOTE'], {
  id: PUZZLES_ID,
  name: copy.button,
  icon: Image.resolveAssetSource(require('./assets/icon.png')).uri,
  showType: SHOW_FULL_VIEW,
}).then(result => report('button', result));

// At start-up, before the view exists, as the press can come first: it shows the view, which
// checks what a game needs when the game opens (src/PuzzlesView.tsx), and starts at the game list.
report('button listener', startButtonQueue(id => onToolbarPress(id)));
