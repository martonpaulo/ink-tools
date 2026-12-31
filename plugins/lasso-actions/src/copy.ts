import {closeThen} from '@ink-tools/ui-kit/problem';
import {Direction, directionLabel} from '@ink-tools/ink-core';
import {CANCEL_TEXT, DOWNLOAD_LABEL, GENERAL_TEXT, stoppedText, SHARED_FILES_LABEL, SHARED_PACKS_LABEL, STORAGE_CAPTION} from '@ink-tools/ui-kit/controlsCopy';

/** Where the tablet sets the plugin's permissions (`docs/supernote.md` › Plugins); a no-break space before each «>» keeps it off a line's start. */
const PERMISSIONS_PLACE = 'Settings\u00A0> Apps\u00A0> Plugins\u00A0> Lasso Actions\u00A0> Permissions';

/** Every user-facing string of Lookup. English only; never inline in components (#93). */
export const copy = {
  /** Where the tablet sets the plugin's permissions, in a status line (#866). */
  'needs.place': PERMISSIONS_PLACE,
  title: 'Lasso Actions',
  /** The module switches (#306). */
  'settings.modules': 'Modules',
  /** The two-pane Settings' sections around the modules' own (#705). */
  'settings.general': GENERAL_TEXT,
  'settings.storage': STORAGE_CAPTION,
  /** The section that lists the language packs one can download (#728). */
  'settings.packs': SHARED_PACKS_LABEL,
  'module.lookup': 'Lookup',
  'module.lookupNote':
    'Lasso a handwritten word and insert an image, a definition, a summary or a translation for it.',
  'module.headings': 'Headings',
  'module.headingsNote':
    'Lasso a handwritten line, press Make Heading… and choose a level from 1 to 4, as typed text or ink. The heading moves to the left margin.',
  'module.merge': 'Merge',
  'module.mergeNote':
    'Lasso handwriting, shapes, text boxes and pictures and make them one picture in the same place.',
  'module.imageEditing': 'Image Editing',
  'module.imageEditingNote':
    'Lasso an image, press Image Editing… and crop it, erase part of it or give it a style that shows well on the screen.',
  /** Merge's lasso button and its messages (#712). */
  'button.merge': 'Merge Into Picture',
  'permission.merge':
    'Lasso Actions writes the merged picture in its own folder before it goes on your page.',
  'merge.action': 'Merge',
  /** The host's confirm dialog's Cancel, as Merge's question asks it. */
  'button.cancel': CANCEL_TEXT,
  'merge.lostQuestion': (kinds: readonly ('title' | 'link' | 'digest')[]) =>
    `The selection holds ${kinds
      .map(kind => ({title: 'a heading', link: 'a link', digest: 'a digest'})[kind])
      .join(' and ')}. In the picture it stops working as one. Merge anyway?`,
  'merge.done': 'Merged into one picture.',
  'merge.doneShifted': 'Merged into one picture, moved to stay on the page.',
  'merge.failed': 'The selection was not merged.',
  'merge.empty': 'nothing is selected',
  'merge.unnumbered': 'the tablet did not give the number of each element',
  'merge.tooLarge': 'the selection is larger than the page',
  /** A merge that another action asked for found more or fewer elements than it wrote (#877). */
  'merge.otherElements': (want: number, got: number) =>
    `the lasso took ${got} ${got === 1 ? 'element' : 'elements'}, not the ${want} it should merge`,
  /** «Restyle…» (#877): its lasso row, which opens the Restyle panel (#666), and the panel's words. */
  'button.restyle': 'Restyle…',
  'module.restyle': 'Restyle',
  'module.restyleNote':
    'Lasso a drawing, press Restyle… and choose its gray and line width with the note in view. Several elements become one picture.',
  'permission.restyle': 'Lasso Actions changes the gray and the line width of what you lasso in your note.',
  'permission.restyleDelete':
    'Lasso Actions removes the copies of your pictures the tablet leaves behind after a restyle.',
  'restyle.gray': 'Gray',
  'restyle.width': 'Line Width',
  'restyle.tone.black': 'Black',
  'restyle.tone.darkGray': 'Dark Gray',
  'restyle.tone.lightGray': 'Light Gray',
  'restyle.tone.white': 'White',
  /** A width in page pixels, short enough for a cell; the screen reader hears `restyle.widthSpoken`. */
  'restyle.widthLabel': (hundredths: number) => `${hundredths / 100}`,
  'restyle.widthSpoken': (hundredths: number) => `Line width ${hundredths / 100} pixels`,
  'restyle.mixedGray': 'The strokes have different grays. Choose one for all of them.',
  'restyle.mixedWidth': 'The strokes have different widths. Choose one for all of them.',
  'restyle.merges': (count: number) => `The ${count} elements become one picture in the same place.`,
  'restyle.keeps': 'The element keeps its place.',
  'restyle.apply': 'Restyle',
  'restyle.unchanged': 'Choose a gray or a line width to change.',
  'restyle.done': 'Restyled.',
  'restyle.doneMerged': 'Restyled and merged into one picture.',
  'restyle.doneShifted': 'Restyled and merged into one picture, moved to stay on the page.',
  'restyle.failed': 'The selection was not restyled.',
  'restyle.notMerged': 'The selection was restyled, but it was not merged into one picture.',
  'restyle.noLasso': 'Lasso a drawing first, then press Restyle…',
  'restyle.lassoLost': 'The lasso was lost. Lasso the drawing again and press Restyle…',
  'restyle.noPen': 'the selection holds no strokes or shapes, the only elements with a gray and a line width',
  'restyle.lostQuestion': (kinds: readonly ('title' | 'link' | 'digest')[]) =>
    `The selection holds ${kinds
      .map(kind => ({title: 'a heading', link: 'a link', digest: 'a digest'})[kind])
      .join(' and ')}. In the merged picture it stops working as one. Restyle anyway?`,
  /** «Undo Merge» (#712): the last merge's picture becomes its original elements again. */
  'button.undoMerge': 'Undo Merge',
  'permission.mergeDelete':
    'Lasso Actions removes the copies of your pictures the tablet leaves behind after a merge.',
  'merge.undone': 'The merge is undone.',
  'merge.undoNothing': 'There is no merge to undo.',
  'merge.undoElsewhere': 'The last merge is on another page.',
  'merge.undoNotLassoed': 'Lasso the merged picture, then press Undo Merge.',
  'merge.undoFailed': 'The merge was not undone.',
  'merge.undoNoCopy': 'the tablet kept no copy of a merged picture',
  /** «Break Apart» (#848, owner 2026-12-13): the one name of the button, its module in Settings and the docs. */
  'button.breakApart': 'Break Apart',
  'button.undoBreakApart': 'Undo Break Apart',
  'module.breakApartNote':
    'Lasso a picture, a merged picture or a text box and break it into parts you can erase and move, in the same place.',
  'permission.breakApart':
    'Lasso Actions reads a lassoed picture from its own folder to draw it as strokes.',
  'permission.breakApartDelete':
    'Lasso Actions removes the copies of your pictures the tablet leaves behind after Break Apart.',
  'breakApart.lostQuestion': (kinds: readonly ('title' | 'link' | 'digest')[]) =>
    `The selection has ${kinds
      .map(kind => ({title: 'a heading', link: 'a link', digest: 'a digest'})[kind])
      .join(' and ')}. Its strokes do not keep it. Break apart anyway?`,
  'breakApart.done': (parts: number) => `Broken apart into ${parts} ${parts === 1 ? 'part' : 'parts'}.`,
  'breakApart.parts': 'The selection is already strokes and shapes, each one editable.',
  'breakApart.failed': 'The selection was not broken apart.',
  'breakApart.undone': 'Break Apart is undone.',
  'breakApart.undoFailed': 'Break Apart was not undone.',
  /** «Break Apart»'s refusals and undo when it turns pictures and text boxes into strokes (#711, #848). */
  'breakApart.nothing': 'the selection holds no picture or text box',
  'breakApart.noInk': 'the selection has no lines to draw as strokes',
  'breakApart.tooDetailed': 'the picture has too many lines to draw as strokes',
  'breakApart.unreadText': 'the tablet did not give the text box\'s text, size or place',
  'breakApart.missingGlyph': (char: string) => `the handwriting font cannot draw «${char}»`,
  'breakApart.undoNothing': 'There is nothing broken apart to undo.',
  'breakApart.undoElsewhere': 'The last Break Apart is on another page.',
  'breakApart.undoNotLassoed': 'Lasso the parts Break Apart made, then press Undo Break Apart.',
  'breakApart.undoNoCopy': 'the tablet kept no copy of a converted picture',
  /** «Heading 1» to «Heading 4», the Headings screen's levels (#304, #820). */
  'button.heading': (level: number) => `Heading ${level}`,
  /** Headings' one lasso row (#820): a verb and a noun, «…» as it opens the Headings screen (#666). */
  'button.headings': 'Make Heading…',
  'permission.heading':
    'Lasso Actions makes the lassoed line a heading in your note.',
  /** Toasts of a Headings press (#252). */
  'heading.noLasso': 'Lasso a handwritten line first, then press Make Heading…',
  'heading.lassoLost': 'The lasso was lost. Lasso the line again and press Make Heading…',
  'heading.failed': 'The heading could not be made.',
  /** The Error state's reason under a failed heading (#256); the details go to the log. */
  'heading.failedReason': closeThen('lasso the line and make the heading again.'),
  'heading.notMoved':
    'The heading was made, but it could not be moved to the margin.',
  /** A typed heading's failures (#755): no words read, handwriting removed, text not titled. */
  'heading.noText': 'No words were read in the lassoed handwriting.',
  'heading.noTextReason': closeThen('write the line again more clearly, lasso it and make the heading again.'),
  'heading.notWritten': 'The heading text could not be written.',
  'heading.notWrittenReason': 'The handwriting was removed: press Undo on the tablet to bring it back.',
  'heading.notTitled': 'The text was written, but it could not be made a heading.',
  /** The Headings screen (#820): «Typed Text» or «Ink», then a level. */
  'heading.typed': 'Typed Text',
  'heading.ink': 'Ink',
  'heading.textBox': 'The lasso holds a text box, so the heading stays typed text.',
  'heading.level': 'Level',
  /** The picture modes' lasso buttons and «Choose Image» (#156, #295). */
  'button.sticker': 'Insert Sticker',
  /** The lasso button, whose press opens the Choose Image view, so it ends with «…» (#666). */
  'button.choose': 'Choose Image…',
  'button.define': 'Insert Definition',
  /** A 3-sentence bio or topic summary from Wikipedia (#114). */
  'button.summary': 'Insert Summary',
  'permission.summary':
    'Lasso Actions reads a short summary of the word from Wikipedia.',
  /** Written on the note below the word: a term with no article is never guessed (#114). */
  'summary.none': (word: string) => `${word}: no summary found`,
  'summary.failed': (word: string) => `${word}: Wikipedia could not be reached`,
  'summary.insert': 'The summary could not be inserted on the page.',
  /** The box's last line: Wikipedia's text is CC BY-SA, so it names its source. */
  'summary.source': '(Wikipedia)',
  /** One button per direction (#174), by its languages' names (D102 A, #529): «Translate Español → Português». */
  'button.translate': (direction: Direction) =>
    `Translate ${directionLabel(direction)}`,
  /** Pages of Settings › Lookup, so the list of sections fits the Nomad (#715, #738). */
  'settings.translate': 'Translation',
  /** The directions follow My Languages (#726): why some, or all, are not shown. */
  'settings.listedDirections':
    'Only directions between two languages in My Languages show here.',
  'settings.noDirections':
    'No direction shows: add both languages of a pair, such as Español and Português, to My Languages.',
  /** The value of the row that opens Translation when no direction shows (#717). */
  'settings.noDirectionsValue': 'None',
  /** The picture options left in Settings (owner's presets, #105): the sources and Data Saver (#275, #715). */
  'settings.sources': 'Image Search',
  /** Headings' size choice (owner D90). */
  'settings.headingSize': 'Heading Size',
  'settings.headingOwn': 'Own Size',
  'settings.headingFull': 'Full Width',
  'settings.headingSizeHint': 'Full Width makes the typed heading as wide as the writing area.',
  'settings.dataSaver': 'Data Saver',
  'settings.dataSaverHint': 'Fewer and smaller images per search.',
  /** Where the inserted pictures are kept, and why (#23, owner D13 B). */
  'settings.pictures': 'Saved Images',
  'settings.picturesHint':
    'Lasso Actions keeps each image it inserted in its own plugin folder, so it can insert it again without a download. Supernote file sync does not read that folder: each file in a synced folder adds about 0.14 s to every file sync.',
  /** The places of the Storage group (#645). */
  'storage.settings': 'Settings',
  'storage.stickers': 'Stickers',
  'storage.downloads': 'Downloads',
  'storage.thumbnails': 'Thumbnails',
  'storage.searchCache': 'Search Cache',
  'storage.requests': 'Developer Tool Requests',
  /** The shared folder, item by item, which every Ink Tools plugin reads (#645). */
  'storage.packs': SHARED_PACKS_LABEL,
  'storage.shared': SHARED_FILES_LABEL,
  /** What Free removes and how it comes back (#645): the saved images come back only by a download. */
  'storage.removed':
    'Saved images and thumbnails are downloaded again when you insert them. Image previews are made again when needed. Saved edit input is deleted.',
  /** Files earlier versions left in synced folders, with the way out (#23). */
  'settings.oldFiles': (
    folders: readonly {folder: string; files: number | null}[],
  ) =>
    `Earlier versions left files in synced folders: ${folders
      .map(({folder, files}) =>
        files === null
          ? `${folder} (cannot be read)`
          : `${folder} (${files} files)`,
      )
      .join(
        ', ',
      )}. Each file adds about 0.14 s to every Supernote file sync. Delete these folders with the File Manager.`,
  'source.openclipart': 'Openclipart',
  'source.commons': 'Wikimedia Commons',
  'source.wikidata': 'Wikidata',
  'source.openmoji': 'OpenMoji',
  'permission.internet':
    'Lasso Actions looks words up in an online dictionary, Wiktionary.',
  'permission.translate':
    'Lasso Actions translates words with online dictionaries, Wiktionary and Apertium.',
  'permission.files': 'Lasso Actions reads the word you lasso on the page.',
  'permission.write': 'Lasso Actions puts each image in your note.',
  'permission.pictures':
    'Lasso Actions searches Wikimedia Commons, Openclipart and OpenMoji for the word you lasso.',
  /** Written on the note below the word: a word with no definition is never guessed (#115). */
  'definition.none': (word: string) => `${word}: no definition found`,
  'definition.failed': (word: string) =>
    `${word}: the dictionary could not be reached`,
  /**
   * The Needs state of a definition press that found nothing while a language had no pack (#830):
   * the reason, then the download step in Settings' Language Packs, one per language.
   */
  'definition.noPack.what': (word: string) => `No definition of ${word} was found.`,
  'definition.noPack.reason': (languages: string) =>
    `Lookup defines words offline from the language pack of each language. No pack of ${languages} is installed.`,
  'definition.noPack.open': `Open Lasso Actions Settings\u00A0> ${SHARED_PACKS_LABEL}.`,
  'definition.noPack.download': (language: string) => `Tap ${DOWNLOAD_LABEL} beside ${language}.`,
  'definition.noPack.again': (button: string) => `Lasso the word and tap ${button} again.`,
  /** Written on the note below the word when a picture press inserts nothing (#111). */
  'picture.failed': (word: string, why: string) => `${word}: ${why}`,
  'error.place': 'There is no room below the lassoed word.',
  /** Written on the note below the selection: no word was recognized in it (#166). */
  'error.unreadable': 'The handwriting could not be read.',
  /** The Error state of a pasted selection with no place on the page yet (#165, #428). */
  'error.unplacedWhat': 'The selection has no place on the page yet.',
  /** The Error state of a word that sits under the note's page bar (#577). */
  'error.underBarWhat': 'This word sits under the page bar.',
  'error.underBar': 'Write it higher on the page, then press again.',
  'error.unplaced':
    'Put the selection down on the page first, then press again.',
  /** The Error state's reason when «Choose picture» read no word (#166, #428). */
  'error.unreadableReason': closeThen('lasso the handwritten word and press again.'),
  'error.insert': 'The definition could not be inserted on the page.',
  /** Toasts that replace the «Loading…» strip (#103). */
  'working.failed': stoppedText('Lasso Actions'),
  'working.timeout': 'Lasso Actions is still working.',
  /** A toast after an insert that touches other ink, which a lasso would take with it (#168). */
  'picture.unselected':
    'The image touches your writing, so it is not selected.',
  /** A toast after «Insert Sticker» put a picture in: its drawing has no lines to draw (#35). */
  'sticker.pictureDrawing':
    'This drawing is made of images, not lines, so it went in as an image.',
  /** Written on the note below the word: a word with no translation is never guessed (#158). */
  'translation.none': (word: string) => `${word}: no translation found`,
  'translation.failed': (word: string) =>
    `${word}: the dictionaries could not be reached`,
  'translation.insert': 'The translation could not be inserted on the page.',
  /** «Choose Image»'s screen (#156). */
  'choose.title': (word: string) => `Images for «${word}»`,
  'choose.illustration': 'Illustrations',
  'choose.photo': 'Photos',
  'choose.search': 'Search images',
  /** The button beside the field, so an edited search always runs (#673). */
  'choose.searchButton': 'Search',
  /** An empty list names the words searched, which may be edited (#673). */
  'choose.empty.illustration': (query: string) =>
    `No illustration found for «${query}». Change the words or try Photos.`,
  'choose.empty.photo': (query: string) => `No photo found for «${query}». Change the words or try Illustrations.`,
  'choose.inserting': 'Putting the image in your note.',
  'choose.tile': (title: string, source: string) => `${title}, from ${source}`,
  'choose.noWord': 'Lasso a handwritten word first, then press Choose Image.',
  /** The Needs state of a press whose permission the host does not grant now (#256). */
  'needs.permission': 'Lasso Actions needs a permission',
  'needs.allow': 'Allow',
} as const;

