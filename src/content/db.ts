import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ContactRecipient } from './pro/parser';

export interface CachedMessage {
  id: string;
  text: string;
  outgoing: boolean;
  time?: string;
}

export interface CachedThread {
  conversationId: string;
  name: string;
  updatedAt: number;
  messages: CachedMessage[];
}

export interface Bookmark {
  id: string;
  conversationId?: string;
  contactName?: string;
  text: string;
  outgoing: boolean;
  savedAt: number;
}

export interface LocalAlias {
  conversationId: string; // ID or normalized phone
  alias: string;
  updatedAt: number;
}

export interface LocalNote {
  conversationId: string;
  notes: string;
  updatedAt: number;
}

export interface SmartRule {
  id: string;
  field: 'message_contains' | 'sender_contains';
  value: string;
}

export interface SmartTab {
  id: string;
  name: string;
  isSystem?: boolean;
  rules: SmartRule[];
  order: number;
}

// Pro Tier: Campaign, Templates & Automation interfaces
export interface Campaign {
  id: string;
  name: string;
  templateId?: string;
  templateText: string;
  total: number;
  sent: number;
  failed: number;
  status: 'draft' | 'running' | 'paused' | 'completed' | 'cancelled';
  minDelay: number;
  maxDelay: number;
  createdAt: number;
  startedAt?: number;
  endedAt?: number;
}

export interface CampaignLog {
  id: string;
  campaignId: string;
  name: string;
  phone: string;
  vars?: Record<string, string>;
  text: string;
  status: 'sent' | 'failed' | 'pending';
  error?: string;
  timestamp: number;
}

export interface MessageTemplate {
  id: string;
  title: string;
  body: string;
  updatedAt: number;
}

export interface AutoRule {
  id: string;
  name: string;
  keywords: string[];
  replyText: string;
  active: boolean;
  createdAt: number;
}

export interface ContactGroup {
  id: string;
  name: string;
  description?: string;
  contacts: ContactRecipient[];
  updatedAt: number;
}

export interface LocalFollowUp {
  conversationId: string;
  flagged: boolean;
  reminderLabel?: string;
  note?: string;
  updatedAt: number;
}

export interface StoredContact {
  phoneKey: string;
  phone: string;
  name: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  conversationId?: string;
  source?: 'manual' | 'planning-center' | 'csv' | 'google-contacts';
  notes?: string;
  updatedAt: number;
}

export interface ScheduledMessage {
  id: string;
  conversationId: string;
  contactName: string;
  text: string;
  scheduledFor: number;
  createdAt: number;
  status: 'scheduled' | 'sending' | 'delayed' | 'sent' | 'cancelled';
  lastAttemptAt?: number;
  delayReason?: 'phone_offline' | 'computer_asleep' | 'user_interrupted';
}

export function toPhoneKey(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length > 9 ? digits.slice(-9) : digits;
}

export const DEFAULT_CONTACT_GROUPS: ContactGroup[] = [
  {
    id: 'grp-worship',
    name: 'Worship Team',
    description: 'Sunday service musicians and vocalists',
    contacts: [
      { id: 'c1', name: 'David Singer', phone: '+15551234567', vars: { Name: 'David', Role: 'Vocalist' } },
      { id: 'c2', name: 'Hannah Keys', phone: '+15552345678', vars: { Name: 'Hannah', Role: 'Keyboard' } },
      { id: 'c3', name: 'Marcus Drum', phone: '+15553456789', vars: { Name: 'Marcus', Role: 'Drums' } }
    ],
    updatedAt: Date.now()
  },
  {
    id: 'grp-volunteers',
    name: 'Sunday Volunteers',
    description: 'Greeters, ushers, and setup team',
    contacts: [
      { id: 'c4', name: 'Sarah Miller', phone: '+15554567890', vars: { Name: 'Sarah', Role: 'Greeter' } },
      { id: 'c5', name: 'John Peterson', phone: '+15555678901', vars: { Name: 'John', Role: 'Usher' } },
      { id: 'c6', name: 'Grace Chen', phone: '+15556789012', vars: { Name: 'Grace', Role: 'Setup' } }
    ],
    updatedAt: Date.now()
  },
  {
    id: 'grp-youth',
    name: 'Youth Ministry Leaders',
    description: 'Friday youth night team',
    contacts: [
      { id: 'c7', name: 'Caleb Evans', phone: '+15557890123', vars: { Name: 'Caleb', Role: 'Youth Leader' } },
      { id: 'c8', name: 'Rachel Adams', phone: '+15558901234', vars: { Name: 'Rachel', Role: 'Youth Leader' } }
    ],
    updatedAt: Date.now()
  }
];

