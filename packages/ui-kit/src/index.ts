/** The one Settings look every plugin shares (#50, #93): tokens, shared styles, the Button, the Back key
 * (#204), the Needs, Error and Close pattern (#255). The size rule for tests is `@ink-tools/ui-kit/screenBreaks` and the Back key's test
 * support `@ink-tools/ui-kit/backKeyTest`, both kept out of this entry and so out of the bundle. */
export {metrics} from './metrics';
export {shared, STATUS_LINES} from './styles';
export {Button, BUTTON_KINDS, buttonId} from './Button';
export type {ButtonKind, ButtonProps} from './Button';
export {createWorking, WORKING_TEXT, WORKING_TIMEOUT_MS} from './working';
export type {HeldState, Working, WorkingPorts, WorkingRun} from './working';
export {useWorking, WorkingStrip} from './WorkingStrip';
// A long task's step and count, with a bar when the count has a total (#675).
export {ProgressBar, ProgressSlot, shareDone} from './ProgressBar';
export type {ProgressBarProps} from './ProgressBar';
export {useArmOnRoot, useBackKey} from './backKey';
export {CLOSE_TEXT, closeThen, RETRY_TEXT} from './problem';
export type {Fix, Problem} from './problem';
export {ErrorView, LoadingView, Needs} from './ProblemView';
// The native controls (#273), one component each.
export {TitleBar} from './TitleBar';
export type {BarAction, TitleBarProps} from './TitleBar';
export {NavList} from './NavList';
export {Tabs} from './Tabs';
export type {TabItem, TabsProps} from './Tabs';
export type {NavItem, NavListProps} from './NavList';
export {forgetOpenSections, MIN_SPLIT_WIDTH, SECTION_PANE_ID, SECTIONS_PANE_ID, SETTINGS_ID, SplitSettings} from './SplitSettings';
export type {SettingsSection, SplitSettingsProps} from './SplitSettings';
export {ListRow} from './ListRow';
// The space a plugin keeps, and the one action that frees what can be rebuilt (#645).
export {sizeText, StorageGroup, useStorageGroup} from './StorageGroup';
export type {StorageFree, StorageGroupProps, StorageMeasure, StoragePlaceLabel, StorageShownItem} from './StorageGroup';
// «Report a bug» on every plugin's Settings, opening the prefilled bug form (#659).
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
export type {SearchFieldProps} from './SearchField';
export {Pager} from './Pager';
export type {PagerProps} from './Pager';
// A list of same-family rows pages, never scrolls (#548); a picture shows centred in its frame (#576).
export {PAGED_LIST_ID, PagedColumn, PagedList} from './PagedList';
export type {PagedColumnProps, PagedListProps} from './PagedList';
export {MEDIA_FRAME_ID, MEDIA_ID, MediaFrame} from './MediaFrame';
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
export {FIRMWARE_REASON, firmwareProblem, holdFirmwareNotice} from './firmwareProblem';
