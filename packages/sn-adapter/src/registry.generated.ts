/** Written by scripts/registry.py from registry/ (#294); never edit it by hand. */

export const REGISTRY_VERSION = '2026.11.25';

export interface RegistryItem {
  readonly id: string;
  /** From 1, official or our own code, to 5, learned behaviour (docs/architecture.md › Layer rules). */
  readonly level: number;
  readonly impact: 'user' | 'tests';
  readonly owner: string;
  /** The probe's name; null when the item is unprobed. */
  readonly probe: string | null;
  /** Why no safe probe exists yet; null when the item has a probe. */
  readonly unprobed: string | null;
  readonly active: string;
  /** The kill switch: why the module is off and until when it is reviewed; null when it is on (#293). */
  readonly off: string | null;
}

export const REGISTRY_ITEMS: readonly RegistryItem[] = [
  {id: 'calendar.provider', level: 2, impact: 'user', owner: 'sn-adapter', probe: 'sn-adapter probeCapability(calendar)', unprobed: null, active: 'sn-adapter internals/calendar.ts', off: null},
  {id: 'calendar.reading-rules', level: 5, impact: 'user', owner: 'sn-adapter', probe: 'inkctl firmware check', unprobed: null, active: 'sn-adapter internals/calendar.ts', off: null},
  {id: 'diagnostics.provider-probes', level: 2, impact: 'tests', owner: 'ink-tools-probe', probe: 'ink-tools-probe Run Probe', unprobed: null, active: 'ink-tools-probe native ProbeTargets.java', off: null},
  {id: 'digest.provider', level: 2, impact: 'user', owner: 'sn-adapter', probe: 'sn-adapter probeCapability(digest)', unprobed: null, active: 'sn-adapter internals/digest.ts', off: null},
  {id: 'image-editing.styles', level: 1, impact: 'user', owner: 'lasso-actions', probe: null, unprobed: 'our own names, no device fact; Image Editing\'s tests and Ink Pages\' ImageStylesTests read them', active: 'lasso-actions src/image-editing/edits.ts and src/image-editing/native.ts; ink-pages InkPagesKit ImageStyles.swift', off: null},
  {id: 'notefile.format-versions', level: 2, impact: 'user', owner: 'ink-pages', probe: 'ink-pages FirmwareFixtureTests', unprobed: null, active: 'ink-pages NoteFile.swift', off: null},
  {id: 'notefile.picture-png', level: 2, impact: 'user', owner: 'lasso-actions', probe: null, unprobed: 'NotePictures\' JVM tests read the fixture notes the tablet made; an Image Editing edit on a picture with ink over it reads it on the device, and a changed layout refuses the edit with why', active: 'plugin-files NotePictures.java', off: null},
  {id: 'pen.digitizer-units', level: 5, impact: 'user', owner: 'sn-adapter', probe: null, unprobed: 'needs a pen stroke; the effect test is the Smart Pen device round', active: 'sn-adapter official/elements.ts', off: null},
  {id: 'pen.pen-types', level: 5, impact: 'user', owner: 'smart-pen', probe: null, unprobed: 'needs a pen stroke and a lasso; the effect test is the Smart Pen device round', active: 'smart-pen src/modules/shapes/guard.ts', off: null},
  {id: 'pen.replay-route', level: 1, impact: 'tests', owner: 'sn-adapter', probe: null, unprobed: 'needs one real-pen recording; the effect test is Smart Pen\'s replay in the device round (#298)', active: 'sn-adapter official/penTape.ts', off: null},
  {id: 'pen.pen-tones-and-sizes', level: 1, impact: 'user', owner: 'ink-pages', probe: null, unprobed: 'the tablet\'s own pen widths are read in #514\'s device round', active: 'ink-pages InkPagesKit StyleSummary.swift; lasso-actions src/restyle/restyle.ts', off: null},
  {id: 'plugin-api.element-reads', level: 5, impact: 'user', owner: 'sn-adapter', probe: null, unprobed: 'a probe would have to hang the host to see the limit', active: 'sn-adapter official/elements.ts', off: null},
  {id: 'plugin-api.unregister-unknown-button', level: 5, impact: 'user', owner: 'sn-adapter', probe: null, unprobed: 'a probe would hang the plugin', active: 'sn-adapter official/buttons.ts', off: null},
  {id: 'plugin-api.pen-up-uuid', level: 5, impact: 'user', owner: 'smart-pen', probe: null, unprobed: 'needs a pen stroke; the effect test is the Smart Pen device round', active: 'smart-pen src/modules/text/device.ts', off: null},
  {id: 'plugin-api.crop-erase-elements', level: 5, impact: 'user', owner: 'lasso-actions', probe: null, unprobed: 'needs a picture on a note page; the effect test is the Image Editing device round', active: 'lasso-actions src/image-editing/edit.ts', off: null},
  {id: 'plugin-api.inserted-picture-copy', level: 5, impact: 'user', owner: 'lasso-actions', probe: null, unprobed: 'needs a picture insert on a note page', active: 'lasso-actions src/image-editing/edit.ts', off: null},
  {id: 'plugin-api.floating-insert', level: 5, impact: 'user', owner: 'device-link', probe: null, unprobed: 'needs a picture insert on a note page', active: 'device-link src/receive/receive.ts', off: null},
  {id: 'plugin-api.batch-no-redraw', level: 5, impact: 'user', owner: 'sn-adapter', probe: null, unprobed: 'needs a conversion on a note page; the effect test is the Smart Pen device round (#296)', active: 'sn-adapter official/elements.ts', off: null},
  {id: 'plugin-api.text-styles', level: 1, impact: 'user', owner: 'sn-adapter', probe: null, unprobed: 'inkctl note edit with one text box per style, then inkctl note element on each: a write to a test note, run in a device round', active: 'sn-adapter official/elements.ts', off: null},
  {id: 'pluginhost.no-back-press', level: 5, impact: 'user', owner: 'ui-kit', probe: null, unprobed: 'needs a key press on the tablet', active: 'ui-kit src/backKey.ts', off: null},
  {id: 'pluginhost.overlay-back-key', level: 5, impact: 'user', owner: 'lasso-actions', probe: null, unprobed: 'needs a key press on the tablet', active: 'sn-adapter native BackKeyModule.java, registered by every plugin with a full view', off: null},
  {id: 'pluginhost.file-sandbox', level: 5, impact: 'user', owner: 'picture-search', probe: 'inkctl firmware check', unprobed: null, active: 'picture-search native SafePaths.java', off: null},
  {id: 'pluginhost.host-dialogs', level: 5, impact: 'user', owner: 'sn-adapter', probe: null, unprobed: 'a dialog waits for a press on the tablet; the effect test is the #296 device round', active: 'sn-adapter official/dialog.ts', off: null},
  {id: 'storage.sign-in-drop-folder', level: 2, impact: 'user', owner: 'account-sync', probe: 'inkctl firmware check', unprobed: null, active: 'account-sync src/secretStore.ts', off: null},
  {id: 'storage.helper-channel', level: 2, impact: 'tests', owner: 'ink-tools-probe', probe: 'inkctl helper', unprobed: null, active: 'ink-tools-probe src/helper.ts', off: null},
  {id: 'storage.shared-folder', level: 2, impact: 'user', owner: 'sn-adapter', probe: 'sn-adapter probeSharedFolder', unprobed: null, active: 'sn-adapter src/official/storage.ts', off: null},
  {id: 'system.screen', level: 1, impact: 'user', owner: 'sn-adapter', probe: 'inkctl status', unprobed: null, active: 'sn-adapter registry.generated.ts', off: null},
  {id: 'todo.provider', level: 2, impact: 'user', owner: 'sn-adapter', probe: 'sn-adapter probeCapability(todo)', unprobed: null, active: 'sn-adapter internals/todo.ts', off: null},
  {id: 'todo.app', level: 3, impact: 'user', owner: 'sn-adapter', probe: null, unprobed: 'the package shows only while the To-Do app is in front; a renamed package leaves Account Sync at its background interval, never wrong', active: 'sn-adapter src/official/foreground.ts', off: null},
  {id: 'todo.row-rules', level: 5, impact: 'user', owner: 'sn-adapter', probe: 'inkctl firmware check', unprobed: null, active: 'sn-adapter internals/rules.ts', off: null},
  {id: 'todo.twin-repair', level: 5, impact: 'user', owner: 'account-sync', probe: null, unprobed: 'a twin appears only after a cloud sync; the accepted risk is a real task soft-deleted, so the repair logs each removal', active: 'account-sync deviceStores.ts', off: null},
  {id: 'ui.measured-tokens', level: 5, impact: 'user', owner: 'ui-kit', probe: null, unprobed: 'a look is checked by a side-by-side screenshot in a device round (#299)', active: 'ui-kit src/tokens.json', off: null},
];