/**
 * The sentences a picture press can end with (#111, #142): the keys picture-search's insert tier
 * names, each written on the note below the word. `search.empty` is the mode's own.
 */
const pictureFailures = {
  'search.running': 'Searching.',
  'search.corrected': 'Showing results for {query}.',
  'search.stale': 'The sources did not answer. An earlier search was used.',
  'error.sourceDown': 'An image source did not answer.',
  'error.offline': 'no internet connection.',
  'error.sourcesDown':
    'the image sources did not answer. Try again in a minute.',
  'error.permission.internet':
    'Lasso Actions needs Network Access to search images.',
  'error.permission.files':
    'Lasso Actions needs Read Files and Modify Files to save images.',
  'error.permission.settings':
    `To allow it, open ${PERMISSIONS_PLACE}.`,
  'error.save':
    'the image could not be saved. Free some space and try again.',
  'error.downloadOffline':
    'the internet stopped while getting the image. Try again when you are online.',
  'error.download': 'the image could not be downloaded. Try again.',
  'error.emptyLasso': 'there is no handwriting in the lasso.',
  'error.recognition': 'the word could not be read.',
  'error.placeSlow':
    'the image may still appear. Check the page before you try again.',
  'error.place': 'the image could not be put in the note.',
  'error.unexpected': 'something went wrong. Try again.',
} as const;

