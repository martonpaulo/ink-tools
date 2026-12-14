/** Every user-facing string of Smart Pen's Table module (#876). English only; never inline in components (#93). */
export const copy = {
  /** The sidebar button; it opens the Table view, so it ends with «…» (#666). */
  'button.insert': 'Insert Table…',
  title: 'Insert Table',
  insert: 'Insert',
  'settings.size': 'Size',
  'settings.sizeNote': 'The table is inserted in the middle of the page and selected, so you can move or resize it at once.',
  rows: 'Rows',
  columns: 'Columns',
  less: '−',
  more: '+',
  'less.label': 'Fewer {what}',
  'more.label': 'More {what}',
  'toast.permission': 'Allow Read Files and Modify Files so Smart Pen can insert the table',
  'error.what': 'Could not insert the table',
  'error.refused': 'The tablet refused the table. Try again.',
  'error.permission': 'Smart Pen needs Read Files and Modify Files to insert a table.',
} as const;
