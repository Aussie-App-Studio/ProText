import {
  normalizePhoneForLookup,
  type CountryPreference,
  type NormalizedPhone
} from '../shared/phoneNormalize';
import { lookupShortCode } from '../shared/shortcodes';
import {
  SUGGESTIONS_STORAGE_KEY,
  type LookupEnqueueItem,
  type PhoneSuggestionRecord,
  type PhoneSuggestionsMap,
  type SuggestionSource
} from '../shared/phoneLookupTypes';

const FOUND_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MISS_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const MAX_CACHE_ENTRIES = 600;

const HIGH_PRIORITY_DELAY_MS = 350;
const NORMAL_PRIORITY_DELAY_MS = 2600;
const OVERPASS_MIN_GAP_MS = 4500;

interface QueueTask {
  normalized: NormalizedPhone;
  priority: 'high' | 'normal';
}

interface LookupHit {
  name: string;
  category?: string;
  source: SuggestionSource;
}

const pendingQueue = new Map<string, QueueTask>();
let isProcessing = false;
let nextOverpassAllowedAt = 0;
let overpassBackoffMs = 0;
let wikidataBackoffUntil = 0;

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function cleanCategoryLabel(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/_/g, ' ').trim();
  if (!cleaned) return undefined;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function loadCache(): Promise<PhoneSuggestionsMap> {
  try {
    if (typeof chrome === 'undefined' || !chrome.storage?.local) return {};
    const data = await chrome.storage.local.get(SUGGESTIONS_STORAGE_KEY);
    const map = data[SUGGESTIONS_STORAGE_KEY];
    return map && typeof map === 'object' ? (map as PhoneSuggestionsMap) : {};
  } catch {
    return {};
  }
}

async function saveCacheRecord(record: PhoneSuggestionRecord): Promise<void> {
  try {
    if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
    const cache = await loadCache();
    const existing = cache[record.cacheKey];
    cache[record.cacheKey] = {
      ...record,
      dismissed: existing?.dismissed || record.dismissed
    };

    // Trim oldest non-dismissed entries if cache grows large
    const keys = Object.keys(cache);
    if (keys.length > MAX_CACHE_ENTRIES) {
      const evictable = keys
        .map(k => cache[k])
        .filter(r => !r.dismissed)
        .sort((a, b) => a.checkedAt - b.checkedAt);
      const excess = keys.length - MAX_CACHE_ENTRIES;
      for (let i = 0; i < excess && i < evictable.length; i++) {
        delete cache[evictable[i].cacheKey];
      }
    }

    await chrome.storage.local.set({ [SUGGESTIONS_STORAGE_KEY]: cache });
  } catch (err) {
    console.warn('[ProText PhoneLookup] Cache write failed:', err);
  }
}

function isCacheFresh(rec: PhoneSuggestionRecord | undefined): boolean {
  if (!rec) return false;
  if (rec.dismissed) return true;
  const age = Date.now() - rec.checkedAt;
  return rec.status === 'found' ? age < FOUND_TTL_MS : age < MISS_TTL_MS;
}

