/**
 * Whether a receive is under way (#49), so the view shows «Ready to receive» instead of Settings
 * and a second tap on «Receive» starts nothing.
 */
import {Relay} from '../native';
import {clearPairing} from './pairingNotice';
import {mayHavePending} from './pending';
import {NoteHost, placePending, ReceiveHeld, receiveOne} from './receive';

export type ReceiveState = 'idle' | 'starting' | 'ready';

let state: ReceiveState = 'idle';
const listeners = new Set<(next: ReceiveState) => void>();

export function receiveState(): ReceiveState {
  return state;
}

/**
 * The tablet's Wi-Fi address while a receive is ready, for Ink Pages in the browser (#493): null until it
 * is read, false when the tablet has none or it could not be read.
 */
export type ReceiveAddress = string | false | null;
let address: ReceiveAddress = null;
const addressListeners = new Set<(next: ReceiveAddress) => void>();

export function receiveAddress(): ReceiveAddress {
  return address;
}

function setAddress(next: ReceiveAddress): void {
  address = next;
  addressListeners.forEach(listener => listener(next));
}

/** Reads the address again, so a view shown after a change of Wi-Fi shows the new one. */
function readAddress(native: Relay): void {
  native.wifiAddress().then(found => {
    if (state === 'ready') {
      setAddress(found.ok && found.value !== null ? found.value : false);
    }
  });
}

/** Calls `listener` on each change of the address; answers the function that stops it. */
export function onReceiveAddress(listener: (next: ReceiveAddress) => void): () => void {
  addressListeners.add(listener);
  return () => {
    addressListeners.delete(listener);
  };
}

function setState(next: ReceiveState): void {
  state = next;
  if (next === 'idle') {
    clearPairing();
    setAddress(null);
  }
  listeners.forEach(listener => listener(next));
}

/**
 * A stop asked for the running receive (#289). A stop that reaches the native receiver before its
 * start is lost, since the start clears what is queued; the run stops again once it is ready.
 */
let stopAsked = false;

/** Stops the running receive, also one still starting («Stop», the switch turned off). */
export async function stopReceiving(native: Relay): Promise<void> {
  stopAsked = state !== 'idle';
  await native.stopReceive();
}

/** The receive is ready: a stop asked while it started is sent again. */
function ready(native: Relay): void {
  setState('ready');
  if (stopAsked) {
    native.stopReceive();
    return;
  }
  readAddress(native);
}

/** Calls `listener` on each change; answers the function that stops it. */
export function onReceiveState(listener: (next: ReceiveState) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * One receive window; answers its last line, the failure to hold (#438), or null when one is already running. Closing the view
 * never stops it (#289): the native receiver runs on its own thread and takes every item until the
 * window ends or «Stop» is pressed, `onItem` getting each item's line as it lands, so a tap on
 * «Receive» while one runs shows its view again, with «Stop». `onRefused` gets a refused offer's
 * reason, which leaves the view open (#677).
 */
export async function runReceive(
  native: Relay,
  host: NoteHost,
  alias: string,
  showView: () => void,
  onItem: (line: string) => void = () => {},
  onRefused: (line: string) => void = () => {},
): Promise<string | ReceiveHeld | null> {
  wantSettings(false);
  if (state !== 'idle') {
    if (state === 'ready') {
      readAddress(native);
    }
    showView();
    // An item kept while no note was open goes in at this tap, as at a pen-up: with the background
    // receive on, no new window starts to place it (device round, 2026-12-02).
    await placeKept(native, host, onItem);
    return null;
  }
  setState('starting');
  stopAsked = false;
  showView();
  try {
    return await receiveOne(native, host, alias, () => ready(native), undefined, undefined, onItem, onRefused);
  } finally {
    stopAsked = false;
    setState('idle');
  }
}

/** Places what waits from a receive with no note open (#289); nothing when the list is known empty. */
async function placeKept(native: Relay, host: NoteHost, onItem: (line: string) => void): Promise<void> {
  if (!mayHavePending()) {
    return;
  }
  const dir = await host.pluginDir();
  if (dir.ok) {
    await placePending(native, host, dir.value, onItem);
  }
}

/**
 * A press on Settings while a background receive runs shows the Settings page, the receiver still
 * listening (#608); a tap's receive keeps its view and «Stop», and a tap on «Receive» shows the
 * receive view again.
 */
let settingsWanted = false;
const settingsListeners = new Set<(wanted: boolean) => void>();

function wantSettings(next: boolean): void {
  if (settingsWanted !== next) {
    settingsWanted = next;
    settingsListeners.forEach(listener => listener(next));
  }
}

export function settingsRequested(): boolean {
  return settingsWanted;
}

/** The Settings entry was pressed. */
export function requestSettings(): void {
  wantSettings(true);
}

/** Settings was closed: its press no longer holds a later receive's view back (#608). */
export function settingsClosed(): void {
  wantSettings(false);
}

export function onSettingsRequested(listener: (wanted: boolean) => void): () => void {
  settingsListeners.add(listener);
  return () => {
    settingsListeners.delete(listener);
  };
}

/** True while the running receive is the background one (#289), started with no tap. */
let inBackground = false;

export function receivingInBackground(): boolean {
  return state !== 'idle' && inBackground;
}

/**
 * The background receive (#289): the same one receiver as a tap's, with no window end and no
 * view, until «Stop» or the switch turned off stops it. Answers null when a receive already runs,
 * else how it ended. A tap on «Receive» while it runs shows its view, with «Stop».
 */
export async function runBackgroundReceive(
  native: Relay,
  host: NoteHost,
  alias: string,
  onItem: (line: string) => void,
): Promise<string | ReceiveHeld | null> {
  if (state !== 'idle') {
    return null;
  }
  setState('starting');
  stopAsked = false;
  inBackground = true;
  try {
    // No view: a refused offer's reason is a toast like an item's line (#677).
    return await receiveOne(native, host, alias, () => ready(native), undefined, null, onItem, onItem);
  } finally {
    stopAsked = false;
    inBackground = false;
    wantSettings(false);
    setState('idle');
  }
}
