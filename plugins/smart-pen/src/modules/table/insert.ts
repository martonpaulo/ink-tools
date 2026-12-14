/**
 * Inserts a table of lines on the open page (#876): one open `GEO_polygon` from ink-core's
 * `tableOutline`, drawn with the current pen and selected after the insert, so the owner moves or
 * resizes it with the lasso at once. Every SDK call goes through the host, sn-adapter on the tablet.
 */
import {tableBox, tableOutline} from '@ink-tools/ink-core';
import type {PenInfo, Result, Size} from '@ink-tools/sn-adapter/official';
import {polylineGeometry} from '../shapes/geometry';
import {copy} from './copy';

export type TableHost = {
  getCurrentFilePath(): Promise<Result<string>>;
  getCurrentPageNum(): Promise<Result<number>>;
  getPageSize(notePath: string, page: number): Promise<Result<Size>>;
  getPenInfo(): Promise<Result<PenInfo>>;
  insertGeometry(geometry: object): Promise<Result<boolean>>;
  /** Asks for file read and write once, with `ask` as the reason; false when the person refused. */
  ensureAccess(ask: string): Promise<boolean>;
  log(line: string): void;
};

/** The pen when the current one cannot be read: black at the thinnest width, as Smart Shapes falls back. */
const FALLBACK_PEN = {type: 0, color: 0, width: 0};

/**
 * Why the insert failed, in words for the Error state; null once the table is on the page. A
 * failed host call shows a fixed reason, and its own message goes to the log.
 */
export async function insertTable(host: TableHost, rows: number, columns: number): Promise<string | null> {
  if (!(await host.ensureAccess(copy['toast.permission']))) {
    return copy['error.permission'];
  }
  const failed = (what: string, message: string) => {
    host.log(`table: ${what} failed: ${message}`);
    return copy['error.page'];
  };
  const path = await host.getCurrentFilePath();
  if (!path.ok) {
    return failed('file path', path.message);
  }
  const page = await host.getCurrentPageNum();
  if (!page.ok) {
    return failed('page number', page.message);
  }
  const size = await host.getPageSize(path.value, page.value);
  if (!size.ok) {
    return failed('page size', size.message);
  }
  const pen = await host.getPenInfo();
  if (!pen.ok) {
    host.log(`table: pen read failed, the default pen draws it: ${pen.message}`);
  }
  const points = tableOutline(rows, columns, tableBox(rows, size.value));
  const inserted = await host.insertGeometry(polylineGeometry(points, pen.ok ? pen.value : FALLBACK_PEN, true));
  if (!inserted.ok || !inserted.value) {
    host.log(`table: insert failed: ${inserted.ok ? 'the tablet answered false' : inserted.message}`);
    return copy['error.refused'];
  }
  host.log(`table: ${rows} x ${columns} inserted`);
  return null;
}
