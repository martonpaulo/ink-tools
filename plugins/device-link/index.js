/**
 * @format
 */

import {AppRegistry, Image} from 'react-native';
import {setPluginName, showToast} from '@ink-tools/ui-kit/toast';
import App from './App';
import {captureConsole} from '@ink-tools/plugin-files';
import {displayName, name as appName} from './app.json';
import {
  BUTTON_TYPE_LASSO,
  BUTTON_TYPE_SIDEBAR,
  closePluginView,
  docPageImage,
  getCurrentPageNum,
  getPluginDirPath,
  initPlugin,
  lassoTypes,
  nativeTimers,
  onMotion,
  pickFile,
  startActionChannel,
  registerButton,
  registerSettingsEntry,
  resultLine,
  SHOW_FULL_VIEW,
  SHOW_NO_VIEW,
  showPluginView,
  startButtonQueue,
} from '@ink-tools/sn-adapter/official';
import {copy} from './src/copy';
import {
  ALIAS,
  beginSend,
  noteHost,
  RECEIVE_ID,
  SEND_PAGE_ID,
  SEND_SELECTION_ID,
  SEND_TEXT_ID,
  SEND_NOTE_ID,
  SEND_FILE_ID,
  INSERT_PICTURE_ID,
  ADD_PAGE_ID,
  INSERT_PAGE_ID,
  log,
  textDeps,
  afterPick,
} from './src/run';
import {startTextSend} from './src/send/textSession';
import {clearNoReceiver} from './src/send/pickSession';
import {relay, TICKS_MODULE} from './src/native';
import {checkFirmware} from './src/firmware';
import {ensurePermissions, logPermissions} from './src/permissions';
import {requestSettings, runReceive} from './src/receive/session';
import {placePicked, placeRendered} from './src/receive/receive';
import {insertPicture} from './src/insert/pickPicture';
import {pickToSend} from './src/send/sendPickedFile';
import {syncInsertButtons} from './src/insert/buttons';
import {loadSettings} from './src/settings/device';
import {addDocPage} from './src/insert/addDocPage';
import {askPage, insertDocumentPage} from './src/insert/pickPage';
import {addPending} from './src/receive/pending';
import {onPairingNotice, pairingNotice} from './src/receive/pairingNotice';
import {PAGE} from './src/editor/operations';
import {placePendingOnPenUp, startBackgroundIfOn} from './src/receive/background';
import {working} from './src/working';
import {editAction, editResultAction} from './src/editor/operations';
import {templatesAction} from './src/editor/templates';
import {currentAction} from './src/editor/current';
import {deviceEditHost, deviceEditLedger, readEditorRequest} from './src/editor/device';
import {PenGate} from './src/editor/penGate';
import {serveBrowser} from './src/receive/browser';
import {EDIT_PEN_MS, serveEdits} from './src/receive/remote';
import {saveNoteAction} from './src/editor/save';

// Every console line also goes to the run log the Developer Tools show (#766).
captureConsole();

// Each plugin says its name once; every toast and problem view then names it (#879).
setPluginName(displayName);
AppRegistry.registerComponent(appName, () => App);

function report(what, result) {
  if (!result.ok) {
    console.error(`Relay: ${resultLine(what, result)}`);
  }
}

initPlugin().then(result => report('init', result));

// A firmware update that turned a feature off is told once, at start (#492).
initPlugin()
  .then(() => checkFirmware())
  .catch(error => console.error(`Relay: firmware check failed: ${error.message}`));

// Each launch logs what the host holds; each tap asks for what is missing (#163).
logPermissions().catch(error =>
  console.error(`Relay: permissions failed: ${error.message}`),
);

registerButton(BUTTON_TYPE_SIDEBAR, ['NOTE'], {
  id: SEND_PAGE_ID,
  name: copy.sendPageButton,
  icon: Image.resolveAssetSource(require('./assets/send-page.png')).uri,
  showType: SHOW_NO_VIEW,
}, {opensView: true}).then(result => report('send page button', result));

registerButton(BUTTON_TYPE_LASSO, ['NOTE'], {
  id: SEND_SELECTION_ID,
  name: copy.sendSelectionButton,
  icon: Image.resolveAssetSource(require('./assets/send-selection.png')).uri,
  // Any lasso goes as a picture (#756).
  editDataTypes: lassoTypes('anything'),
  showType: SHOW_NO_VIEW,
}, {opensView: true}).then(result => report('send selection button', result));