export const DEFAULT_TEMPLATES: MessageTemplate[] = [
  {
    id: 'tpl-1',
    title: 'Sunday Gathering Reminder',
    body: 'Hi {Name}, we look forward to seeing you this Sunday at 10:00 AM! Please let us know if you need anything or have any prayer requests.',
    updatedAt: Date.now()
  },
  {
    id: 'tpl-2',
    title: 'Volunteer & Serving Check-In',
    body: 'Hi {Name}, thank you so much for serving this week! Please let us know if you are still good to help or if you need someone to step in for you.',
    updatedAt: Date.now()
  },
  {
    id: 'tpl-3',
    title: 'Caring & Prayer Follow-Up',
    body: 'Hi {Name}, just checking in to see how you are doing this week. We are keeping you in our thoughts and prayers!',
    updatedAt: Date.now()
  }
];

export const DEFAULT_SMART_TABS: SmartTab[] = [
  { id: 'all', name: 'All', isSystem: true, rules: [], order: 0 },
  { id: 'unread', name: 'Unread', isSystem: true, rules: [], order: 1 },
  { id: 'needs_followup', name: '🚩 Follow-Up', isSystem: true, rules: [], order: 2 },
  {
    id: 'volunteers',
    name: 'Volunteers',
    rules: [
      { id: 'r1', field: 'message_contains', value: 'volunteer' },
      { id: 'r2', field: 'message_contains', value: 'roster' },
      { id: 'r3', field: 'message_contains', value: 'serve' },
      { id: 'r4', field: 'message_contains', value: 'team' }
    ],
    order: 4
  },
  {
    id: 'prayer',
    name: 'Prayer & Care',
    rules: [
      { id: 'r5', field: 'message_contains', value: 'pray' },
      { id: 'r6', field: 'message_contains', value: 'hospital' },
      { id: 'r7', field: 'message_contains', value: 'family' },
      { id: 'r8', field: 'message_contains', value: 'help' }
    ],
    order: 5
  },
  {
    id: 'reminders',
    name: 'Reminders & Codes',
    rules: [
      { id: 'r9', field: 'message_contains', value: 'reminder' },
      { id: 'r10', field: 'message_contains', value: 'code' },
      { id: 'r11', field: 'message_contains', value: 'verification' }
    ],
    order: 6
  }
];

interface MPSchema extends DBSchema {
  settings: { key: string; value: unknown };
  threads: { key: string; value: CachedThread };
  bookmarks: { key: string; value: Bookmark };
  aliases: { key: string; value: LocalAlias };
  notes: { key: string; value: LocalNote };
  smartTabs: { key: string; value: SmartTab };
  campaigns: { key: string; value: Campaign };
  campaignLogs: { key: string; value: CampaignLog; indexes: { byCampaignId: string } };
  templates: { key: string; value: MessageTemplate };
  autoRules: { key: string; value: AutoRule };
  contactGroups: { key: string; value: ContactGroup };
  followUps: { key: string; value: LocalFollowUp };
  contacts: { key: string; value: StoredContact };
  scheduledMessages: { key: string; value: ScheduledMessage };
}

const DB_NAME = 'messages-plus';
const DB_VERSION = 8;
let dbp: Promise<IDBPDatabase<MPSchema>> | null = null;

