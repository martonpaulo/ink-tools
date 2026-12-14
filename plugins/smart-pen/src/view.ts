/**
 * Which screen Smart Pen's one plugin view shows (#876): Settings, opened from Supernote's Settings,
 * or the Table view, opened by «Insert Table…». The opener sets it before it shows the view.
 */
import {useSyncExternalStore} from 'react';

export type OpenedView = 'settings' | 'table';

let opened: OpenedView = 'settings';
const listeners = new Set<() => void>();

export function openView(next: OpenedView): void {
  opened = next;
  listeners.forEach(listener => listener());
}

export function openedView(): OpenedView {
  return opened;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOpenedView(): OpenedView {
  return useSyncExternalStore(subscribe, openedView);
}
