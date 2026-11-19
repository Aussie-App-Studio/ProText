import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Slot } from '../Slot';
import { useAnchor, watchSidebar } from '../engine';
import { SEL } from '../selectors';
import { useFeature } from '../settings/store';
import { toPhoneKey } from '../db';
import { useContactsDirectory } from './ContactNameResolver';
import { useAliases } from './CrmAlias';
import { useThemeMode } from './ThemeEngine';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface CachedContactEntry {
  id: string;
  name: string;
  phone: string;
  normalizedPhone: string;
  phoneKey: string;
  label: string;
}

interface SidebarConversationEntry {
  convId: string;
  href: string;
  name: string;
  phone?: string;
  phoneKey?: string;
  snippet?: string;
}

interface InstantResult {
  key: string;
  name: string;
  phone?: string;
  phoneKey?: string;
  label?: string;
  alias?: string;
  href?: string;
  convId?: string;
  score: number;
  hasExistingChat: boolean;
}

// ---------------------------------------------------------------------------
// Google Messages ContactCache IndexedDB Protobuf Decoder (read-only)
// ---------------------------------------------------------------------------

const PHONE_TYPE_LABELS: Record<number, string> = {
  1: 'Home',
  2: 'Mobile',
  3: 'Work',
  4: 'Work Fax',
  5: 'Home Fax',
  6: 'Pager',
  7: 'Other',
  12: 'Main'
};

interface ProtoField {
  f: number;
  w: number;
  v?: number;
  b?: Uint8Array;
}

const utf8Decoder = new TextDecoder();

function readProtoFields(bytes: Uint8Array): ProtoField[] {
  const fields: ProtoField[] = [];
  let i = 0;
  const len = bytes.length;

  while (i < len) {
    let tag = 0;
    let shift = 0;
    while (i < len && shift < 35) {
      const byte = bytes[i++];
      tag |= (byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) break;
      shift += 7;
    }
    const f = tag >>> 3;
    const w = tag & 7;
    if (f === 0) break;

    if (w === 0) {
      let val = 0;
      let s = 0;
      while (i < len && s < 64) {
        const byte = bytes[i++];
        if (s < 53) val += (byte & 0x7f) * Math.pow(2, s);
        if ((byte & 0x80) === 0) break;
        s += 7;
      }
      fields.push({ f, w, v: val });
    } else if (w === 2) {
      let subLen = 0;
      let s = 0;
      while (i < len && s < 35) {
        const byte = bytes[i++];
        subLen |= (byte & 0x7f) << s;
        if ((byte & 0x80) === 0) break;
        s += 7;
      }
      if (subLen < 0 || i + subLen > len) break;
      fields.push({ f, w, b: bytes.subarray(i, i + subLen) });
      i += subLen;
    } else if (w === 1) {
      i += 8;
    } else if (w === 5) {
      i += 4;
    } else {
      break;
    }
  }
  return fields;
}