registerButton(BUTTON_TYPE_LASSO, ['NOTE'], {
  id: SEND_TEXT_ID,
  name: copy.sendTextButton,
  icon: Image.resolveAssetSource(require('./assets/send-text.png')).uri,
  editDataTypes: lassoTypes('handwriting'),
  showType: SHOW_FULL_VIEW,
}).then(result => report('send text button', result));

// The whole open note goes to the Mac (#504).
// shortcut: Send Page's icon stands in until a note icon is drawn; draw one before a release.
registerButton(BUTTON_TYPE_SIDEBAR, ['NOTE'], {
  id: SEND_NOTE_ID,
  name: copy.sendNoteButton,
  icon: Image.resolveAssetSource(require('./assets/send-page.png')).uri,
  showType: SHOW_NO_VIEW,
}, {opensView: true}).then(result => report('send note button', result));

// A file stored on the tablet, such as the Document app's PDF export with its handwriting, goes to
// the picked device, from a note or a document (#761).
registerButton(BUTTON_TYPE_SIDEBAR, ['NOTE', 'DOC'], {
  id: SEND_FILE_ID,
  name: copy.sendFileButton,
  icon: Image.resolveAssetSource(require('./assets/send-file.png')).uri,
  showType: SHOW_NO_VIEW,
}, {opensView: true}).then(result => report('send file button', result));

registerButton(BUTTON_TYPE_SIDEBAR, ['NOTE'], {
  id: RECEIVE_ID,
  name: copy.receiveButton,
  icon: Image.resolveAssetSource(require('./assets/receive.png')).uri,
  showType: SHOW_FULL_VIEW,
}).then(result => report('receive button', result));

// A picture, or one page of a PDF, stored on the tablet goes onto the open page, and «Add Page to
// Note» keeps the Document app's page for the next note (#710): each button only while its
// Settings switch is on.
loadSettings(relay())
  .then(settings => syncInsertButtons(settings))
  .catch(error => console.error(`Relay: insert buttons failed: ${error.message}`));

function showLine(line) {
  // A pairing's code stays in the Receive view while it is valid (#977).
  if (pairingNotice()?.phase !== 'code') {
    closePluginView();
  }
  showToast(line);
}

// A pairing's code or end opens the Receive view, also for a background receive (#977).
onPairingNotice(notice => {
  if (notice !== null) {
    showPluginView();
  }
});

/**
 * The view shows «Ready to receive» until the first item lands in the note (#49); the window then
 * goes on with the view closed, and each item shows its toast as it lands (#289). The end line
 * shows only when no item landed.
 */
function receive() {
  clearNoReceiver();
  let landed = 0;
  runReceive(
    relay(),
    noteHost,
    ALIAS,
    () => showPluginView(),
    line => {
      landed += 1;
      showLine(line);
    },
    // A refusal's reason is a toast over the open view, so the person can send again (#677).
    line => showToast(line),
  )
    .then(end => {
      if (end === null) {
        return;
      }
      if (typeof end !== 'string') {
        // A failed receive stays on screen in the Error or Needs state (#438).
        working.hold(end.problem, end.state);
        return;
      }
      if (landed === 0) {
        showLine(end);
      }
    })
    .catch(error => console.error(`Relay: receive failed: ${error.message}`));
}

/**
 * The search runs under the «Loading…» strip (#103); then the view lists the receivers found, and
 * a tap there sends (#307). With none found, Settings opens on «No LocalSend device found».
 */
function send(capture) {
  beginSend(capture, working).catch(error =>
    console.error(`Relay: send failed: ${error.message}`),
  );
}

