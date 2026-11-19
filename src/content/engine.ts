import { useSyncExternalStore } from 'react';

/**
 * Anchor engine: ONE shared MutationObserver for the whole extension.
 * Components subscribe to a CSS selector and are told whenever the matching element
 * appears, is replaced (Angular re-render) or disappears. Callbacks are coalesced.
 */
type Listener = (el: Element | null) => void;
interface Watch { selector: string; current: Element | null; listeners: Set<Listener> }

const watches = new Map<string, Watch>();
let observer: MutationObserver | null = null;
let scheduled = false;

let currentConvId: string | null = null;
const urlListeners = new Set<() => void>();

function readConvIdFromUrl(): string | null {
  if (typeof location === 'undefined') return null;
  const m = location.pathname.match(/\/conversations\/([^/?#]+)/);
  return m ? m[1] : null;
}

function checkUrl() {
  const next = readConvIdFromUrl();
  if (next !== currentConvId) {
    currentConvId = next;
    urlListeners.forEach(l => l());
  }
}

function hasElementMutation(records: MutationRecord[]): boolean {
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const added = rec.addedNodes;
    for (let j = 0; j < added.length; j++) {
      if (added[j].nodeType === 1) return true;
    }
    const removed = rec.removedNodes;
    for (let j = 0; j < removed.length; j++) {
      if (removed[j].nodeType === 1) return true;
    }
  }
  return false;
}

function check() {
  scheduled = false;
  checkUrl();
  for (const w of watches.values()) {
    if (w.current && w.current.isConnected) continue;
    const el = document.querySelector(w.selector);
    if (el !== w.current) {
      w.current = el;
      w.listeners.forEach(l => l(el));
    }
  }
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  if (typeof requestAnimationFrame === 'function' && typeof document !== 'undefined' && !document.hidden) {
    requestAnimationFrame(check);
  } else {
    setTimeout(check, 50);
  }
}

function onMutations(records: MutationRecord[]) {
  checkUrl();
  if (watches.size === 0 || !hasElementMutation(records)) return;
  schedule();
}

let popstateBound = false;
function ensureObserver() {
  if (!popstateBound && typeof window !== 'undefined') {
    popstateBound = true;
    currentConvId = readConvIdFromUrl();
    window.addEventListener('popstate', checkUrl);
  }
  if (observer) return;
  observer = new MutationObserver(onMutations);
  observer.observe(document.documentElement, { childList: true, subtree: true });
}

/** Shared hook: returns the active conversation ID from URL (or null) without extra observers. */
export function useActiveConversationId(): string | null {
  return useSyncExternalStore(
    (cb) => {
      ensureObserver();
      urlListeners.add(cb);
      return () => { urlListeners.delete(cb); };
    },
    readConvIdFromUrl
  );
}

export function watchAnchor(selector: string, listener: Listener): () => void {
  ensureObserver();
  let w = watches.get(selector);
  if (!w) { w = { selector, current: null, listeners: new Set() }; watches.set(selector, w); }
  w.listeners.add(listener);
  w.current = document.querySelector(selector);
  listener(w.current);
  return () => {
    w!.listeners.delete(listener);
    if (!w!.listeners.size) watches.delete(selector);
  };
}

/** React hook: returns the live element matching `selector` (or null). */
export function useAnchor(selector: string): Element | null {
  return useSyncExternalStore(
    (cb) => {
      let initial = true;
      const unwatch = watchAnchor(selector, () => {
        if (!initial) cb();
      });
      initial = false;
      return unwatch;
    },
    () => (watches.has(selector) ? watches.get(selector)!.current : document.querySelector(selector))
  );
}

type SidebarListener = (sidebar: Element, items: NodeListOf<Element>) => void;
const sidebarListeners = new Set<SidebarListener>();
let sidebarObserver: MutationObserver | null = null;
let sidebarEl: Element | null = null;
let sidebarUnwatch: (() => void) | null = null;
let sidebarScheduled = false;

function runSidebarPass() {
  sidebarScheduled = false;
  if (!sidebarEl || !sidebarListeners.size) return;
  const items = sidebarEl.querySelectorAll('mws-conversation-list-item');
  sidebarListeners.forEach(l => l(sidebarEl!, items));
  sidebarObserver?.takeRecords();
}

function scheduleSidebarPass() {
  if (sidebarScheduled) return;
  sidebarScheduled = true;
  requestAnimationFrame(runSidebarPass);
}

/**
 * Shared, rAF-coalesced observer for `mws-conversations-list`.
 * Queries `mws-conversation-list-item` ONCE per frame and passes the list to all sidebar features.
 */
export function watchSidebar(listener: SidebarListener): () => void {
  sidebarListeners.add(listener);
  if (!sidebarUnwatch) {
    sidebarUnwatch = watchAnchor('mws-conversations-list', el => {
      sidebarObserver?.disconnect();
      sidebarObserver = null;
      sidebarEl = el;
      if (el) {
        sidebarObserver = new MutationObserver(scheduleSidebarPass);
        sidebarObserver.observe(el, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-e2e-is-unread']
        });
        runSidebarPass();
      }
    });
  } else if (sidebarEl) {
    listener(sidebarEl, sidebarEl.querySelectorAll('mws-conversation-list-item'));
    sidebarObserver?.takeRecords();
  }

  return () => {
    sidebarListeners.delete(listener);
    if (!sidebarListeners.size) {
      sidebarObserver?.disconnect();
      sidebarObserver = null;
      sidebarUnwatch?.();
      sidebarUnwatch = null;
      sidebarEl = null;
    }
  };
}
