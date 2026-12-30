/** The one Settings look every plugin shares (#50, #93): tokens, shared styles, the Button, the Back key
 * (#204), the Needs, Error and Close pattern (#255). The size rule for tests is `@ink-tools/ui-kit/screenBreaks` and the Back key's test
 * support `@ink-tools/ui-kit/backKeyTest`, both kept out of this entry and so out of the bundle. */
export {metrics} from './metrics';
export {shared, STATUS_LINES} from './styles';
export {Button, BUTTON_KINDS, buttonId} from './Button';
export type {ButtonKind, ButtonProps} from './Button';
export {createWorking, WORKING_TEXT, WORKING_TIMEOUT_MS} from './working';
// The one native toast for a passing result (#775).
export {pluginName, setPluginName, showToast} from './toast';
export type {HeldState, Working, WorkingPorts, WorkingRun} from './working';
export {useWorking, WorkingStrip} from './WorkingStrip';
// A long task's step and count, with a bar when the count has a total (#675).
export {ProgressBar, ProgressSlot, shareDone} from './ProgressBar';
export type {ProgressBarProps} from './ProgressBar';
export {useArmOnRoot, useBackKey} from './backKey';
export {CLOSE_TEXT, closeThen, numberedSteps, RETRY_TEXT} from './problem';
export type {Fix, Problem} from './problem';
export {ErrorView, LoadingView, Needs} from './ProblemView';
export {SOLVED_VIEW_ID, SolvedView} from './SolvedView';
// The native controls (#273), one component each.
export {TitleBar} from './TitleBar';
export type {BarAction, TitleBarProps} from './TitleBar';
export {NavList} from './NavList';
// Each Settings menu item's icon, in the native outline style (#773).
export {NAV_ICON_NAMES, NavIcon, navIconId} from './NavIcon';
export type {NavIconName} from './NavIcon';
export {PopupAction, PopupGrid, ToolPopup, useAnchor} from './ToolPopup';
export type {Anchor, PopupChoice, ToolPopupProps} from './ToolPopup';
export {Tabs} from './Tabs';
export type {TabItem, TabsProps} from './Tabs';
// An editor's tabs: equal segments in one rounded outline, the open one black (#719).
export {SEGMENTED_TABS_ID, SegmentedTabs} from './SegmentedTabs';
export type {SegmentedTabsProps} from './SegmentedTabs';
// An editor's Revert, Undo and Redo as one group on the tab row (#719).
export {HISTORY_PILL_ID, HistoryPill} from './HistoryPill';
export type {HistoryPillProps} from './HistoryPill';
// An editor's options: a picture over a short label, one size, in a centred row (#719).
export {OPTION_CARD_ID, OPTION_GRID_ID, OptionCard, OptionGrid} from './OptionCard';
export type {OptionCardProps, OptionGridProps} from './OptionCard';
// A view's one status line after every action, its room kept (#719).
export {STATUS_LINE_ID, StatusLine} from './StatusLine';
export type {StatusLineProps} from './StatusLine';
export type {NavItem, NavListProps} from './NavList';
export {BANNER_ID, forgetOpenSections, GROWS_ID, MIN_SPLIT_WIDTH, SECTION_PANE_ID, SECTIONS_PANE_ID, SETTINGS_ID, SplitSettings} from './SplitSettings';
export type {SettingsSection, SettingsSubPage, SplitSettingsProps} from './SplitSettings';
export {ListRow} from './ListRow';
// A module's own row: its switch, status line and thin progress bar, one fixed height (#774).
export {MODULE_BAR_ID, MODULE_ROW_ID, ModuleRow} from './ModuleRow';
export type {ModuleRowProps} from './ModuleRow';
export {ADD_LANGUAGE_TEXT, movedUp, myLanguagesCheck, MY_LANGUAGES_TEXT, useMyLanguagesSection} from './MyLanguages';
export type {MyLanguagesDeps} from './MyLanguages';
// The space a plugin keeps, and the one action that frees what can be rebuilt (#645).
export {sizeText, StorageGroup, useStorageGroup, useStorageSection} from './StorageGroup';
export {STORAGE_FREED_PLACES, STORAGE_KEPT_PLACES} from './controlsCopy';
export type {StorageFree, StorageGroupProps, StorageSection, StorageMeasure, StoragePlaceLabel, StorageShownItem} from './StorageGroup';
// About and, behind its one switch, the Developer Tools section that ends every plugin's Settings (#766).
export {ABOUT_KEY, DEVELOPER_KEY, LOGS_KEY, useDeveloperTools} from './DeveloperTools';
export type {DeveloperToolsPort, DeveloperToolsProps, DeveloperToolsState} from './DeveloperTools';
export {DEVELOPER_TEXT} from './controlsCopy';
// «Report a Bug» on every plugin's Settings, opening the prefilled bug form (#659).
export {REPORT_REPOSITORY, REPORT_SHORT_URL, REPORT_TEXT, ReportBugGroup, ReportBugRow, reportBugUrl} from './ReportBugRow';
export type {ReportBugRowProps} from './ReportBugRow';
export type {ListRowProps} from './ListRow';
export {Switch} from './Switch';
export type {SwitchProps} from './Switch';
export {RADIO_RING_ID, Radio} from './Radio';
export type {RadioProps} from './Radio';
// A caption is drawn only by RowGroup, so no screen sets one apart from its rows (#275).
export {CheckMark, Chevron} from './marks';
export {SearchField} from './SearchField';
// The sheet's missing components (#287): the native lines, the plain field, an inline notice and an empty list.
export {Divider, DIVIDER_IDS} from './Divider';
export type {DividerKind, DividerProps} from './Divider';
export {TEXT_FIELD_ID, TextField} from './TextField';
export type {TextFieldProps} from './TextField';
export {NOTICE_ID, Notice} from './Notice';
export type {NoticeProps} from './Notice';
export {EMPTY_STATE_ID, EmptyState} from './EmptyState';
export type {EmptyStateProps} from './EmptyState';
export type {SearchFieldProps} from './SearchField';
export {Pager} from './Pager';
export type {PagerProps} from './Pager';
// A list of same-family rows pages, never scrolls (#548); a picture shows centred in its frame (#576).
export {PAGED_LIST_ID, PagedColumn, PagedList} from './PagedList';
export type {PagedColumnProps, PagedListProps} from './PagedList';
export {MEDIA_FRAME_ID, MEDIA_ID, MediaFrame, TopMediaFrame} from './MediaFrame';
// The one frame of a Settings preview, and a sample task in it (#776).
export {PREVIEW_FRAME_ID, PreviewFrame, TaskPreview} from './PreviewFrame';
export type {PreviewFrameProps} from './PreviewFrame';
export {PREVIEW_TEXT} from './controlsCopy';
export type {MediaFrameProps} from './MediaFrame';
export {IconButton} from './IconButton';
// The one box for raw text: code, JSON and logs (#405).
export {CODE_BLOCK_ID, CodeBlock, copyToClipboard} from './CodeBlock';
export type {CodeBlockProps} from './CodeBlock';
// The two setting shapes built from them (#274).
export {ActionRow, ChoiceList, ConfirmedRow, RADIO_LIST_ID, RowGroup, SwitchGroup, SwitchRow} from './SettingRows';
export type {ActionRowProps, Choice, ChoiceListProps, ConfirmAsk, ConfirmedRowProps, RowGroupProps, SwitchRowProps} from './SettingRows';
export type {IconButtonProps, IconKind} from './IconButton';
export type {ErrorViewProps, NeedsProps} from './ProblemView';
export type {SolvedViewProps} from './SolvedView';
export {FIRMWARE_REASON, firmwareProblem, holdFirmwareNotice} from './firmwareProblem';
export {
  accountNeed,
  appNeed,
  checkNeeds,
  clockNeed,
  deviceCheckNeed,
  freeSpaceNeed,
  helperNeed,
  hiddenNeeds,
  internetNeed,
  knownFailureLine,
  permissionNeed,
  permissionsNeed,
} from './requirements';
export type {HelperState, Need, NeedKind, NeedResult, NeedState} from './requirements';
export {NEEDS_COPY, notRunningLine} from './requirementsCopy';
