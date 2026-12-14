/**
 * The tablet's side of Table (#876): Smart Shapes' device host has every page call the insert needs;
 * the file permissions are asked with Table's own reason.
 */
import {DEVICE as SHAPES_DEVICE, fileAccess} from '../shapes/device';
import type {TableHost} from './insert';

export const DEVICE: TableHost = {
  getCurrentFilePath: SHAPES_DEVICE.getCurrentFilePath,
  getCurrentPageNum: SHAPES_DEVICE.getCurrentPageNum,
  getPageSize: SHAPES_DEVICE.getPageSize,
  getPenInfo: SHAPES_DEVICE.getPenInfo,
  insertGeometry: SHAPES_DEVICE.insertGeometry,
  ensureAccess: ask => fileAccess(ask),
  log: SHAPES_DEVICE.log,
};