export function getDB() {
  return (dbp ??= openDB<MPSchema>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('settings');
      }
      if (oldVersion < 2) {
        db.createObjectStore('threads', { keyPath: 'conversationId' });
        db.createObjectStore('bookmarks', { keyPath: 'id' });
      }
      if (oldVersion < 3) {
        db.createObjectStore('aliases', { keyPath: 'conversationId' });
        db.createObjectStore('notes', { keyPath: 'conversationId' });
        const tabsStore = db.createObjectStore('smartTabs', { keyPath: 'id' });
        for (const t of DEFAULT_SMART_TABS) {
          tabsStore.put(t);
        }
      }
      if (oldVersion < 4) {
        db.createObjectStore('campaigns', { keyPath: 'id' });
        const logsStore = db.createObjectStore('campaignLogs', { keyPath: 'id' });
        logsStore.createIndex('byCampaignId', 'campaignId');
        const tplStore = db.createObjectStore('templates', { keyPath: 'id' });
        for (const tpl of DEFAULT_TEMPLATES) {
          tplStore.put(tpl);
        }
        db.createObjectStore('autoRules', { keyPath: 'id' });
      }
      if (oldVersion < 5) {
        const grpStore = db.createObjectStore('contactGroups', { keyPath: 'id' });
        for (const grp of DEFAULT_CONTACT_GROUPS) {
          grpStore.put(grp);
        }
      }
      if (oldVersion < 6) {
        db.createObjectStore('followUps', { keyPath: 'conversationId' });
      }
      if (oldVersion < 7) {
        db.createObjectStore('contacts', { keyPath: 'phoneKey' });
      }
      if (oldVersion < 8) {
        db.createObjectStore('scheduledMessages', { keyPath: 'id' });
      }
    }
  }));
}

