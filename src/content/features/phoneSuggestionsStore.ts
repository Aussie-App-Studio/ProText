import { useSyncExternalStore } from 'react';
import { isExtensionContextValid } from '../db';
import {
  normalizePhoneForLookup,
  type CountryPreference
} from '../../shared/phoneNormalize';
import { lookupShortCode } from '../../shared/shortcodes';
import {
  SUGGESTIONS_STORAGE_KEY,
  type LookupEnqueueItem,
  type PhoneSuggestionRecord,
  type PhoneSuggestionsMap,
  type SuggestionSource
} from '../../shared/phoneLookupTypes';

let suggestionsCache: PhoneSuggestionsMap = {};
let initialized = false;
const listeners = new Set<() => void>();

// Track keys already sent to the background worker in this page session
const requestedKeys = new Set<string>();
let pendingNormalItems = new Map<string, LookupEnqueueItem>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let lastCountryPref: CountryPreference = 'auto';

function notify() {
  listeners.forEach(l => l());
}

function ensureInitialized() {
  if (initialized) return;
  initialized = true;

  if (isExtensionContextValid() && chrome.storage?.local) {
    chrome.storage.local
      .get(SUGGESTIONS_STORAGE_KEY)
      .then(data => {
        const map = data?.[SUGGESTIONS_STORAGE_KEY];
        if (map && typeof map === 'object') {
          suggestionsCache = map as PhoneSuggestionsMap;
          notify();
        }
      })
      .catch(() => {});

    chrome.storage.onChanged?.addListener((changes, areaName) => {
      if (areaName === 'local' && changes[SUGGESTIONS_STORAGE_KEY]) {
        const next = changes[SUGGESTIONS_STORAGE_KEY].newValue;
        suggestionsCache = next && typeof next === 'object' ? (next as PhoneSuggestionsMap) : {};
        if (!next || Object.keys(suggestionsCache).length === 0) {
          // Cache was cleared — allow re-requesting numbers
          requestedKeys.clear();
        }
        notify();
      }
    });
  }
}

const subscribe = (cb: () => void) => {
  ensureInitialized();
  listeners.add(cb);
  return () => listeners.delete(cb);
};

const getSnapshot = () => suggestionsCache;

export function usePhoneSuggestions(): PhoneSuggestionsMap {
  return useSyncExternalStore(subscribe, getSnapshot);
}

/**
 * Returns an active (non-dismissed, found) suggestion for a raw phone number or short code.
 * Also performs an instant synchronous short-code check so known short codes appear with 0ms delay.
 */
export function getSuggestionForPhone(
  suggestions: PhoneSuggestionsMap,
  rawPhone: string,
  countryPref: CountryPreference
): PhoneSuggestionRecord | null {
  const norm = normalizePhoneForLookup(rawPhone, countryPref);
  if (!norm) return null;

  const cached = suggestions[norm.cacheKey];
  if (cached) {
    if (cached.dismissed) return null;
    if (cached.status === 'found' && cached.name) return cached;
    return null;
  }

  // Instant synchronous short code fallback (0ms, zero network)
  const sc = lookupShortCode(norm.nationalDigits, norm.country) || lookupShortCode(norm.digits, norm.country);
  if (sc) {
    return {
      cacheKey: norm.cacheKey,
      name: sc.name,
      category: sc.category,
      source: 'shortcode',
      status: 'found',
      checkedAt: Date.now()
    };
  }

  return null;
}

function sendEnqueueMessage(items: LookupEnqueueItem[], countryPref: CountryPreference) {
  if (items.length === 0) return;
  if (!isExtensionContextValid() || typeof chrome.runtime?.sendMessage !== 'function') return;

  try {
    chrome.runtime
      .sendMessage({
        type: 'PROTEXT_ENQUEUE_PHONE_LOOKUPS',
        items,
        countryPref
      })
      ?.catch?.(() => {});
  } catch {
    // Ignore context invalidated errors
  }
}