report(
  'button listener',
  startButtonQueue(id => {
    if (id === SEND_PAGE_ID) {
      send('page');
      return true;
    }
    if (id === SEND_NOTE_ID) {
      send('note');
      return true;
    }
    if (id === SEND_FILE_ID) {
      // The picker first; cancel there opens no view and searches nothing (#761).
      pickToSend({pick: pickFile, info: path => relay().fileInfo(path), log})
        .then(picked => afterPick(picked, send))
        .catch(error => console.error(`Relay: send file failed: ${error.message}`));
      return true;
    }
    if (id === SEND_SELECTION_ID) {
      send('selection');
      return true;
    }
    if (id === SEND_TEXT_ID) {
      // The view shows the recognised text before anything is sent (#99).
      startTextSend(
        textDeps(
          () => closePluginView(),
          showToast,
        ),
      ).catch(error => console.error(`Relay: send text failed: ${error.message}`));
      return true;
    }
    if (id === RECEIVE_ID) {
      receive();
      return true;
    }
    if (id === INSERT_PICTURE_ID) {
      insertPicture({
        pick: pickFile,
        place: path => placePicked(relay(), noteHost, path),
        log,
      })
        .then(line => {
          if (line !== null) {
            showLine(line);
          }
        })
        .catch(error => console.error(`Relay: insert picture failed: ${error.message}`));
      return true;
    }
    if (id === INSERT_PAGE_ID) {
      const native = relay();
      insertDocumentPage({
        pick: pickFile,
        pluginDir: getPluginDirPath,
        count: pdf => native.pdfPageCount(pdf),
        render: (pdf, png, page) => native.renderPdfPage(pdf, png, page, PAGE.width, PAGE.height),
        ask: (name, count) => {
          showPluginView();
          return askPage(name, count);
        },
        place: png => placeRendered(native, noteHost, png),
        run: task => working.run(task),
        stamp: () => String(Date.now()),
        close: () => closePluginView(),
        log,
      })
        .then(line => {
          if (line !== null) {
            showLine(line);
          }
        })
        .catch(error => console.error(`Relay: insert page failed: ${error.message}`));
      return true;
    }
    if (id === ADD_PAGE_ID) {
      addDocPage({
        page: getCurrentPageNum,
        pluginDir: getPluginDirPath,
        render: (page, path) => docPageImage(page, path, PAGE),
        keep: (dir, item) => addPending(relay(), dir, item),
        stamp: () => String(Date.now()),
        log,
      })
        .then(showLine)
        .catch(error => console.error(`Relay: add page failed: ${error.message}`));
      return true;
    }
    return false;
  }),
);

// «Receive in the Background» (#289): with the switch on, the receiver starts here, with no tap.
const backgroundDeps = {native: relay(), host: noteHost, alias: ALIAS, onItem: showLine};
startBackgroundIfOn(backgroundDeps).catch(error =>
  console.error(`Relay: background receive failed: ${error.message}`),
);

// Settings is a view, so the host's dialog has a place to show; a no-view tap asks too (#163).
registerSettingsEntry(() => {
  requestSettings();
  showPluginView();
  ensurePermissions();
}).catch(error => {
  console.error(`Relay: ${error.message}`);
});

// Ink Pages' tablet helper (#312): inkctl's request file, read on the native timer,
// which ticks with no view open; an edit waits while the pen is on the page. `save-note` saves the
// open note before inkctl opens another (#426); `templates` lists the tablet's page templates (#451).
const pen = new PenGate();
// A pen-up places what a background receive kept with no note open (#289).
const MOTION_UP = 1;
report(
  'pen listener',
  onMotion(event => {
    pen.motion(event);
    if (event.action === MOTION_UP) {
      placePendingOnPenUp(backgroundDeps).catch(error =>
        console.error(`Relay: place the waiting items failed: ${error.message}`),
      );
    }
  }),
);
const editHost = deviceEditHost(pen);
// Ink Pages' edits over Device Link (#493): the same action, with a pen wait the receiver's
// answer window holds. Both routes share one ledger, so an edit's id runs once by either (#888).
const editLedger = deviceEditLedger(relay());
const remoteEdit = editAction({...editHost, penIdle: () => pen.idle(EDIT_PEN_MS)}, Date.now, editLedger);
serveEdits(remoteEdit);
// Ink Pages' extension over Wi-Fi (#972): the same edit, its ledger, the open page and the list of notes (#493).
serveBrowser({
  edit: remoteEdit,
  editResult: editResultAction(editLedger),
  current: currentAction(editHost),
  listFolder: editHost.listFolder,
});
startActionChannel({
  plugin: 'device-link',
  read: () => readEditorRequest(relay()),
  actions: {
    edit: editAction(editHost, Date.now, editLedger),
    'edit-result': editResultAction(editLedger),
    'save-note': saveNoteAction(editHost),
    templates: templatesAction(editHost),
    current: currentAction(editHost),
  },
  timers: nativeTimers(TICKS_MODULE),
});
