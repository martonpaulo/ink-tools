/**
 * The iPhone Shortcut «Send to Supernote» (#49): its plist source shows it in the Share Sheet for
 * every kind the receiver takes (#752), converts an image to JPEG (iPhone photos are HEIC, which
 * the note does not take) and shares the result, so LocalSend can take it to the tablet. The signed
 * file next to it is the one the owner imports; `shortcuts sign` writes it from this source.
 */
import {readFileSync} from 'fs';
import {join} from 'path';
import capabilities from '../src/capability-table.json';
import type {Taken} from '../src/localsend/protocol';

const DIR = join(__dirname, '..', 'shortcuts');
const SOURCE = readFileSync(join(DIR, 'Send to Supernote.plist'), 'utf8');

/** The `<string>` values right after each `<key>name</key>`, in document order. */
function stringsAfter(key: string): string[] {
  const pattern = new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`, 'g');
  return [...SOURCE.matchAll(pattern)].map(match => match[1]);
}

/** The `<string>` items of the array under `<key>name</key>`. */
function arrayAfter(key: string): string[] {
  const block = new RegExp(`<key>${key}</key>\\s*<array>([\\s\\S]*?)</array>`).exec(SOURCE);
  return block ? [...block[1].matchAll(/<string>([^<]*)<\/string>/g)].map(m => m[1]) : [];
}

/**
 * The Share Sheet input class of each kind the receiver takes (#752). A kind added to `Taken` in
 * `protocol.ts` with no row here fails the type check and the test below. `editor` is Note
 * Editor's own message, which no person shares; `refuse` is no kind.
 */
const INPUT_CLASS: Record<Taken['kind'], string | null> = {
  text: 'WFStringContentItem',
  image: 'WFImageContentItem',
  pdf: 'WFPDFContentItem',
  note: 'WFGenericFileContentItem',
  editor: null,
  refuse: null,
};

/** Every `kind` of the `Taken` union, read from the receiver's source. */
function receiverKinds(): string[] {
  const protocol = readFileSync(
    join(__dirname, '..', 'src', 'localsend', 'protocol.ts'),
    'utf8',
  );
  const union = /export type Taken =([\s\S]*?);\n\n/.exec(protocol);
  return union ? [...union[1].matchAll(/\{kind: '(\w+)'/g)].map(m => m[1]) : [];
}

/** The file extensions the shortcut's type check shares as they are, never as images. */
function sharedAsItIs(extension: string): boolean {
  const [pattern] = stringsAfter('WFMatchTextPattern');
  const multiline = pattern.startsWith('(?m)');
  return new RegExp(pattern.replace('(?m)', ''), multiline ? 'im' : 'i').test(extension);
}

test('the shortcut is offered in the Share Sheet for every kind the receiver takes', () => {
  expect(arrayAfter('WFWorkflowTypes')).toEqual(['ActionExtension']);
  const offered = arrayAfter('WFWorkflowInputContentItemClasses');
  const kinds = receiverKinds();
  expect(kinds).toEqual(expect.arrayContaining(['text', 'image', 'pdf', 'note']));
  const table: Record<string, string | null | undefined> = INPUT_CLASS;
  kinds.forEach(kind => {
    const inputClass = table[kind];
    // A new receiver kind needs its row in INPUT_CLASS and its class in the plist.
    expect([kind, inputClass === undefined]).toEqual([kind, false]);
    if (typeof inputClass === 'string') {
      expect([kind, offered]).toEqual([kind, expect.arrayContaining([inputClass])]);
    }
  });
  // Device Link's capability table sends a whole note to the tablet: a file, by its name.
  const whole = capabilities.capabilities.some(
    row => row.operation === 'sendWholeNote' && row.direction === 'toTablet',
  );
  expect(whole).toBe(offered.includes('WFGenericFileContentItem'));
});

test('a PDF, a note or any other file is shared as it is, before «Get Images from Input»', () => {
  ['pdf', 'PDF', 'note', 'zip', 'pdf\npdf'].forEach(extension =>
    expect([extension, sharedAsItIs(extension)]).toEqual([extension, true]),
  );
  // The image branch still takes a photo, and an input with no extension (a text).
  ['heic', 'HEIC', 'jpg', 'jpeg', 'png', '.png', '', 'heic\njpg'].forEach(extension =>
    expect([extension, sharedAsItIs(extension)]).toEqual([extension, false]),
  );
  expect(stringsAfter('PropertyUserInfo')).toEqual(['WFFileExtensionProperty']);
});

test('an image is converted to JPEG and shared; any other input is shared as it is', () => {
  expect(stringsAfter('WFWorkflowActionIdentifier')).toEqual([
    'is.workflow.actions.text.match',
    'is.workflow.actions.conditional',
    'is.workflow.actions.share',
    'is.workflow.actions.conditional',
    'is.workflow.actions.detect.images',
    'is.workflow.actions.conditional',
    'is.workflow.actions.image.convert',
    'is.workflow.actions.share',
    'is.workflow.actions.conditional',
    'is.workflow.actions.share',
    'is.workflow.actions.conditional',
    'is.workflow.actions.conditional',
  ]);
  expect(stringsAfter('WFImageFormat')).toEqual(['JPEG']);
});

test('every variable names an action output the shortcut defines, and two Ifs own the branches', () => {
  const defined = stringsAfter('UUID');
  const used = stringsAfter('OutputUUID');
  expect(used.length).toBeGreaterThan(0);
  used.forEach(uuid => expect(defined).toContain(uuid));
  const groups = stringsAfter('GroupingIdentifier');
  expect(new Set(groups).size).toBe(2);
  // The type check opens first and closes last: the image branch is nested in its Otherwise.
  expect(groups[0]).toBe(groups[groups.length - 1]);
});

test('the signed shortcut is an Apple Encrypted Archive, as `shortcuts sign` writes it', () => {
  const signed = readFileSync(join(DIR, 'Send to Supernote.shortcut'));
  expect(signed.subarray(0, 4).toString('latin1')).toBe('AEA1');
});