function scheduleNormalFlush(countryPref: CountryPreference) {
  if (flushTimer !== null) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    const batch = Array.from(pendingNormalItems.values());
    pendingNormalItems.clear();
    if (batch.length === 0) return;

    const dispatch = () => sendEnqueueMessage(batch, countryPref);
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      (window as Window & { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback(
        dispatch,
        { timeout: 2000 }
      );
    } else {
      dispatch();
    }
  }, 600);
}

/**
 * Queues unsaved phone numbers for low-priority background resolution.
 * - High priority (active conversation): sent immediately.
 * - Normal priority (sidebar list): debounced & dispatched during browser idle time.
 */
export function requestPhoneLookups(
  items: LookupEnqueueItem[],
  countryPref: CountryPreference
): void {
  ensureInitialized();

  // If the user switched country preference, allow re-checking numbers
  if (countryPref !== lastCountryPref) {
    lastCountryPref = countryPref;
    requestedKeys.clear();
  }

  const immediateHigh: LookupEnqueueItem[] = [];

  for (const item of items) {
    const norm = normalizePhoneForLookup(item.rawPhone, countryPref);
    if (!norm) continue;

    // Already cached (found, not_found, or dismissed)
    if (suggestionsCache[norm.cacheKey]) continue;

    // Skip if already queued in this session (unless upgrading to high priority)
    const reqKey = `${norm.cacheKey}:${item.priority}`;
    if (requestedKeys.has(reqKey)) continue;
    if (item.priority === 'normal' && requestedKeys.has(`${norm.cacheKey}:high`)) continue;

    requestedKeys.add(reqKey);

    if (item.priority === 'high') {
      immediateHigh.push(item);
    } else {
      pendingNormalItems.set(norm.cacheKey, item);
    }
  }

  if (immediateHigh.length > 0) {
    sendEnqueueMessage(immediateHigh, countryPref);
  }
  if (pendingNormalItems.size > 0) {
    scheduleNormalFlush(countryPref);
  }
}

export function saveLocalSuggestion(
  rawPhone: string,
  countryPref: CountryPreference,
  name: string,
  source: SuggestionSource = 'chat'
): void {
  const norm = normalizePhoneForLookup(rawPhone, countryPref);
  if (!norm || !name.trim()) return;

  const existing = suggestionsCache[norm.cacheKey];
  if (existing?.dismissed) return;
  if (existing?.status === 'found' && existing.name) return;

  const record: PhoneSuggestionRecord = {
    cacheKey: norm.cacheKey,
    name: name.trim(),
    source,
    status: 'found',
    checkedAt: Date.now()
  };

  suggestionsCache = {
    ...suggestionsCache,
    [norm.cacheKey]: record
  };
  notify();

  if (isExtensionContextValid() && chrome.storage?.local) {
    chrome.storage.local
      .get(SUGGESTIONS_STORAGE_KEY)
      .then(data => {
        const stored = (data?.[SUGGESTIONS_STORAGE_KEY] && typeof data[SUGGESTIONS_STORAGE_KEY] === 'object'
          ? data[SUGGESTIONS_STORAGE_KEY]
          : {}) as PhoneSuggestionsMap;
        if (stored[norm.cacheKey]?.dismissed) return;
        stored[norm.cacheKey] = record;
        return chrome.storage.local.set({ [SUGGESTIONS_STORAGE_KEY]: stored });
      })
      .catch(() => {});
  }
}

export function dismissPhoneSuggestion(cacheKey: string): void {
  if (!cacheKey) return;
  const existing = suggestionsCache[cacheKey];
  suggestionsCache = {
    ...suggestionsCache,
    [cacheKey]: {
      cacheKey,
      name: existing?.name,
      category: existing?.category,
      source: existing?.source,
      status: existing?.status || 'not_found',
      checkedAt: Date.now(),
      dismissed: true
    }
  };
  notify();

  if (isExtensionContextValid() && typeof chrome.runtime?.sendMessage === 'function') {
    try {
      chrome.runtime
        .sendMessage({
          type: 'PROTEXT_DISMISS_PHONE_SUGGESTION',
          cacheKey
        })
        ?.catch?.(() => {});
    } catch {}
  }
}
