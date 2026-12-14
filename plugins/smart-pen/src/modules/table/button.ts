/**
 * The Table module's one sidebar button (#876), NOTE only: «Insert Table…» opens the Table view.
 * Registered while the module is on, removed when it is switched off.
 */
import {
  BUTTON_TYPE_SIDEBAR,
  registerButton,
  resultLine,
  SHOW_FULL_VIEW,
  unregisterButton,
} from '@ink-tools/sn-adapter/official';
import {copy} from './copy';

/** Apart from Real-Time Text's 100 and 101, leaving room for that module's next buttons. */
export const TABLE_BUTTON_ID = 110;

export type TableButtonHost = {
  register: typeof registerButton;
  unregister: typeof unregisterButton;
  /** Shows the Table view. */
  open(): void;
  icon: string;
  log(line: string): void;
};

export function tableButton(host: TableButtonHost) {
  return {
    async start(): Promise<void> {
      host.log(
        resultLine(
          'register table',
          await host.register(BUTTON_TYPE_SIDEBAR, ['NOTE'], {
            id: TABLE_BUTTON_ID,
            name: copy['button.insert'],
            icon: host.icon,
            showType: SHOW_FULL_VIEW,
          }),
        ),
      );
    },
    async stop(): Promise<void> {
      host.log(resultLine('unregister table', await host.unregister(TABLE_BUTTON_ID)));
    },
    /**
     * Opens the Table view on this button's press. Always false, as Puzzles' press: a full-view
     * button's press still goes on to the view (device round of 2026-11-27, plugins/puzzles/src/toolbar.ts).
     */
    press(id: number): false {
      if (id === TABLE_BUTTON_ID) {
        host.open();
      }
      return false;
    },
  };
}