function decodeContactRecord(raw: unknown): CachedContactEntry[] {
  let bytes: Uint8Array | null = null;
  if (raw instanceof Uint8Array) {
    bytes = raw;
  } else if (raw instanceof ArrayBuffer) {
    bytes = new Uint8Array(raw);
  } else if (raw && typeof raw === 'object') {
    const wrapped = (raw as { value?: unknown }).value;
    if (wrapped instanceof Uint8Array) {
      bytes = wrapped;
    } else if (wrapped instanceof ArrayBuffer) {
      bytes = new Uint8Array(wrapped);
    }
  }
  if (!bytes || bytes.length === 0) return [];

  const fields = readProtoFields(bytes);
  let id = '';
  let displayName = '';
  let sortName = '';
  const destinations: Array<{ type: number; normalized: string; display: string; customLabel: string }> = [];

  for (const field of fields) {
    if (field.w === 2 && field.b) {
      if (field.f === 1) {
        id = utf8Decoder.decode(field.b).trim();
      } else if (field.f === 3) {
        displayName = utf8Decoder.decode(field.b).trim();
      } else if (field.f === 6) {
        sortName = utf8Decoder.decode(field.b).trim();
      } else if (field.f === 2) {
        const sub = readProtoFields(field.b);
        let type = 2;
        let normalized = '';
        let display = '';
        let customLabel = '';
        for (const sf of sub) {
          if (sf.f === 1 && sf.w === 0 && typeof sf.v === 'number') type = sf.v;
          else if (sf.f === 2 && sf.w === 2 && sf.b) normalized = utf8Decoder.decode(sf.b).trim();
          else if (sf.f === 3 && sf.w === 2 && sf.b) display = utf8Decoder.decode(sf.b).trim();
          else if (sf.f === 4 && sf.w === 2 && sf.b) customLabel = utf8Decoder.decode(sf.b).trim();
        }
        if (normalized || display) {
          destinations.push({ type, normalized: normalized || display, display: display || normalized, customLabel });
        }
      }
    }
  }

  const name = displayName || sortName;
  if (!name || destinations.length === 0) return [];

  const results: CachedContactEntry[] = [];
  const seenPhones = new Set<string>();
  for (const dest of destinations) {
    const phone = dest.display || dest.normalized;
    // Skip carrier USSD codes like *43#, #43#
    if (/^[*#][\d*#]+#$/.test(phone)) continue;
    const key = toPhoneKey(dest.normalized || phone);
    if (!key || seenPhones.has(key)) continue;
    seenPhones.add(key);

    results.push({
      id: id || `${name}:${key}`,
      name,
      phone,
      normalizedPhone: dest.normalized || phone,
      phoneKey: key,
      label: dest.customLabel || PHONE_TYPE_LABELS[dest.type] || 'Mobile'
    });
  }
  return results;
}

let googleCacheEntries: CachedContactEntry[] = [];
let googleCacheLoadedAt = 0;
let googleCachePromise: Promise<CachedContactEntry[]> | null = null;

async function loadGoogleContactCache(force = false): Promise<CachedContactEntry[]> {
  const now = Date.now();
  if (!force && googleCacheEntries.length > 0 && now - googleCacheLoadedAt < 60_000) {
    return googleCacheEntries;
  }
  if (googleCachePromise) return googleCachePromise;

  googleCachePromise = (async () => {
    try {
      if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') {
        return googleCacheEntries;
      }
      const dbs = await indexedDB.databases();
      const candidates = dbs
        .filter(d => d.name && d.name.includes('ContactCache'))
        .sort((a, b) => {
          // Prefer user-scoped prefixed ContactCache DB over unprefixed empty DB
          const aPref = a.name !== 'androidmessagescommon.storage.ContactCache' ? 0 : 1;
          const bPref = b.name !== 'androidmessagescommon.storage.ContactCache' ? 0 : 1;
          return aPref - bPref;
        });

      const collected: CachedContactEntry[] = [];
      const dedup = new Set<string>();

      for (const dbInfo of candidates) {
        if (!dbInfo.name) continue;
        const rows = await new Promise<unknown[]>(resolve => {
          try {
            const req = indexedDB.open(dbInfo.name!);
            req.onsuccess = () => {
              const db = req.result;
              if (!db.objectStoreNames.contains('objectstore')) {
                db.close();
                return resolve([]);
              }
              try {
                const tx = db.transaction('objectstore', 'readonly');
                const store = tx.objectStore('objectstore');
                const getAllReq = store.getAll();
                getAllReq.onsuccess = () => {
                  const res = getAllReq.result || [];
                  db.close();
                  resolve(res);
                };
                getAllReq.onerror = () => {
                  db.close();
                  resolve([]);
                };
              } catch {
                db.close();
                resolve([]);
              }
            };
            req.onerror = () => resolve([]);
          } catch {
            resolve([]);
          }
        });

        for (const raw of rows) {
          const decoded = decodeContactRecord(raw);
          for (const entry of decoded) {
            const k = `${entry.name.toLowerCase()}|${entry.phoneKey}`;
            if (!dedup.has(k)) {
              dedup.add(k);
              collected.push(entry);
            }
          }
        }
        if (collected.length > 0) break;
      }

      if (collected.length > 0) {
        googleCacheEntries = collected;
        googleCacheLoadedAt = Date.now();
      }
    } catch {
      // Non-fatal: fall back to sidebar + ProText contacts
    } finally {
      googleCachePromise = null;
    }
    return googleCacheEntries;
  })();

  return googleCachePromise;
}

// ---------------------------------------------------------------------------
// Passive Sidebar 1:1 Conversation Cache (survives scrolling & SmartTabs)
// ---------------------------------------------------------------------------

const sidebarConvMap = new Map<string, SidebarConversationEntry>();
const sidebarIndexListeners = new Set<() => void>();
let sidebarIndexVersion = 0;

function isGroupSidebarItem(item: Element, name: string): boolean {
  // Multi-avatar conversation tiles are group chats
  const avatars = item.querySelectorAll('mws-avatar, canvas.canvas-avatar');
  if (avatars.length > 1) return true;
  const convAvatar = item.querySelector('mws-conversation-avatar');
  if (convAvatar && /group/i.test(convAvatar.className || '')) return true;
  // Comma-separated participant list (e.g. "Daniella, Stephen")
  if (name.includes(', ')) return true;
  return false;
}

function ingestSidebarItems(items: NodeListOf<Element>) {
  let changed = false;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const link = item.querySelector<HTMLAnchorElement>('a[data-e2e-conversation], a[href*="/conversations/"]');
    const href = link?.getAttribute('href') || '';
    const match = href.match(/\/conversations\/([^/?#]+)/);
    if (!match) continue;
    const convId = match[1];
    if (convId === 'new') continue;

    const nameEl = item.querySelector(SEL.conversationName);
    const rawName = (nameEl?.getAttribute('data-mp-original-name') || nameEl?.textContent || '').trim();
    const displayName = (nameEl?.textContent || '').trim() || rawName;
    if (!displayName) continue;

    if (isGroupSidebarItem(item, displayName)) {
      if (sidebarConvMap.has(convId)) {
        sidebarConvMap.delete(convId);
        changed = true;
      }
      continue;
    }

    const subPhone = item.querySelector('.mp-contact-subphone')?.textContent?.trim();
    const phone = subPhone || (/^[+\d][\d\s\-()]{5,}$/.test(rawName) ? rawName : undefined);
    const phoneKey = phone ? toPhoneKey(phone) || undefined : undefined;
    const snippet = item.querySelector(SEL.conversationSnippet)?.textContent?.trim();

    const prev = sidebarConvMap.get(convId);
    if (
      !prev ||
      prev.name !== displayName ||
      prev.phone !== phone ||
      prev.href !== href
    ) {
      sidebarConvMap.set(convId, { convId, href, name: displayName, phone, phoneKey, snippet });
      changed = true;
    }
  }

  if (changed) {
    sidebarIndexVersion++;
    sidebarIndexListeners.forEach(fn => fn());
  }
}

// ---------------------------------------------------------------------------
// Matching, Ranking & Styling Helpers
// ---------------------------------------------------------------------------

const AVATAR_COLORS = [
  '#1a73e8', '#1e8e3e', '#d93025', '#e37400',
  '#9334e6', '#007b83', '#c5221f', '#1967d2',
  '#137333', '#b06000', '#7627bb', '#00796b'
];

function getAvatarColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function scoreMatch(
  queryLower: string,
  queryDigits: string,
  name: string,
  phone?: string,
  alias?: string
): number {
  const nameLower = name.toLowerCase();
  const aliasLower = (alias || '').toLowerCase();
  const phoneDigits = (phone || '').replace(/\D/g, '');

  // All whitespace-separated tokens must match somewhere (name, alias, or phone)
  const tokens = queryLower.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    const haystack = `${nameLower} ${aliasLower} ${phoneDigits}`;
    for (const t of tokens) {
      if (!haystack.includes(t)) return 0;
    }
  }

  if (nameLower === queryLower) return 1000;
  if (nameLower.startsWith(queryLower)) return 800;

  // Word-boundary prefix match (e.g. "Chambers" in "Tim Chambers")
  const words = nameLower.split(/[\s\-_().]+/);
  if (words.some(w => w.startsWith(queryLower))) return 650;

  if (tokens.length > 1 && tokens.every(t => words.some(w => w.startsWith(t)))) return 600;
  if (aliasLower && aliasLower.includes(queryLower)) return 500;
  if (nameLower.includes(queryLower)) return 350;
  if (queryDigits.length >= 3 && phoneDigits.includes(queryDigits)) return 250;

  return 0;
}

function renderBoldMatch(text: string, query: string) {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <strong style={{ fontWeight: 700 }}>{text.slice(idx, idx + q.length)}</strong>
      {text.slice(idx + q.length)}
    </>
  );
}

// ---------------------------------------------------------------------------
// Native DOM Helpers (Dedup, Open Conversation, Stuck-Query Recovery)
// ---------------------------------------------------------------------------

const DEDUP_STYLE_ID = 'mp-instant-search-dedup-css';

function ensureDedupStyles() {
  if (document.getElementById(DEDUP_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = DEDUP_STYLE_ID;
  style.textContent = `
    mw-contacts-list mw-contact-row[data-mp-dedup="1"] {
      display: none !important;
    }
    mw-contacts-list[data-mp-has-instant="1"] mw-skeleton-loader {
      display: none !important;
    }
    mw-contacts-list[data-mp-has-instant="1"] .no-contacts,
    mw-contacts-list[data-mp-has-instant="1"] .no-contacts-container,
    mw-contacts-list[data-mp-has-instant="1"] .missing-contacts-help-text {
      display: none !important;
    }
  `;
  document.head.appendChild(style);
}

function setNativeInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  if (setter) setter.call(input, value);
  else input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function isGroupSelectionMode(): boolean {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode');
  if (mode === 'new-group' || mode === 'add-people') return true;
  // Also check if chips already exist in the To: bar
  if (document.querySelector('mw-contact-chips-input mat-chip, mw-contact-chips-input .contact-chip')) {
    return true;
  }
  return false;
}

async function openInstantResult(result: InstantResult) {
  const groupMode = isGroupSelectionMode();

  // 1. In normal 1:1 mode, if we already have this 1:1 conversation in the sidebar, click it immediately!
  if (!groupMode && result.href) {
    const escapedHref = CSS.escape(result.href);
    const sidebarLink = document.querySelector<HTMLAnchorElement>(
      `mws-conversation-list-item a[href="${escapedHref}"]`
    );
    if (sidebarLink) {
      sidebarLink.click();
      return;
    }
  }

  // 2. Check if Google's native mw-contacts-list already rendered a matching row (even if hidden by dedup)
  const nativeRows = Array.from(document.querySelectorAll<HTMLElement>('mw-contacts-list mw-contact-row'));
  for (const row of nativeRows) {
    const rowName = row.querySelector('[data-e2e-contact-name]')?.textContent?.trim().toLowerCase() || '';
    const rowPhone = row.querySelector('[data-e2e-contact-number]')?.textContent?.trim() || '';
    const rowPhoneKey = toPhoneKey(rowPhone);
    const phoneMatch = !!(result.phoneKey && rowPhoneKey && result.phoneKey === rowPhoneKey);
    const nameMatch = rowName === result.name.toLowerCase();
    if (phoneMatch || nameMatch) {
      const clickable = row.querySelector<HTMLElement>('[data-e2e-contact-row]') || row;
      clickable.click();
      return;
    }
  }

  // 3. Fallback when Google's contacts RPC hasn't loaded yet:
  //    Feed the phone number into Google's To: input — Google renders "Send to <phone>"
  //    (mw-contact-selector-button) synchronously with 0ms phone RPC wait!
  const input = document.querySelector<HTMLInputElement>(SEL.contactSearchInput);
  if (input && result.phone) {
    input.focus();
    setNativeInputValue(input, result.phone);

    const deadline = Date.now() + 1200;
    while (Date.now() < deadline) {
      const selectorBtn = document.querySelector<HTMLElement>(
        'mw-contact-selector-button [role="button"], mw-contact-selector-button button, button[data-e2e-send-to-button], mw-contact-selector-button'
      );
      if (selectorBtn) {
        selectorBtn.click();
        return;
      }
      await new Promise(r => setTimeout(r, 40));
    }

    // Last resort: press Enter in the input
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    return;
  }

  // 4. Final fallback if only href is known (not currently in DOM)
  if (!groupMode && result.href) {
    window.location.href = result.href;
  }
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

function InstantContactSearchPanel({ contactsListEl }: { contactsListEl: Element }) {
  const themeMode = useThemeMode();
  const isLight = themeMode === 'light';
  const { contacts: proContactsMap } = useContactsDirectory();
  const { aliases } = useAliases();

  const [query, setQuery] = useState('');
  const [googleContacts, setGoogleContacts] = useState<CachedContactEntry[]>(googleCacheEntries);
  const [sidebarTick, setSidebarTick] = useState(sidebarIndexVersion);
  const [activeIndex, setActiveIndex] = useState(-1);
  const nudgedQueryRef = useRef<string>('');
  const resultsRef = useRef<InstantResult[]>([]);
  const activeIndexRef = useRef<number>(-1);

  activeIndexRef.current = activeIndex;

  // Load Google's local ContactCache IndexedDB whenever Start Chat opens
  useEffect(() => {
    ensureDedupStyles();
    let cancelled = false;
    void loadGoogleContactCache().then(entries => {
      if (!cancelled) setGoogleContacts(entries);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Subscribe to passive sidebar 1:1 conversation index updates
  useEffect(() => {
    const onUpdate = () => setSidebarTick(sidebarIndexVersion);
    sidebarIndexListeners.add(onUpdate);
    setSidebarTick(sidebarIndexVersion);
    return () => {
      sidebarIndexListeners.delete(onUpdate);
    };
  }, []);

  // Track the To: input value in real time (0ms latency)
  const inputEl = useAnchor(SEL.contactSearchInput) as HTMLInputElement | null;
  useEffect(() => {
    if (!inputEl) {
      setQuery('');
      return;
    }
    const sync = () => {
      setQuery(inputEl.value || '');
      setActiveIndex(-1);
    };
    sync();
    inputEl.addEventListener('input', sync);
    inputEl.addEventListener('change', sync);
    return () => {
      inputEl.removeEventListener('input', sync);
      inputEl.removeEventListener('change', sync);
    };
  }, [inputEl]);

  // Build merged, deduplicated, ranked individual-first results
  const results = useMemo<InstantResult[]>(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    // If user typed a raw phone number (6+ digits, no letters), let Google's native "Send to <number>" handle it cleanly
    if (!/[a-zA-Z]/.test(trimmed) && trimmed.replace(/\D/g, '').length >= 6) return [];

    const qLower = trimmed.toLowerCase();
    const qDigits = trimmed.replace(/\D/g, '');

    // Index sidebar 1:1 chats by phoneKey and lowercase name so we can merge with ContactCache
    const sidebarByPhone = new Map<string, SidebarConversationEntry>();
    const sidebarByName = new Map<string, SidebarConversationEntry>();
    for (const conv of sidebarConvMap.values()) {
      if (conv.phoneKey) sidebarByPhone.set(conv.phoneKey, conv);
      sidebarByName.set(conv.name.toLowerCase(), conv);
    }

    const merged = new Map<string, InstantResult>();

    const upsert = (candidate: InstantResult) => {
      const existing = merged.get(candidate.key);
      if (!existing) {
        merged.set(candidate.key, candidate);
      } else {
        merged.set(candidate.key, {
          ...existing,
          name: existing.name.length >= candidate.name.length ? existing.name : candidate.name,
          phone: existing.phone || candidate.phone,
          phoneKey: existing.phoneKey || candidate.phoneKey,
          label: existing.label || candidate.label,
          alias: existing.alias || candidate.alias,
          href: existing.href || candidate.href,
          convId: existing.convId || candidate.convId,
          hasExistingChat: existing.hasExistingChat || candidate.hasExistingChat,
          score: Math.max(existing.score, candidate.score) + (candidate.hasExistingChat && !existing.hasExistingChat ? 40 : 0)
        });
      }
    };

    // 1. Existing 1:1 sidebar conversations
    for (const conv of sidebarConvMap.values()) {
      const alias = aliases[conv.convId];
      const base = scoreMatch(qLower, qDigits, conv.name, conv.phone, alias);
      if (base <= 0) continue;
      const key = conv.phoneKey ? `p:${conv.phoneKey}` : `n:${conv.name.toLowerCase()}`;
      upsert({
        key,
        name: conv.name,
        phone: conv.phone,
        phoneKey: conv.phoneKey,
        label: conv.phone ? undefined : 'Existing conversation',
        alias,
        href: conv.href,
        convId: conv.convId,
        hasExistingChat: true,
        score: base + 40
      });
    }

    // 2. Google Messages' local ContactCache IndexedDB
    for (const c of googleContacts) {
      const sb = sidebarByPhone.get(c.phoneKey) || sidebarByName.get(c.name.toLowerCase());
      const alias = sb ? aliases[sb.convId] : undefined;
      const base = scoreMatch(qLower, qDigits, c.name, c.phone, alias);
      if (base <= 0) continue;
      upsert({
        key: `p:${c.phoneKey}`,
        name: c.name,
        phone: c.phone,
        phoneKey: c.phoneKey,
        label: c.label,
        alias,
        href: sb?.href,
        convId: sb?.convId,
        hasExistingChat: !!sb,
        score: base + (sb ? 40 : 0)
      });
    }

    // 3. ProText Contacts Directory
    for (const sc of Object.values(proContactsMap)) {
      if (!sc.name && !sc.phone) continue;
      const phoneKey = sc.phone ? toPhoneKey(sc.phone) || undefined : undefined;
      const sb = (phoneKey ? sidebarByPhone.get(phoneKey) : undefined) || sidebarByName.get(sc.name.toLowerCase());
      const alias = sb ? aliases[sb.convId] : undefined;
      const base = scoreMatch(qLower, qDigits, sc.name || sc.phone, sc.phone, alias);
      if (base <= 0) continue;
      const key = phoneKey ? `p:${phoneKey}` : `n:${(sc.name || sc.phone).toLowerCase()}`;
      upsert({
        key,
        name: sc.name || sc.phone,
        phone: sc.phone,
        phoneKey,
        label: 'Saved contact',
        alias,
        href: sb?.href,
        convId: sb?.convId,
        hasExistingChat: !!sb,
        score: base + (sb ? 40 : 0)
      });
    }

    return Array.from(merged.values())
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
      .slice(0, 12);
  }, [query, googleContacts, proContactsMap, aliases, sidebarTick]);

  resultsRef.current = results;

  // Deduplicate Google's native mw-contact-row items & suppress skeleton/empty clutter when we have instant results
  useEffect(() => {
    const phoneKeys = new Set(results.map(r => r.phoneKey).filter(Boolean) as string[]);
    const names = new Set(results.map(r => r.name.toLowerCase()));
    const hasInstant = results.length > 0;

    const applyDedup = () => {
      if (hasInstant) {
        contactsListEl.setAttribute('data-mp-has-instant', '1');
      } else {
        contactsListEl.removeAttribute('data-mp-has-instant');
      }

      const nativeRows = contactsListEl.querySelectorAll('mw-contact-row');
      for (let i = 0; i < nativeRows.length; i++) {
        const row = nativeRows[i];
        if (!hasInstant) {
          row.removeAttribute('data-mp-dedup');
          continue;
        }
        const rowName = row.querySelector('[data-e2e-contact-name]')?.textContent?.trim().toLowerCase() || '';
        const rowPhone = row.querySelector('[data-e2e-contact-number]')?.textContent?.trim() || '';
        const rowKey = toPhoneKey(rowPhone);
        const isDup = (rowKey && phoneKeys.has(rowKey)) || (rowName && names.has(rowName));
        if (isDup) {
          row.setAttribute('data-mp-dedup', '1');
        } else {
          row.removeAttribute('data-mp-dedup');
        }
      }
    };

    applyDedup();
    let rafId = 0;
    const mo = new MutationObserver(() => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        applyDedup();
      });
    });
    mo.observe(contactsListEl, { childList: true, subtree: true });

    return () => {
      mo.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
      contactsListEl.removeAttribute('data-mp-has-instant');
      contactsListEl.querySelectorAll('mw-contact-row[data-mp-dedup]').forEach(r => r.removeAttribute('data-mp-dedup'));
    };
  }, [contactsListEl, results]);

  // Stuck-query auto-recovery: if Google's native list is still stuck on 0 rows + skeleton after 1.5s,
  // nudge the input once so remote-only contacts also load without manual delete-and-retype.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || !inputEl) return;
    if (nudgedQueryRef.current === trimmed) return;

    const timer = window.setTimeout(() => {
      if (!inputEl.isConnected || inputEl.value.trim() !== trimmed) return;
      const nativeRowCount = contactsListEl.querySelectorAll('mw-contact-row').length;
      const hasSkeleton = !!contactsListEl.querySelector('mw-skeleton-loader');
      if (nativeRowCount === 0 && hasSkeleton) {
        nudgedQueryRef.current = trimmed;
        const curVal = inputEl.value;
        const selStart = inputEl.selectionStart;
        const selEnd = inputEl.selectionEnd;
        // Brief invisible re-dispatch so Angular's RxJS debounce/filter pipeline re-fires _.CZ.ha
        setNativeInputValue(inputEl, `${curVal} `);
        requestAnimationFrame(() => {
          if (!inputEl.isConnected) return;
          setNativeInputValue(inputEl, curVal);
          if (selStart !== null && selEnd !== null) {
            try {
              inputEl.setSelectionRange(selStart, selEnd);
            } catch {
              // ignore
            }
          }
        });
      }
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [query, inputEl, contactsListEl]);

  // Keyboard navigation (ArrowDown / ArrowUp / Enter) from the To: input
  useEffect(() => {
    if (!inputEl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const list = resultsRef.current;
      if (list.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex(prev => (prev + 1 >= list.length ? 0 : prev + 1));
      } else if (e.key === 'ArrowUp') {
        if (activeIndexRef.current >= 0) {
          e.preventDefault();
          e.stopPropagation();
          setActiveIndex(prev => (prev <= 0 ? -1 : prev - 1));
        }
      } else if (e.key === 'Enter') {
        const idx = activeIndexRef.current;
        const nativeVisible = contactsListEl.querySelectorAll('mw-contact-row:not([data-mp-dedup="1"])').length;
        // Activate highlighted instant result, OR top instant result when native list is still empty
        const targetIdx = idx >= 0 ? idx : nativeVisible === 0 ? 0 : -1;
        if (targetIdx >= 0 && list[targetIdx]) {
          e.preventDefault();
          e.stopPropagation();
          void openInstantResult(list[targetIdx]);
        }
      }
    };

    inputEl.addEventListener('keydown', onKeyDown, true);
    return () => inputEl.removeEventListener('keydown', onKeyDown, true);
  }, [inputEl, contactsListEl]);

  const handleSelect = useCallback((item: InstantResult) => {
    void openInstantResult(item);
  }, []);

  if (results.length === 0) return null;

  const isGm3 = document.body.classList.contains('gm3-bc25-active') || !!document.querySelector('.gm3-bc25-active');
  const rowPaddingX = isGm3 ? 16 : 32;
  const primaryText = isLight ? '#202124' : '#e8eaed';
  const secondaryText = isLight ? '#5f6368' : '#9aa0a6';
  const hoverBg = isLight ? 'rgba(60, 64, 67, 0.06)' : 'rgba(232, 234, 237, 0.08)';
  const activeBg = isLight ? 'rgba(26, 115, 232, 0.10)' : 'rgba(138, 180, 248, 0.14)';

  return (
    <div
      role="listbox"
      aria-label="Instant contact matches"
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        fontFamily: 'Roboto, "Google Sans", "Helvetica Neue", Arial, sans-serif'
      }}
    >
      {results.map((item, idx) => {
        const isActive = idx === activeIndex;
        const avatarBg = getAvatarColor(item.name);
        return (
          <div
            key={item.key}
            role="option"
            aria-selected={isActive}
            tabIndex={0}
            data-mp-instant-contact-row="1"
            onMouseEnter={() => setActiveIndex(idx)}
            onMouseLeave={() => setActiveIndex(prev => (prev === idx ? -1 : prev))}
            onMouseDown={e => {
              // Prevent blurring input before click fires
              e.preventDefault();
            }}
            onClick={() => handleSelect(item)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleSelect(item);
              }
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              height: '64px',
              padding: `0 ${rowPaddingX}px`,
              cursor: 'pointer',
              backgroundColor: isActive ? activeBg : 'transparent',
              transition: 'background-color 100ms ease',
              boxSizing: 'border-box',
              userSelect: 'none'
            }}
            onFocus={e => {
              (e.currentTarget as HTMLDivElement).style.backgroundColor = hoverBg;
            }}
          >
            {/* Native-matched 40x40 circular avatar */}
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                backgroundColor: avatarBg,
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '16px',
                fontWeight: 500,
                flexShrink: 0,
                letterSpacing: '0.2px'
              }}
            >
              {getInitials(item.name)}
            </div>

            {/* Name + Phone/Label */}
            <div
              style={{
                marginLeft: '16px',
                minWidth: 0,
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                lineHeight: '20px'
              }}
            >
              <div
                style={{
                  fontSize: '14px',
                  fontWeight: 400,
                  color: primaryText,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {renderBoldMatch(item.name, query)}
                </span>
                {item.alias && (
                  <span
                    style={{
                      fontSize: '11px',
                      color: secondaryText,
                      fontWeight: 500,
                      flexShrink: 0
                    }}
                  >
                    · {renderBoldMatch(item.alias, query)}
                  </span>
                )}
              </div>

              <div
                style={{
                  fontSize: '12px',
                  lineHeight: '16px',
                  color: secondaryText,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  marginTop: '1px'
                }}
              >
                {item.phone ? (
                  <>
                    {renderBoldMatch(item.phone, query)}
                    {item.label ? ` · ${item.label}` : ''}
                  </>
                ) : (
                  item.label || 'Existing conversation'
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function InstantContactSearch() {
  const enabled = useFeature('instantContactSearch');
  const contactsListEl = useAnchor(SEL.contactsList);

  // Passively keep our 1:1 sidebar conversation index warm whenever the feature is enabled
  useEffect(() => {
    if (!enabled) return;
    return watchSidebar((_sidebar, items) => {
      ingestSidebarItems(items);
    });
  }, [enabled]);

  if (!enabled || !contactsListEl) return null;

  return (
    <Slot
      anchor={SEL.contactsList}
      position="before"
      id="instant-contact-search"
      hostStyle="display: block; width: 100%;"
    >
      <InstantContactSearchPanel contactsListEl={contactsListEl} />
    </Slot>
  );
}
