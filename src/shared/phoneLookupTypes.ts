import type { CountryPreference } from './phoneNormalize';

export const SUGGESTIONS_STORAGE_KEY = 'mp_phone_suggestions_v1';

export type SuggestionSource = 'chat' | 'shortcode' | 'wikidata' | 'osm';

export interface PhoneSuggestionRecord {
  cacheKey: string;
  name?: string;
  category?: string;
  source?: SuggestionSource;
  status: 'found' | 'not_found';
  checkedAt: number;
  dismissed?: boolean;
}

export type PhoneSuggestionsMap = Record<string, PhoneSuggestionRecord>;

export interface LookupEnqueueItem {
  rawPhone: string;
  priority: 'high' | 'normal';
}

export interface LookupEnqueueMessage {
  type: 'PROTEXT_ENQUEUE_PHONE_LOOKUPS';
  items: LookupEnqueueItem[];
  countryPref: CountryPreference;
}

export interface LookupDismissMessage {
  type: 'PROTEXT_DISMISS_PHONE_SUGGESTION';
  cacheKey: string;
}

export interface LookupClearCacheMessage {
  type: 'PROTEXT_CLEAR_PHONE_SUGGESTION_CACHE';
}

export function formatSuggestionSourceLabel(source?: SuggestionSource): string {
  switch (source) {
    case 'chat':
      return 'From chat';
    case 'shortcode':
      return 'Short Code';
    case 'wikidata':
      return 'Wikidata';
    case 'osm':
      return 'OpenStreetMap';
    default:
      return 'Directory';
  }
}
