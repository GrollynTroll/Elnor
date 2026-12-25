import { useEffect, useRef, useSyncExternalStore } from 'react';

/* ------------------------------ routing ------------------------------ */

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener('popstate', cb);
  window.addEventListener('hashchange', cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('popstate', cb);
    window.removeEventListener('hashchange', cb);
  };
}

export type Route = { name: 'home' } | { name: 'sheet'; id: string } | { name: 'settings' } | { name: 'updates' };

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const m = hash.match(/^#\/f\/([^/?]+)/);
  if (m) return { name: 'sheet', id: decodeURIComponent(m[1]) };
  if (hash === '#/settings') return { name: 'settings' };
  if (hash === '#/updates') return { name: 'updates' };
  return { name: 'home' };
}

export function openFolder(id: string): void {
  const url = `#/f/${encodeURIComponent(id)}`;
  if (stack.length > 0) {
    // Called from inside a dialog (e.g. right after "Create"): the dialog's
    // history entry becomes the folder's entry instead of being popped later.
    stack.length = 0;
    history.replaceState({ fromHome: true }, '', url);
  } else {
    history.pushState({ fromHome: true }, '', url);
  }
  notify();
}

export function openSettings(): void {
  history.pushState({ fromHome: true }, '', '#/settings');
  notify();
}

export function openUpdates(): void {
  history.pushState({ fromHome: true }, '', '#/updates');
  notify();
}

export function goHome(): void {
  if (history.state?.fromHome) history.back();
  else {
    history.replaceState(null, '', '#/');
    notify();
  }
}

/* ------------------- modals that own a history entry ------------------ */
/*
 * Every full-screen editor, sheet and dialog pushes one history entry while it
 * is mounted, so the Android Back button / swipe closes the top-most layer
 * instead of leaving the screen. Only the top of the stack reacts to a pop.
 */

interface Entry {
  id: number;
  /** Return `false` to refuse closing (e.g. to ask about unsaved changes). */
  close: () => void | false;
  /**
   * Soft layers (menus, dropdowns) are dismissed by the system Back button but own no
   * history entry, so a browser-style pop never consumes them.
   */
  soft?: boolean;
}
const stack: Entry[] = [];
let seq = 0;
let ignoredPops = 0;

window.addEventListener('popstate', () => {
  if (ignoredPops > 0) {
    ignoredPops--;
    return;
  }
  const top = [...stack].reverse().find((e) => !e.soft);
  if (!top) return;
  if (top.close() === false) {
    // Stay open: restore the history entry that Back just consumed.
    history.pushState({ ...(history.state ?? {}), modal: top.id }, '');
  } else {
    const i = stack.indexOf(top);
    if (i >= 0) stack.splice(i, 1);
  }
});

function pushEntry(close: () => void | false): () => void {
  const id = ++seq;
  stack.push({ id, close });
  history.pushState({ ...(history.state ?? {}), modal: id }, '');
  return () => {
    const i = stack.findIndex((e) => e.id === id);
    if (i < 0) return; // already closed by Back
    stack.splice(i, 1);
    scheduleBack();
  };
}

// Several layers can close in one render (e.g. a confirm dialog and its
// editor). Undo all their history entries with a single traversal.
let pendingBack = 0;
let backScheduled = false;
function scheduleBack() {
  pendingBack++;
  if (backScheduled) return;
  backScheduled = true;
  queueMicrotask(() => {
    const n = pendingBack;
    pendingBack = 0;
    backScheduled = false;
    ignoredPops++;
    history.go(-n);
  });
}

/** Call from inside a modal component: Back closes it via `onClose`. */
export function useBackToClose(onClose: () => void | false): void {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => pushEntry(() => ref.current()), []);
}

/**
 * Registers a temporary overlay (dropdown, floating menu) while `open` is true so the
 * system Back button dismisses it before anything underneath. It does not touch history.
 */
export function useDismissLayer(open: boolean, onDismiss: () => void): void {
  const ref = useRef(onDismiss);
  ref.current = onDismiss;
  useEffect(() => {
    if (!open) return;
    const id = ++seq;
    stack.push({ id, close: () => ref.current(), soft: true });
    return () => {
      const i = stack.findIndex((e) => e.id === id);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [open]);
}

/* ------------------------- Android system Back ------------------------ */
/*
 * MainActivity asks the page what Back should do via `window.elnoraHandleBack()`.
 * Returning false means "nothing left to close": the activity then exits. The order is
 * the same everywhere: keyboard, top-most popup or dropdown, nested screen, library, exit.
 */

let imeVisible = false;
document.addEventListener('elnora:ime', (event) => {
  imeVisible = !!(event as CustomEvent<{ visible?: boolean }>).detail?.visible;
});

function dismissKeyboard(): boolean {
  if (!imeVisible) return false;
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body) active.blur();
  imeVisible = false;
  return true;
}

function atLibraryRoot(): boolean {
  return location.hash === '' || location.hash === '#' || location.hash === '#/';
}

/** Returns true when Back was consumed inside the app, false when the app should exit. */
export function handleSystemBack(): boolean {
  if (dismissKeyboard()) return true;
  const top = stack[stack.length - 1];
  if (top) {
    // A refusal (`false`) is still a consumed press: the layer decided to stay open.
    top.close();
    return true;
  }
  if (atLibraryRoot()) return false;
  // Every other screen (a tome, results, settings, updates) hangs off the library.
  goHome();
  return true;
}

declare global {
  interface Window {
    elnoraHandleBack?: () => boolean;
    ElnoraNative?: { requestInsets?: () => void; installUpdate?: (url: string) => void };
  }
}
window.elnoraHandleBack = handleSystemBack;