export const pictureCopy = {
  illustration: {...pictureFailures, 'search.empty': 'no illustration found.'},
  photo: {...pictureFailures, 'search.empty': 'no photo found.'},
} as const;

/**
 * The language pack download's copy (#503): the size shown before any byte is fetched, the metered
 * warning, and each missing requirement with the one step that fixes it.
 */
export const packCopy = {
  ask: (language: string, size: string) => `Language ${language}: words and dictionary, ${size}. Download?`,
  askUpdate: (language: string, size: string, version: string) =>
    `A new version of the ${language} language pack: ${size}, replacing version ${version}. Download?`,
  metered: 'You are on a metered network, such as a phone hotspot, so this download may cost you data.',
  'button.download': DOWNLOAD_LABEL,
  'button.cancel': CANCEL_TEXT,
  /** The Language Packs section's rows and states (#728). */
  caption: 'Words and dictionaries for Lookup, kept in the shared folder, so every Ink Tools tool reads them.',
  loading: 'Reading the list of language packs…',
  empty: 'No language pack can be downloaded yet.',
  downloading: 'Downloading…',
  installed: (version: string, size: string) => `Installed, version ${version}. ${size}`,
  update: (version: string, size: string) => `Version ${version} installed. New version: ${size}`,
  'needs.what': 'The language pack cannot be downloaded now.',
  'needs.network': 'The tablet has no network.',
  'needs.networkFix': 'Turn on Wi-Fi in the tablet Settings, then try again.',
  'needs.sharedFolder': 'Lasso Actions has no permission to keep files on the tablet.',
  'needs.sharedFolderFix': 'Allow Lasso Actions to read and write files, then try again.',
  'needs.freeSpace': 'The tablet has not enough free space for this pack.',
  'needs.freeSpaceFix': (size: string) => `Free at least ${size} on the tablet, then try again.`,
  'error.what': 'The language pack was not installed.',
  'error.hash': 'The downloaded pack did not match its check, so it was deleted. Try again.',
  'error.size': 'The downloaded pack has the wrong size, so it was deleted. Try again.',
  'error.tooLarge': 'The pack is larger than Ink Tools allows.',
  'error.catalog': 'The list of language packs could not be read. Try again later.',
  'error.notInstalled': 'This language pack is not installed.',
  'error.host': 'The pack could not be downloaded or saved. Try again.',
} as const;
