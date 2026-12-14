/**
 * The Table view (#876), opened by the sidebar button «Insert Table…»: the rows and columns, each
 * with − and +, and «Insert» in the title bar, the screen's one action, «Inserting…» while it
 * runs, when − and + take no tap either. A failed insert shows
 * ui-kit's Error state with its reason and Retry; a done insert closes the view, so the selected
 * table is on screen.
 */
import React, {useState} from 'react';
import {View} from 'react-native';
import {ActionRow, ErrorView, RowGroup, shared, TitleBar, useBackKey} from '@ink-tools/ui-kit';
import {TABLE_MAX, TABLE_MIN} from '@ink-tools/ink-core';
import {copy} from './copy';

/** The size the view opens with: the 3 x 4 table of the issue's own check. */
export const DEFAULT_ROWS = 3;
export const DEFAULT_COLUMNS = 4;

export type TableViewProps = {
  /** Inserts the table; the reason it failed, or null once it is on the page. */
  insert(rows: number, columns: number): Promise<string | null>;
  onClose(): void;
};

function CountRow({title, value, busy, onChange}: {title: string; value: number; busy: boolean; onChange(next: number): void}) {
  const what = title.toLowerCase();
  return (
    <ActionRow
      title={title}
      value={String(value)}
      secondAction={{
        label: copy.less,
        accessibilityLabel: copy['less.label'].replace('{what}', what),
        disabled: busy || value <= TABLE_MIN,
        onPress: () => onChange(Math.max(TABLE_MIN, value - 1)),
      }}
      action={{
        label: copy.more,
        accessibilityLabel: copy['more.label'].replace('{what}', what),
        disabled: busy || value >= TABLE_MAX,
        onPress: () => onChange(Math.min(TABLE_MAX, value + 1)),
      }}
    />
  );
}

export function TableView({insert, onClose}: TableViewProps): React.JSX.Element {
  useBackKey(onClose);
  const [rows, setRows] = useState(DEFAULT_ROWS);
  const [columns, setColumns] = useState(DEFAULT_COLUMNS);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    const reason = await insert(rows, columns);
    setBusy(false);
    if (reason === null) {
      onClose();
    } else {
      setFailure(reason);
    }
  };
  if (failure !== null) {
    return (
      <ErrorView
        title={copy.title}
        problem={{what: copy['error.what'], reason: failure}}
        onRetry={() => {
          setFailure(null);
          run().catch(error => setFailure(String(error)));
        }}
        onBack={() => setFailure(null)}
        onClose={onClose}
      />
    );
  }
  return (
    <View style={shared.screen}>
      <TitleBar
        title={copy.title}
        onClose={onClose}
        // While the insert runs the bar shows «Inserting…» and takes no tap, as «Syncing…» does.
        action={busy ? {label: copy.inserting} : {label: copy.insert, onPress: () => run().catch(error => setFailure(String(error)))}}
      />
      <RowGroup caption={copy['settings.size']} note={copy['settings.sizeNote']}>
        <CountRow title={copy.rows} value={rows} busy={busy} onChange={setRows} />
        <CountRow title={copy.columns} value={columns} busy={busy} onChange={setColumns} />
      </RowGroup>
    </View>
  );
}