/** Source 2: Wikidata SPARQL (P1329 telephone number) — exact indexed match */
async function queryWikidata(norm: NormalizedPhone): Promise<LookupHit | null> {
  if (Date.now() < wikidataBackoffUntil) return null;
  if (!norm.variants || norm.variants.length === 0) return null;

  const escapedValues = norm.variants
    .slice(0, 8)
    .map(v => `"${v.replace(/["\\]/g, '')}"`)
    .join(' ');

  const sparql = `
    SELECT ?itemLabel ?desc WHERE {
      VALUES ?phone { ${escapedValues} }
      ?item wdt:P1329 ?phone .
      OPTIONAL { ?item schema:description ?desc . FILTER(LANG(?desc) = "en") }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    } LIMIT 1
  `.trim();

  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`;

  try {
    const res = await fetchWithTimeout(
      url,
      {
        headers: {
          Accept: 'application/sparql-results+json'
        }
      },
      8000
    );

    if (res.status === 429 || res.status === 503) {
      wikidataBackoffUntil = Date.now() + 60_000;
      return null;
    }
    if (!res.ok) return null;

    const json = await res.json();
    const binding = json?.results?.bindings?.[0];
    const label = binding?.itemLabel?.value?.trim();
    if (!label || /^Q\d+$/.test(label)) return null;

    return {
      name: label,
      category: cleanCategoryLabel(binding?.desc?.value?.slice(0, 40)),
      source: 'wikidata'
    };
  } catch {
    return null;
  }
}

/** Source 4: OpenStreetMap Overpass API — scoped to state/country for fast, polite queries */
async function queryOpenStreetMap(norm: NormalizedPhone): Promise<LookupHit | null> {
  // Scope query to avoid slow global scans:
  // - For US/CA, require an area-code state/province (skip toll-free 800/888)
  // - For GB/AU/NZ/IE, use ISO region if available, otherwise country
  let areaSelector = '';
  if (norm.isoRegion) {
    areaSelector = `area["ISO3166-2"="${norm.isoRegion}"]->.a;`;
  } else if (norm.isoCountry && norm.isoCountry !== 'US' && norm.isoCountry !== 'CA') {
    areaSelector = `area["ISO3166-1"="${norm.isoCountry}"]->.a;`;
  } else {
    return null;
  }

  const now = Date.now();
  if (now < nextOverpassAllowedAt) {
    await sleep(nextOverpassAllowedAt - now);
  }

  const regex = norm.overpassRegex;
  const query = `
[out:json][timeout:10];
${areaSelector}
(
  node["name"]["phone"~"${regex}"](area.a);
  node["name"]["contact:phone"~"${regex}"](area.a);
  way["name"]["phone"~"${regex}"](area.a);
  way["name"]["contact:phone"~"${regex}"](area.a);
);
out tags 3;
  `.trim();

  nextOverpassAllowedAt = Date.now() + OVERPASS_MIN_GAP_MS;

  try {
    const res = await fetchWithTimeout(
      'https://overpass-api.de/api/interpreter',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: `data=${encodeURIComponent(query)}`
      },
      12000
    );

    if (res.status === 429 || res.status === 504) {
      overpassBackoffMs = overpassBackoffMs ? Math.min(overpassBackoffMs * 2, 180_000) : 30_000;
      nextOverpassAllowedAt = Date.now() + overpassBackoffMs;
      return null;
    }

    overpassBackoffMs = 0;
    if (!res.ok) return null;

    const json = await res.json();
    const elements = Array.isArray(json?.elements) ? json.elements : [];
    const match = elements.find((el: any) => el?.tags?.name);
    if (!match) return null;

    const tags = match.tags;
    const rawCat = tags.healthcare || tags.amenity || tags.shop || tags.office || tags.tourism;
    return {
      name: String(tags.name).trim(),
      category: cleanCategoryLabel(rawCat),
      source: 'osm'
    };
  } catch {
    return null;
  }
}

async function resolveExternalWaterfall(norm: NormalizedPhone): Promise<LookupHit | null> {
  // 1. Wikidata SPARQL (fast exact indexed match for organizations, hospitals, gov, banks)
  const wikiHit = await queryWikidata(norm);
  if (wikiHit) return wikiHit;

  // 2. OpenStreetMap Overpass (regional local business & venue fallback)
  const osmHit = await queryOpenStreetMap(norm);
  if (osmHit) return osmHit;

  return null;
}

function dequeueNext(): QueueTask | undefined {
  // Pick first high-priority task if any, otherwise oldest normal task
  for (const [key, task] of pendingQueue.entries()) {
    if (task.priority === 'high') {
      pendingQueue.delete(key);
      return task;
    }
  }
  const firstEntry = pendingQueue.entries().next();
  if (firstEntry.done) return undefined;
  const [key, task] = firstEntry.value;
  pendingQueue.delete(key);
  return task;
}

async function processQueue(): Promise<void> {
  if (isProcessing) return;
  isProcessing = true;

  try {
    while (pendingQueue.size > 0) {
      const task = dequeueNext();
      if (!task) break;

      // Re-check cache in case another call already resolved it
      const cache = await loadCache();
      if (isCacheFresh(cache[task.normalized.cacheKey])) {
        continue;
      }

      // Polite background pacing so extension stays snappy and lightweight
      await sleep(task.priority === 'high' ? HIGH_PRIORITY_DELAY_MS : NORMAL_PRIORITY_DELAY_MS);

      const hit = await resolveExternalWaterfall(task.normalized);
      if (hit) {
        await saveCacheRecord({
          cacheKey: task.normalized.cacheKey,
          name: hit.name,
          category: hit.category,
          source: hit.source,
          status: 'found',
          checkedAt: Date.now()
        });
      } else {
        await saveCacheRecord({
          cacheKey: task.normalized.cacheKey,
          status: 'not_found',
          checkedAt: Date.now()
        });
      }
    }
  } finally {
    isProcessing = false;
    if (pendingQueue.size > 0) {
      void processQueue();
    }
  }
}

/**
 * Enqueues raw phone numbers for low-priority background lookup.
 * Short codes resolve synchronously and immediately into the cache.
 */
export async function enqueuePhoneLookups(
  items: LookupEnqueueItem[],
  countryPref: CountryPreference = 'auto'
): Promise<void> {
  if (!Array.isArray(items) || items.length === 0) return;

  const cache = await loadCache();
  let queuedExternal = false;

  for (const item of items) {
    const norm = normalizePhoneForLookup(item.rawPhone, countryPref);
    if (!norm) continue;

    if (isCacheFresh(cache[norm.cacheKey])) continue;

    // Step 1: Instant offline short code check (handles 5-6 digit codes and AU 1300/1800)
    const scHit = lookupShortCode(norm.nationalDigits, norm.country) || lookupShortCode(norm.digits, norm.country);
    if (scHit) {
      const rec: PhoneSuggestionRecord = {
        cacheKey: norm.cacheKey,
        name: scHit.name,
        category: scHit.category,
        source: 'shortcode',
        status: 'found',
        checkedAt: Date.now()
      };
      cache[norm.cacheKey] = rec;
      await saveCacheRecord(rec);
      continue;
    }

    // Never send 5-6 digit short codes to external APIs
    if (norm.isShortCode) {
      const rec: PhoneSuggestionRecord = {
        cacheKey: norm.cacheKey,
        status: 'not_found',
        checkedAt: Date.now()
      };
      cache[norm.cacheKey] = rec;
      await saveCacheRecord(rec);
      continue;
    }

    // Add or upgrade priority in the background queue
    const existing = pendingQueue.get(norm.cacheKey);
    if (!existing || (item.priority === 'high' && existing.priority !== 'high')) {
      pendingQueue.set(norm.cacheKey, {
        normalized: norm,
        priority: item.priority
      });
      queuedExternal = true;
    }
  }

  if (queuedExternal && !isProcessing) {
    void processQueue();
  }
}

export async function dismissPhoneSuggestion(cacheKey: string): Promise<void> {
  if (!cacheKey) return;
  const cache = await loadCache();
  const existing = cache[cacheKey];
  cache[cacheKey] = {
    cacheKey,
    name: existing?.name,
    category: existing?.category,
    source: existing?.source,
    status: existing?.status || 'not_found',
    checkedAt: Date.now(),
    dismissed: true
  };
  await chrome.storage.local.set({ [SUGGESTIONS_STORAGE_KEY]: cache });
}

export async function clearPhoneSuggestionCache(): Promise<void> {
  pendingQueue.clear();
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.remove(SUGGESTIONS_STORAGE_KEY);
  }
}