/** Each item's values, by the item's id in camel case. */
export const REGISTRY = {
  calendarProvider: {
    authority: 'com.ratta.supernote.calendar.provider',
    eventsUri: 'content://com.ratta.supernote.calendar.provider/data_info',
    configUri: 'content://com.ratta.supernote.calendar.provider/config_info',
  },
  calendarReadingRules: {
    ruleColumns: ['tag', 'status', 'startDate', 'eventId'],
    updateIdsPerCall: 200,
  },
  diagnosticsProviderProbes: {
    digestRootPath: '',
  },
  digestProvider: {
    authority: 'com.ratta.supernote.knowledge.provider',
    knowledgeUri: 'content://com.ratta.supernote.knowledge.provider/knowledge',
  },
  imageEditingStyles: {
    styles: ['photo', 'line_art', 'black_white', 'dither', 'atkinson', 'poster'],
    options: ['transparent', 'thick'],
    edits: ['enhance', 'lighter', 'darker', 'undo', 'restore', 'rotate', 'mirror', 'flip', 'invert', 'trim', 'background', 'sticker', 'document', 'styles', 'crop', 'erase', 'redo'],
  },
  notefileFormatVersions: {
    signaturePrefix: 'SN_FILE_VER_',
    knownVersions: [20200001, 20200005, 20200006, 20200007, 20200008, 20210009, 20210010, 20220011, 20220013, 20230014, 20230015, 20260016],
    firstGreyscaleVersion: 20230015,
    recognitionBoxDotsPerInch: 300,
    pictureKind: 'bitmap',
    strokeDocument: 'superNoteNote',
    eraserColour: 255,
    lassoRole: -5,
    lassoPen: 4,
    textBoxKind: '0000',
    headingKind: '0001',
    shapeKinds: ['straightLine', 'GEO_circle', 'GEO_ellipse', 'GEO_polygon', 'fiveStarsSignal'],
    starKind: 'fiveStarsSignal',
    headingStyles: ['1000254', '1157254', '1201000', '1000000'],
    models: ['N5', 'N6', 'A5X', 'A6X'],
    largePageModels: ['N5'],
  },
  notefilePicturePng: {
    payloadField: 12,
  },
  penDigitizerUnits: {
    strokeTimeMsPerUnit: 1,
  },
  penPenTypes: {
    lasso: 4,
    ink: [1, 10, 11, 15, 16],
  },
  penReplayRoute: {
    tapeVersion: 1,
  },
  penPenTonesAndSizes: {
    tones: [0, 157, 201, 254],
    widths: [100, 200, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500, 3000, 4000, 5000],
    defaultWidth: 400,
  },
  pluginApiElementReads: {
    maxConcurrent: 4,
  },
  pluginApiCropEraseElements: {
    frameTolerance: 228,
  },
  pluginApiBatchNoRedraw: {
    redrawCode: 0,
  },
  pluginhostFileSandbox: {
    sharedRoot: '/storage/emulated/0',
    sharedFolder: 'MyStyle',
    exportFolder: 'EXPORT',
    hiddenFolder: '.data/plugin',
    privateHomes: ['/data/data/com.ratta.supernote.pluginhost/files/plugins', '/data/user/0/com.ratta.supernote.pluginhost/files/plugins'],
    stickerCollectionExtension: 'snstk',
    stickerCollectionFolder: 'EXPORT',
    stickerImportFolders: ['Document', 'EXPORT', 'MyStyle', 'Note', 'SCREENSHOT', 'INBOX'],
  },
  pluginhostHostDialogs: {
    questionStyle: false,
  },
  storageSignInDropFolder: {
    folder: '/storage/emulated/0/.data/plugin/inktools-account-sync',
  },
  storageHelperChannel: {
    folder: '/storage/emulated/0/.data/plugin/inktools-probe',
    commandFile: 'command.json',
    answerMark: 'SNPROBE answer',
    unknownId: 'unknown',
    renderFile: 'page.png',
    commandButton: 'Run Command',
  },
  storageSharedFolder: {
    folder: '/storage/emulated/0/.data/plugin/inktools-shared',
    languagesFile: 'my-languages.json',
    foregroundFile: 'foreground.json',
    permissions: ['plugin.permission.FILE:READ', 'plugin.permission.FILE:WRITE'],
  },
  systemScreen: {
    pageWidth: 1920,
    pageHeight: 2560,
    pixelsPerInch: 299,
  },
  todoProvider: {
    authority: 'com.ratta.supernote.task.provider',
    tasksUri: 'content://com.ratta.supernote.task.provider/tasks_table',
    groupsUri: 'content://com.ratta.supernote.task.provider/task_group_table',
  },
  todoApp: {
    package: 'com.ratta.supernote.task',
  },
  todoRowRules: {
    ruleColumns: ['deleted', 'hasSync', 'taskListId'],
    updateIdsPerCall: 200,
    textMax: 255,
  },
} as const;
