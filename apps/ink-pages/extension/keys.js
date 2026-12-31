// Every key of Ink Pages, in one table (#910): the handlers of page.js, undo.js and the menus ask `pressed`, the menus
// show `keysShown`, and Help lists the same rows, so a key that changes here changes everywhere. No page: Node reads it
// too, for the site's help. `keys.test.mjs` fails on a handler that reads a key of its own.

/** Each command's keys in the form of `aria-keyshortcuts`: a space between two ways, `+` inside one, `Space` for the bar. */
export const KEYS = Object.freeze({
  help: 'F1 ?',
  settings: 'Control+, Meta+,',
  open: 'Control+O Meta+O',
  print: 'Control+P Meta+P',
  find: 'Control+F Meta+F',
  nextResult: 'Enter',
  previousResult: 'Shift+Enter',
  nextPage: 'PageDown Space ArrowRight',
  previousPage: 'PageUp Shift+Space ArrowLeft',
  firstPage: 'Home',
  lastPage: 'End',
  nextItem: 'ArrowDown',
  previousItem: 'ArrowUp',
  firstItem: 'Home',
  lastItem: 'End',
  toNextPage: 'Shift+ArrowDown',
  toPreviousPage: 'Shift+ArrowUp',
  toFirstPage: 'Shift+Home',
  toLastPage: 'Shift+End',
  narrower: 'ArrowLeft',
  wider: 'ArrowRight',
  menu: 'ContextMenu Shift+F10',
  undo: 'Control+Z Meta+Z',
  redo: 'Control+Shift+Z Meta+Shift+Z Control+Y',
  cut: 'Control+X Meta+X',
  copy: 'Control+C Meta+C',
  delete: 'Delete Backspace',
  moveLeft: 'ArrowLeft Shift+ArrowLeft',
  moveRight: 'ArrowRight Shift+ArrowRight',
  moveUp: 'ArrowUp Shift+ArrowUp',
  moveDown: 'ArrowDown Shift+ArrowDown',
  larger: 'Shift+Alt+ArrowUp Shift+Alt+ArrowRight',
  smaller: 'Shift+Alt+ArrowDown Shift+Alt+ArrowLeft',
  selectAll: 'Control+A Meta+A',
  chooseElement: 'Enter',
  nextElement: 'Tab',
  previousElement: 'Shift+Tab',
  addElement: 'Shift+Enter',
  deselect: 'Escape',
})

/** A keyboard event's four modifiers, by their names in KEYS. */
const MODIFIERS = { Control: 'ctrlKey', Meta: 'metaKey', Shift: 'shiftKey', Alt: 'altKey' }
/** A sign, such as «?» and «,»: Shift may be how a keyboard writes it, so it is no part of the match. */
const isSign = (key) => key.length === 1 && !/\p{L}/u.test(key)

/** One shortcut as its modifiers and its key. */
const parts = (shortcut) => {
  const names = shortcut.split('+')
  return { held: names.slice(0, -1), key: names.at(-1) }
}

/** Whether `event` is one of the keys of `name`, with exactly its modifiers, whatever the case of a letter. */
export function pressed(event, name) {
  const key = event.key === ' ' ? 'Space' : event.key
  return KEYS[name].split(' ').some((shortcut) => {
    const wanted = parts(shortcut)
    return wanted.key.toLowerCase() === key?.toLowerCase() && Object.entries(MODIFIERS).every(([modifier, state]) =>
      event[state] === wanted.held.includes(modifier) || (modifier === 'Shift' && isSign(wanted.key)))
  })
}

/** The first of `names` whose key `event` is, or null. */
export const pressedOf = (event, names) => names.find((name) => pressed(event, name)) ?? null

/** What a Mac and any other computer call a key; one not here shows its own name. */
const NAMES = {
  mac: { Control: '⌃', Meta: '⌘', Shift: '⇧', Alt: '⌥', Backspace: '⌫', Enter: '↩' },
  other: { Control: 'Ctrl', Delete: 'Del' },
  both: {
    ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', PageDown: 'Page Down', PageUp: 'Page Up', ContextMenu: 'Menu',
  },
}

/**
 * The keys of `name` as a person reads them, on a Mac or elsewhere, the main one first: «⌘X» or «Ctrl+X». A way that
 * needs a key the computer does not have (Command, or the menu key and Delete of a Mac) is left out.
 */
export function keysShown(name, mac) {
  const absent = mac ? ['Control', 'ContextMenu', 'Delete'] : ['Meta', 'Backspace']
  const ways = KEYS[name].split(' ').filter((shortcut) => !shortcut.split('+').some((part) => absent.includes(part)))
  return ways.map((shortcut) => {
    const { held, key } = parts(shortcut)
    const named = [...(mac ? held.toSorted((one, other) => MAC_ORDER.indexOf(one) - MAC_ORDER.indexOf(other)) : held), key]
      .map((part) => NAMES[mac ? 'mac' : 'other'][part] ?? NAMES.both[part] ?? part)
    return named.join(mac ? '' : '+')
  })
}
/** Apple's order of the modifiers in a menu. */
const MAC_ORDER = ['Control', 'Alt', 'Shift', 'Meta']