export function isExtensionContextValid(): boolean {
  try {
    return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
}

function notifyAlarmSync(): void {
  if (isExtensionContextValid() && typeof chrome.runtime?.sendMessage === 'function') {
    try {
      chrome.runtime.sendMessage({ type: 'SCHEDULE_SYNC_ALARMS' })?.catch?.(() => {});
    } catch {}
  }
}

// Settings (stored in chrome.storage.local for cross-origin sync with welcome page, with IndexedDB fallback/mirror)
// Batched into a single preload on startup to avoid 8+ separate IPC and IndexedDB transactions.
let settingsMapPromise: Promise<Map<string, unknown>> | null = null;

function loadAllSettingsOnce(): Promise<Map<string, unknown>> {
  return (settingsMapPromise ??= (async () => {
    const map = new Map<string, unknown>();

    // 1. Load IndexedDB settings first as baseline in a single readonly cursor transaction
    try {
      const db = await getDB();
      const tx = db.transaction('settings', 'readonly');
      let cursor = await tx.store.openCursor();
      while (cursor) {
        if (cursor.value !== undefined) {
          map.set(String(cursor.key), cursor.value);
        }
        cursor = await cursor.continue();
      }
      await tx.done;
    } catch {}

    // 2. Overlay chrome.storage.local settings (authoritative for cross-tab sync)
    if (isExtensionContextValid() && chrome.storage?.local) {
      try {
        const all = await chrome.storage.local.get(null);
        if (all && typeof all === 'object') {
          for (const [k, v] of Object.entries(all)) {
            if (k.startsWith('setting_') && v !== undefined) {
              map.set(k.slice('setting_'.length), v);
            }
          }
        }
      } catch {}
    }

    return map;
  })());
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const map = await loadAllSettingsOnce();
  if (map.has(key)) {
    return map.get(key) as T;
  }
  return fallback;
}

export async function setSetting(key: string, value: unknown) {
  const storageKey = `setting_${key}`;
  if (settingsMapPromise) {
    void settingsMapPromise.then(m => m.set(key, value));
  }
  if (isExtensionContextValid() && chrome.storage?.local) {
    try {
      await chrome.storage.local.set({ [storageKey]: value });
    } catch {}
  }
  try {
    await (await getDB()).put('settings', value, key);
  } catch {}
}

const MAX_CACHED_THREADS = 80;

// Thread history caching (for Quick Peek)
export async function saveThreadHistory(conversationId: string, name: string, messages: CachedMessage[]) {
  if (!conversationId) return;
  const db = await getDB();
  await db.put('threads', {
    conversationId,
    name,
    updatedAt: Date.now(),
    messages: messages.slice(-20)
  });

  const total = await db.count('threads');
  if (total > MAX_CACHED_THREADS) {
    const tx = db.transaction('threads', 'readwrite');
    const all = await tx.store.getAll();
    if (all.length > MAX_CACHED_THREADS) {
      all.sort((a, b) => a.updatedAt - b.updatedAt);
      const excess = all.length - MAX_CACHED_THREADS;
      for (let i = 0; i < excess; i++) {
        void tx.store.delete(all[i].conversationId);
      }
    }
    await tx.done;
  }
}

export async function getThreadHistory(conversationId: string): Promise<CachedThread | undefined> {
  if (!conversationId) return undefined;
  const db = await getDB();
  return db.get('threads', conversationId);
}

// Bookmarks
export async function saveBookmark(b: Bookmark) {
  const db = await getDB();
  await db.put('bookmarks', b);
}

export async function removeBookmark(id: string) {
  const db = await getDB();
  await db.delete('bookmarks', id);
}

export async function getAllBookmarks(): Promise<Bookmark[]> {
  const db = await getDB();
  return db.getAll('bookmarks');
}

export async function isBookmarked(id: string): Promise<boolean> {
  const db = await getDB();
  const res = await db.get('bookmarks', id);
  return !!res;
}

// CRM Aliases
export async function saveAlias(conversationId: string, alias: string) {
  const db = await getDB();
  if (!alias.trim()) {
    await db.delete('aliases', conversationId);
  } else {
    await db.put('aliases', {
      conversationId,
      alias: alias.trim(),
      updatedAt: Date.now()
    });
  }
}

export async function getAlias(conversationId: string): Promise<string | undefined> {
  const db = await getDB();
  const rec = await db.get('aliases', conversationId);
  return rec?.alias;
}

export async function getAllAliases(): Promise<Record<string, string>> {
  const db = await getDB();
  const list = await db.getAll('aliases');
  const map: Record<string, string> = {};
  list.forEach(a => {
    map[a.conversationId] = a.alias;
  });
  return map;
}

// CRM Notes
export async function saveNote(conversationId: string, notes: string) {
  const db = await getDB();
  await db.put('notes', {
    conversationId,
    notes,
    updatedAt: Date.now()
  });
}

export async function getNote(conversationId: string): Promise<string> {
  const db = await getDB();
  const rec = await db.get('notes', conversationId);
  return rec?.notes || '';
}

// Smart Tabs
export async function getSmartTabs(): Promise<SmartTab[]> {
  const db = await getDB();
  const tabs = await db.getAll('smartTabs');
  if (!tabs || tabs.length === 0) {
    for (const t of DEFAULT_SMART_TABS) {
      await db.put('smartTabs', t);
    }
    return DEFAULT_SMART_TABS;
  }
  // Ensure needs_followup system tab exists for existing users
  if (!tabs.some(t => t.id === 'needs_followup')) {
    const followUpTab: SmartTab = { id: 'needs_followup', name: '🚩 Follow-Up', isSystem: true, rules: [], order: 2 };
    await db.put('smartTabs', followUpTab);
    tabs.push(followUpTab);
  }
  return tabs.sort((a, b) => a.order - b.order);
}

export async function saveSmartTab(tab: SmartTab) {
  const db = await getDB();
  await db.put('smartTabs', tab);
}

export async function deleteSmartTab(id: string) {
  const db = await getDB();
  await db.delete('smartTabs', id);
}

// Campaigns CRUD
export async function getCampaigns(): Promise<Campaign[]> {
  const db = await getDB();
  const list = await db.getAll('campaigns');
  return list.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getCampaign(id: string): Promise<Campaign | undefined> {
  const db = await getDB();
  return db.get('campaigns', id);
}

export async function saveCampaign(campaign: Campaign) {
  const db = await getDB();
  await db.put('campaigns', campaign);
}

export async function deleteCampaign(id: string) {
  const db = await getDB();
  await db.delete('campaigns', id);
  // Also clean up logs for this campaign
  const tx = db.transaction('campaignLogs', 'readwrite');
  const index = tx.store.index('byCampaignId');
  let cursor = await index.openCursor(id);
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
  await tx.done;
}

// Campaign Logs CRUD
export async function getCampaignLogs(campaignId: string): Promise<CampaignLog[]> {
  const db = await getDB();
  const logs = await db.getAllFromIndex('campaignLogs', 'byCampaignId', campaignId);
  return logs.sort((a, b) => a.timestamp - b.timestamp);
}

export async function saveCampaignLog(log: CampaignLog) {
  const db = await getDB();
  await db.put('campaignLogs', log);
}

// Templates CRUD
export async function getTemplates(): Promise<MessageTemplate[]> {
  const db = await getDB();
  const list = await db.getAll('templates');
  if (!list || list.length === 0) {
    for (const t of DEFAULT_TEMPLATES) {
      await db.put('templates', t);
    }
    return DEFAULT_TEMPLATES;
  }
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveTemplate(tpl: MessageTemplate) {
  const db = await getDB();
  await db.put('templates', tpl);
}

export async function deleteTemplate(id: string) {
  const db = await getDB();
  await db.delete('templates', id);
}

// Auto-Responder Rules CRUD
export async function getAutoRules(): Promise<AutoRule[]> {
  const db = await getDB();
  return db.getAll('autoRules');
}

export async function saveAutoRule(rule: AutoRule) {
  const db = await getDB();
  await db.put('autoRules', rule);
}

export async function deleteAutoRule(id: string) {
  const db = await getDB();
  await db.delete('autoRules', id);
}

// Contact Groups CRUD
export async function getContactGroups(): Promise<ContactGroup[]> {
  const db = await getDB();
  const list = await db.getAll('contactGroups');
  if (!list || list.length === 0) {
    for (const g of DEFAULT_CONTACT_GROUPS) {
      await db.put('contactGroups', g);
    }
    return DEFAULT_CONTACT_GROUPS;
  }
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveContactGroup(group: ContactGroup) {
  const db = await getDB();
  await db.put('contactGroups', group);
}

export async function deleteContactGroup(id: string) {
  const db = await getDB();
  await db.delete('contactGroups', id);
}

// Follow-Up Flags CRUD
export async function getFollowUps(): Promise<Record<string, LocalFollowUp>> {
  const db = await getDB();
  const list = await db.getAll('followUps');
  const map: Record<string, LocalFollowUp> = {};
  list.forEach(f => {
    if (f.flagged) map[f.conversationId] = f;
  });
  return map;
}

export async function getFollowUp(conversationId: string): Promise<LocalFollowUp | undefined> {
  const db = await getDB();
  return db.get('followUps', conversationId);
}

export async function saveFollowUp(followUp: LocalFollowUp) {
  const db = await getDB();
  await db.put('followUps', followUp);
}

export async function toggleFollowUp(
  conversationId: string,
  reminderLabel?: string,
  note?: string
): Promise<LocalFollowUp> {
  const db = await getDB();
  const existing = await db.get('followUps', conversationId);
  const flagged = existing ? !existing.flagged : true;
  const updated: LocalFollowUp = {
    conversationId,
    flagged,
    reminderLabel: reminderLabel ?? existing?.reminderLabel,
    note: note ?? existing?.note,
    updatedAt: Date.now()
  };
  await db.put('followUps', updated);
  return updated;
}

// Contact Directory CRUD
export async function saveStoredContact(
  contact: Omit<StoredContact, 'phoneKey' | 'updatedAt'> & { phoneKey?: string; updatedAt?: number }
) {
  const db = await getDB();
  const phoneKey = contact.phoneKey || toPhoneKey(contact.phone);
  if (!phoneKey) return null;
  const stored: StoredContact = {
    ...contact,
    phoneKey,
    updatedAt: contact.updatedAt || Date.now()
  };
  await db.put('contacts', stored);
  return stored;
}

export async function getStoredContact(rawPhone: string): Promise<StoredContact | undefined> {
  const key = toPhoneKey(rawPhone);
  if (!key) return undefined;
  const db = await getDB();
  return db.get('contacts', key);
}

export async function getAllStoredContacts(): Promise<Record<string, StoredContact>> {
  const db = await getDB();
  const list = await db.getAll('contacts');
  const map: Record<string, StoredContact> = {};
  for (const c of list) {
    map[c.phoneKey] = c;
  }
  return map;
}

export async function deleteStoredContact(rawPhone: string) {
  const key = toPhoneKey(rawPhone);
  if (!key) return;
  const db = await getDB();
  await db.delete('contacts', key);
}

// Scheduled Messages Storage (chrome.storage.local primary with IndexedDB mirror & alarm synchronization)
export const SCHEDULED_STORAGE_KEY = 'scheduled_messages';

export async function getScheduledMessages(): Promise<ScheduledMessage[]> {
  // 1. Try reading from chrome.storage.local (shared with background service worker alarms)
  if (isExtensionContextValid() && chrome.storage?.local) {
    try {
      const data = await chrome.storage.local.get(SCHEDULED_STORAGE_KEY);
      const list = data[SCHEDULED_STORAGE_KEY] as ScheduledMessage[] | undefined;
      if (Array.isArray(list)) {
        return list
          .filter(m => m.status === 'scheduled' || m.status === 'delayed' || m.status === 'sending')
          .sort((a, b) => a.scheduledFor - b.scheduledFor);
      }
    } catch (err: any) {
      if (!err?.message?.includes('Extension context invalidated')) {
        console.warn('[ProText] chrome.storage.local read failed, falling back to IndexedDB:', err);
      }
    }
  }

  // 2. Fallback to IndexedDB (and migrate any existing scheduled messages over to chrome.storage.local)
  try {
    const db = await getDB();
    const list = await db.getAll('scheduledMessages');
    const valid = list
      .filter(m => m.status === 'scheduled' || m.status === 'delayed' || m.status === 'sending')
      .sort((a, b) => a.scheduledFor - b.scheduledFor);

    if (valid.length > 0 && isExtensionContextValid() && chrome.storage?.local) {
      void chrome.storage.local.set({ [SCHEDULED_STORAGE_KEY]: valid })?.catch?.(() => {});
      notifyAlarmSync();
    }
    return valid;
  } catch (err) {
    console.warn('[ProText] IndexedDB read failed:', err);
    return [];
  }
}

export async function saveScheduledMessage(msg: ScheduledMessage): Promise<ScheduledMessage> {
  // 1. Persist to chrome.storage.local
  if (isExtensionContextValid() && chrome.storage?.local) {
    try {
      const data = await chrome.storage.local.get(SCHEDULED_STORAGE_KEY);
      const list: ScheduledMessage[] = Array.isArray(data[SCHEDULED_STORAGE_KEY]) ? data[SCHEDULED_STORAGE_KEY] : [];
      const idx = list.findIndex(m => m.id === msg.id);
      if (idx >= 0) {
        list[idx] = msg;
      } else {
        list.push(msg);
      }
      await chrome.storage.local.set({ [SCHEDULED_STORAGE_KEY]: list });
    } catch (e: any) {
      if (!e?.message?.includes('Extension context invalidated')) {
        console.warn('[ProText] chrome.storage.local write failed:', e);
      }
    }
  }

  // 2. Mirror into IndexedDB for persistence & offline backup
  try {
    const db = await getDB();
    await db.put('scheduledMessages', msg);
  } catch (e) {
    console.warn('[ProText] IndexedDB mirror write failed:', e);
  }

  return msg;
}

export async function deleteScheduledMessage(id: string): Promise<void> {
  // 1. Remove from chrome.storage.local
  if (isExtensionContextValid() && chrome.storage?.local) {
    try {
      const data = await chrome.storage.local.get(SCHEDULED_STORAGE_KEY);
      const list: ScheduledMessage[] = Array.isArray(data[SCHEDULED_STORAGE_KEY]) ? data[SCHEDULED_STORAGE_KEY] : [];
      const filtered = list.filter(m => m.id !== id);
      await chrome.storage.local.set({ [SCHEDULED_STORAGE_KEY]: filtered });
    } catch (e: any) {
      if (!e?.message?.includes('Extension context invalidated')) {
        console.warn('[ProText] chrome.storage.local delete failed:', e);
      }
    }
  }

  // 2. Remove from IndexedDB
  try {
    const db = await getDB();
    await db.delete('scheduledMessages', id);
  } catch (e) {
    console.warn('[ProText] IndexedDB delete failed:', e);
  }
}

export async function importStoredContacts(
  newContacts: Array<{ name: string; phone: string; email?: string; source?: string }>
): Promise<number> {
  const db = await getDB();
  const tx = db.transaction('contacts', 'readwrite');
  const now = Date.now();
  let count = 0;
  for (const c of newContacts) {
    const phoneKey = toPhoneKey(c.phone);
    const trimmedName = c.name.trim();
    if (!phoneKey || !trimmedName) continue;
    const existing = await tx.store.get(phoneKey);
    const parts = trimmedName.split(/\s+/);
    const firstName = parts[0] || '';
    const lastName = parts.slice(1).join(' ');
    await tx.store.put({
      phoneKey,
      phone: c.phone,
      name: trimmedName,
      firstName: firstName || existing?.firstName,
      lastName: lastName || existing?.lastName,
      email: c.email || existing?.email,
      source: (c.source as any) || existing?.source || 'planning-center',
      updatedAt: now
    });
    count++;
  }
  await tx.done;
  return count;
}

// Data Backup & Restore
export interface MessagesPlusBackup {
  app: 'Messages+' | 'ProText';
  version: number;
  exportedAt: number;
  data: {
    settings?: Array<{ key: string; value: unknown }>;
    aliases?: LocalAlias[];
    notes?: LocalNote[];
    followUps?: LocalFollowUp[];
    bookmarks?: Bookmark[];
    templates?: MessageTemplate[];
    contactGroups?: ContactGroup[];
    smartTabs?: SmartTab[];
    autoRules?: AutoRule[];
    contacts?: StoredContact[];
  };
}

export async function exportAllData(): Promise<MessagesPlusBackup> {
  const db = await getDB();
  const settingsKeys = await db.getAllKeys('settings');
  const settingsList: Array<{ key: string; value: unknown }> = [];
  for (const k of settingsKeys) {
    const val = await db.get('settings', k);
    settingsList.push({ key: String(k), value: val });
  }

  const aliases = await db.getAll('aliases');
  const notes = await db.getAll('notes');
  const followUps = await db.getAll('followUps');
  const bookmarks = await db.getAll('bookmarks');
  const templates = await db.getAll('templates');
  const contactGroups = await db.getAll('contactGroups');
  const smartTabs = await db.getAll('smartTabs');
  const autoRules = await db.getAll('autoRules');
  const contacts = await db.getAll('contacts');

  return {
    app: 'ProText',
    version: 1,
    exportedAt: Date.now(),
    data: {
      settings: settingsList,
      aliases,
      notes,
      followUps,
      bookmarks,
      templates,
      contactGroups,
      smartTabs,
      autoRules,
      contacts
    }
  };
}

export async function importAllData(backup: MessagesPlusBackup): Promise<{
  counts: Record<string, number>;
}> {
  const db = await getDB();
  const counts: Record<string, number> = {};

  if (backup.data.settings && Array.isArray(backup.data.settings) && backup.data.settings.length > 0) {
    const storageBatch: Record<string, unknown> = {};
    const tx = db.transaction('settings', 'readwrite');
    for (const item of backup.data.settings) {
      const k = String(item.key);
      storageBatch[`setting_${k}`] = item.value;
      void tx.store.put(item.value, k);
    }
    await tx.done;
    if (settingsMapPromise) {
      void settingsMapPromise.then(m => {
        for (const item of backup.data.settings!) {
          m.set(String(item.key), item.value);
        }
      });
    }
    if (isExtensionContextValid() && chrome.storage?.local) {
      try {
        await chrome.storage.local.set(storageBatch);
      } catch {}
    }
    counts.settings = backup.data.settings.length;
  }

  const putAll = async <
    S extends
      | 'aliases'
      | 'notes'
      | 'followUps'
      | 'bookmarks'
      | 'templates'
      | 'contactGroups'
      | 'smartTabs'
      | 'autoRules'
      | 'contacts'
  >(
    storeName: S,
    items: MPSchema[S]['value'][] | undefined
  ) => {
    if (!items || !Array.isArray(items)) return;
    if (items.length > 0) {
      const tx = db.transaction(storeName, 'readwrite');
      for (const item of items) {
        void tx.store.put(item);
      }
      await tx.done;
    }
    counts[storeName] = items.length;
  };

  await putAll('aliases', backup.data.aliases);
  await putAll('notes', backup.data.notes);
  await putAll('followUps', backup.data.followUps);
  await putAll('bookmarks', backup.data.bookmarks);
  await putAll('templates', backup.data.templates);
  await putAll('contactGroups', backup.data.contactGroups);
  await putAll('smartTabs', backup.data.smartTabs);
  await putAll('autoRules', backup.data.autoRules);
  await putAll('contacts', backup.data.contacts);

  return { counts };
}
