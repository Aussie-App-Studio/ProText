export type SupportedCountry = 'US' | 'GB' | 'AU' | 'CA' | 'NZ' | 'IE';
export type CountryPreference = 'auto' | SupportedCountry;
export type ResolvedCountry = SupportedCountry | 'OTHER';

export interface NormalizedPhone {
  raw: string;
  digits: string;
  cacheKey: string;
  isShortCode: boolean;
  country: ResolvedCountry;
  /** E.164 format when available, e.g. +14155550199, +442079460123, +61298765432 */
  e164: string;
  /** National format digits (e.g. 4155550199 for US, 02079460123 for UK, 0298765432 for AU) */
  nationalDigits: string;
  /** Common formatted strings for exact-match databases like Wikidata */
  variants: string[];
  /** Compact regex matching the significant digits with flexible punctuation for Overpass */
  overpassRegex: string;
  /** Optional ISO 3166-2 region code (e.g. "US-CA", "AU-NSW") to keep Overpass queries fast */
  isoRegion?: string;
  /** ISO 3166-1 alpha-2 country code when known */
  isoCountry?: string;
}

export const COUNTRY_OPTIONS: ReadonlyArray<{ value: CountryPreference; label: string }> = [
  { value: 'auto', label: 'Auto-detect (Timezone & Locale)' },
  { value: 'US', label: 'United States (+1)' },
  { value: 'GB', label: 'United Kingdom (+44)' },
  { value: 'AU', label: 'Australia (+61)' },
  { value: 'CA', label: 'Canada (+1)' },
  { value: 'NZ', label: 'New Zealand (+64)' },
  { value: 'IE', label: 'Ireland (+353)' }
];

const NANP_STATE_BY_AREA_CODE: Record<string, string> = {
  // California
  '209': 'US-CA', '213': 'US-CA', '279': 'US-CA', '310': 'US-CA', '323': 'US-CA', '341': 'US-CA',
  '408': 'US-CA', '415': 'US-CA', '424': 'US-CA', '442': 'US-CA', '510': 'US-CA', '530': 'US-CA',
  '559': 'US-CA', '562': 'US-CA', '619': 'US-CA', '626': 'US-CA', '628': 'US-CA', '650': 'US-CA',
  '657': 'US-CA', '661': 'US-CA', '669': 'US-CA', '707': 'US-CA', '714': 'US-CA', '747': 'US-CA',
  '760': 'US-CA', '805': 'US-CA', '818': 'US-CA', '820': 'US-CA', '831': 'US-CA', '858': 'US-CA',
  '909': 'US-CA', '916': 'US-CA', '925': 'US-CA', '949': 'US-CA', '951': 'US-CA',
  // New York
  '212': 'US-NY', '315': 'US-NY', '332': 'US-NY', '347': 'US-NY', '516': 'US-NY', '518': 'US-NY',
  '585': 'US-NY', '607': 'US-NY', '631': 'US-NY', '646': 'US-NY', '680': 'US-NY', '716': 'US-NY',
  '718': 'US-NY', '838': 'US-NY', '845': 'US-NY', '914': 'US-NY', '917': 'US-NY', '929': 'US-NY', '934': 'US-NY',
  // Texas
  '210': 'US-TX', '214': 'US-TX', '254': 'US-TX', '281': 'US-TX', '325': 'US-TX', '346': 'US-TX',
  '361': 'US-TX', '409': 'US-TX', '430': 'US-TX', '432': 'US-TX', '469': 'US-TX', '512': 'US-TX',
  '682': 'US-TX', '713': 'US-TX', '726': 'US-TX', '737': 'US-TX', '806': 'US-TX', '817': 'US-TX',
  '830': 'US-TX', '832': 'US-TX', '903': 'US-TX', '915': 'US-TX', '936': 'US-TX', '940': 'US-TX',
  '945': 'US-TX', '956': 'US-TX', '972': 'US-TX', '979': 'US-TX',
  // Florida
  '239': 'US-FL', '305': 'US-FL', '321': 'US-FL', '352': 'US-FL', '386': 'US-FL', '407': 'US-FL',
  '561': 'US-FL', '689': 'US-FL', '727': 'US-FL', '754': 'US-FL', '772': 'US-FL', '786': 'US-FL',
  '813': 'US-FL', '850': 'US-FL', '863': 'US-FL', '904': 'US-FL', '941': 'US-FL', '954': 'US-FL',
  // Illinois
  '217': 'US-IL', '224': 'US-IL', '309': 'US-IL', '312': 'US-IL', '331': 'US-IL', '447': 'US-IL',
  '618': 'US-IL', '630': 'US-IL', '708': 'US-IL', '773': 'US-IL', '779': 'US-IL', '815': 'US-IL', '847': 'US-IL', '872': 'US-IL',
  // Pennsylvania
  '215': 'US-PA', '223': 'US-PA', '267': 'US-PA', '272': 'US-PA', '412': 'US-PA', '445': 'US-PA',
  '484': 'US-PA', '570': 'US-PA', '610': 'US-PA', '717': 'US-PA', '724': 'US-PA', '814': 'US-PA', '878': 'US-PA',
  // Ohio
  '216': 'US-OH', '220': 'US-OH', '234': 'US-OH', '326': 'US-OH', '330': 'US-OH', '380': 'US-OH',
  '419': 'US-OH', '440': 'US-OH', '513': 'US-OH', '567': 'US-OH', '614': 'US-OH', '740': 'US-OH', '937': 'US-OH',
  // Georgia
  '229': 'US-GA', '404': 'US-GA', '470': 'US-GA', '478': 'US-GA', '678': 'US-GA', '706': 'US-GA',
  '762': 'US-GA', '770': 'US-GA', '912': 'US-GA', '943': 'US-GA',
  // North Carolina
  '252': 'US-NC', '336': 'US-NC', '704': 'US-NC', '743': 'US-NC', '828': 'US-NC', '910': 'US-NC', '919': 'US-NC', '980': 'US-NC', '984': 'US-NC',
  // Michigan
  '231': 'US-MI', '248': 'US-MI', '269': 'US-MI', '313': 'US-MI', '517': 'US-MI', '586': 'US-MI',
  '616': 'US-MI', '734': 'US-MI', '810': 'US-MI', '906': 'US-MI', '947': 'US-MI', '989': 'US-MI',
  // New Jersey
  '201': 'US-NJ', '551': 'US-NJ', '609': 'US-NJ', '640': 'US-NJ', '732': 'US-NJ', '848': 'US-NJ', '856': 'US-NJ', '862': 'US-NJ', '908': 'US-NJ', '973': 'US-NJ',
  // Virginia
  '276': 'US-VA', '434': 'US-VA', '540': 'US-VA', '571': 'US-VA', '703': 'US-VA', '757': 'US-VA', '804': 'US-VA',
  // Washington
  '206': 'US-WA', '253': 'US-WA', '360': 'US-WA', '425': 'US-WA', '509': 'US-WA', '564': 'US-WA',
  // Arizona
  '480': 'US-AZ', '520': 'US-AZ', '602': 'US-AZ', '623': 'US-AZ', '928': 'US-AZ',
  // Massachusetts
  '339': 'US-MA', '351': 'US-MA', '413': 'US-MA', '508': 'US-MA', '617': 'US-MA', '774': 'US-MA', '781': 'US-MA', '857': 'US-MA', '978': 'US-MA',
  // Tennessee
  '423': 'US-TN', '615': 'US-TN', '629': 'US-TN', '731': 'US-TN', '865': 'US-TN', '901': 'US-TN', '931': 'US-TN',
  // Indiana
  '219': 'US-IN', '260': 'US-IN', '317': 'US-IN', '463': 'US-IN', '574': 'US-IN', '765': 'US-IN', '812': 'US-IN', '930': 'US-IN',
  // Missouri
  '314': 'US-MO', '417': 'US-MO', '573': 'US-MO', '636': 'US-MO', '660': 'US-MO', '816': 'US-MO',
  // Maryland & DC
  '202': 'US-DC', '240': 'US-MD', '301': 'US-MD', '410': 'US-MD', '443': 'US-MD', '667': 'US-MD',
  // Wisconsin
  '262': 'US-WI', '414': 'US-WI', '534': 'US-WI', '608': 'US-WI', '715': 'US-WI', '920': 'US-WI',
  // Colorado
  '303': 'US-CO', '719': 'US-CO', '720': 'US-CO', '970': 'US-CO',
  // Minnesota
  '218': 'US-MN', '320': 'US-MN', '507': 'US-MN', '612': 'US-MN', '651': 'US-MN', '763': 'US-MN', '952': 'US-MN',
  // South Carolina
  '803': 'US-SC', '843': 'US-SC', '854': 'US-SC', '864': 'US-SC',
  // Alabama
  '205': 'US-AL', '251': 'US-AL', '256': 'US-AL', '334': 'US-AL', '659': 'US-AL', '938': 'US-AL',
  // Louisiana
  '225': 'US-LA', '318': 'US-LA', '337': 'US-LA', '504': 'US-LA', '985': 'US-LA',
  // Kentucky
  '270': 'US-KY', '364': 'US-KY', '502': 'US-KY', '606': 'US-KY', '859': 'US-KY',
  // Oregon
  '458': 'US-OR', '503': 'US-OR', '541': 'US-OR', '971': 'US-OR',
  // Oklahoma
  '405': 'US-OK', '539': 'US-OK', '580': 'US-OK', '918': 'US-OK',
  // Connecticut
  '203': 'US-CT', '475': 'US-CT', '860': 'US-CT', '959': 'US-CT',
  // Utah
  '385': 'US-UT', '435': 'US-UT', '801': 'US-UT',
  // Iowa
  '319': 'US-IA', '515': 'US-IA', '563': 'US-IA', '641': 'US-IA', '712': 'US-IA',
  // Nevada
  '702': 'US-NV', '725': 'US-NV', '775': 'US-NV',
  // Arkansas, Kansas, Mississippi, New Mexico, Nebraska, Idaho, Hawaii, Maine, NH, RI, MT, DE, SD, ND, AK, VT, WY, WV
  '479': 'US-AR', '501': 'US-AR', '870': 'US-AR',
  '316': 'US-KS', '620': 'US-KS', '785': 'US-KS', '913': 'US-KS',
  '228': 'US-MS', '601': 'US-MS', '662': 'US-MS', '769': 'US-MS',
  '505': 'US-NM', '575': 'US-NM',
  '308': 'US-NE', '402': 'US-NE', '531': 'US-NE',
  '208': 'US-ID', '986': 'US-ID',
  '808': 'US-HI', '207': 'US-ME', '603': 'US-NH', '401': 'US-RI', '406': 'US-MT',
  '302': 'US-DE', '605': 'US-SD', '701': 'US-ND', '907': 'US-AK', '802': 'US-VT', '307': 'US-WY',
  '304': 'US-WV', '681': 'US-WV',
  // Canada major area codes
  '204': 'CA-MB', '226': 'CA-ON', '236': 'CA-BC', '249': 'CA-ON', '250': 'CA-BC', '289': 'CA-ON',
  '306': 'CA-SK', '343': 'CA-ON', '365': 'CA-ON', '403': 'CA-AB', '416': 'CA-ON', '418': 'CA-QC',
  '431': 'CA-MB', '437': 'CA-ON', '438': 'CA-QC', '450': 'CA-QC', '506': 'CA-NB', '514': 'CA-QC',
  '519': 'CA-ON', '548': 'CA-ON', '579': 'CA-QC', '581': 'CA-QC', '587': 'CA-AB', '604': 'CA-BC',
  '613': 'CA-ON', '639': 'CA-SK', '647': 'CA-ON', '705': 'CA-ON', '709': 'CA-NL', '778': 'CA-BC',
  '780': 'CA-AB', '782': 'CA-NS', '807': 'CA-ON', '819': 'CA-QC', '825': 'CA-AB', '867': 'CA-YT',
  '873': 'CA-QC', '902': 'CA-NS', '905': 'CA-ON'
};

/**
 * Infers the user's country primarily from their IANA timezone (far more reliable
 * than navigator.language for UK/AU users running Chrome in en-US), falling back
 * to navigator.language and finally US.
 */
export function detectDefaultCountry(): SupportedCountry {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz.startsWith('Australia/')) return 'AU';
    if (tz === 'Europe/London' || tz === 'Europe/Belfast' || tz === 'Europe/Jersey' || tz === 'Europe/Guernsey' || tz === 'Europe/Isle_of_Man') return 'GB';
    if (tz === 'Europe/Dublin') return 'IE';
    if (tz === 'Pacific/Auckland' || tz === 'Pacific/Chatham') return 'NZ';
    if (
      tz === 'America/Toronto' ||
      tz === 'America/Vancouver' ||
      tz === 'America/Montreal' ||
      tz === 'America/Edmonton' ||
      tz === 'America/Winnipeg' ||
      tz === 'America/Halifax' ||
      tz === 'America/St_Johns' ||
      tz === 'America/Regina'
    ) {
      return 'CA';
    }
    if (tz.startsWith('America/') || tz === 'Pacific/Honolulu') return 'US';
  } catch {
    // Ignore Intl errors
  }

  try {
    const lang = (typeof navigator !== 'undefined' ? navigator.language : '') || '';
    const region = lang.split('-')[1]?.toUpperCase();
    if (region === 'AU') return 'AU';
    if (region === 'GB' || region === 'UK') return 'GB';
    if (region === 'CA') return 'CA';
    if (region === 'NZ') return 'NZ';
    if (region === 'IE') return 'IE';
    if (region === 'US') return 'US';
  } catch {
    // Ignore navigator errors
  }

  return 'US';
}

export function resolveCountryPreference(pref: CountryPreference | undefined): SupportedCountry {
  if (!pref || pref === 'auto') return detectDefaultCountry();
  return pref;
}

/**
 * Strict check for whether a conversation title is an unsaved raw phone number
 * or SMS short code (never matches names like "John Smith" or "~ Sarah").
 */
export function looksLikeRawPhoneOrShortCode(raw: string): boolean {
  const s = String(raw || '').trim();
  if (!s) return false;
  // Reject strings containing letters or Google's own "~ Suggested" prefix
  if (/[a-zA-Z~]/.test(s)) return false;
  // Must only contain digits and standard phone punctuation
  if (!/^[\d\s()+.\-\u00A0\u200E\u200F\u202A-\u202E]+$/.test(s)) return false;
  const digits = s.replace(/\D/g, '');
  return digits.length >= 5 && digits.length <= 15;
}

function buildFlexibleDigitsRegex(digits: string): string {
  // POSIX ERE-safe flexible punctuation matcher for Overpass QL
  return digits.split('').join('[ .()-]*');
}

/**
 * Normalizes a raw phone number or SMS short code into E.164, national variants,
 * country code, and Overpass regex/region metadata.
 */
export function normalizePhoneForLookup(
  raw: string,
  defaultCountryPref: CountryPreference = 'auto'
): NormalizedPhone | null {
  if (!looksLikeRawPhoneOrShortCode(raw)) return null;

  const trimmed = raw.trim().replace(/[\u200E\u200F\u202A-\u202E]/g, '');
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  const defaultCountry = resolveCountryPreference(defaultCountryPref);

  // 1. Short codes (5-6 digits without leading +, e.g. 24273, 729725, 131114)
  if (!hasPlus && digits.length >= 5 && digits.length <= 6) {
    return {
      raw: trimmed,
      digits,
      cacheKey: `sc:${defaultCountry}:${digits}`,
      isShortCode: true,
      country: defaultCountry,
      e164: '',
      nationalDigits: digits,
      variants: [digits],
      overpassRegex: buildFlexibleDigitsRegex(digits),
      isoCountry: defaultCountry
    };
  }

  // 2. Explicit international prefix (+...)
  let country: ResolvedCountry = defaultCountry;
  let e164 = '';
  let nationalDigits = digits;
  let isoCountry: string | undefined;
  let isoRegion: string | undefined;

  if (hasPlus) {
    e164 = `+${digits}`;
    if (digits.startsWith('1') && digits.length === 11) {
      nationalDigits = digits.slice(1);
      const ac = nationalDigits.slice(0, 3);
      isoRegion = NANP_STATE_BY_AREA_CODE[ac];
      country = isoRegion?.startsWith('CA-') ? 'CA' : 'US';
      isoCountry = country;
    } else if (digits.startsWith('44') && digits.length >= 11 && digits.length <= 12) {
      country = 'GB';
      isoCountry = 'GB';
      nationalDigits = '0' + digits.slice(2);
    } else if (digits.startsWith('61') && digits.length >= 10 && digits.length <= 11) {
      country = 'AU';
      isoCountry = 'AU';
      nationalDigits = '0' + digits.slice(2);
    } else if (digits.startsWith('64') && digits.length >= 9 && digits.length <= 11) {
      country = 'NZ';
      isoCountry = 'NZ';
      nationalDigits = '0' + digits.slice(2);
    } else if (digits.startsWith('353') && digits.length >= 10 && digits.length <= 12) {
      country = 'IE';
      isoCountry = 'IE';
      nationalDigits = '0' + digits.slice(3);
    } else {
      country = 'OTHER';
    }
  } else {
    // 3. Domestic number without leading +
    if (defaultCountry === 'US' || defaultCountry === 'CA') {
      if (digits.length === 11 && digits.startsWith('1')) {
        nationalDigits = digits.slice(1);
        e164 = `+${digits}`;
      } else if (digits.length === 10) {
        nationalDigits = digits;
        e164 = `+1${digits}`;
      } else {
        e164 = `+${digits}`;
      }
      if (nationalDigits.length === 10) {
        const ac = nationalDigits.slice(0, 3);
        isoRegion = NANP_STATE_BY_AREA_CODE[ac];
        country = isoRegion?.startsWith('CA-') ? 'CA' : defaultCountry;
      }
      isoCountry = country;
    } else if (defaultCountry === 'GB') {
      country = 'GB';
      isoCountry = 'GB';
      if (digits.startsWith('44') && digits.length >= 11) {
        e164 = `+${digits}`;
        nationalDigits = '0' + digits.slice(2);
      } else if (digits.startsWith('0') && digits.length >= 10 && digits.length <= 11) {
        nationalDigits = digits;
        e164 = `+44${digits.slice(1)}`;
      } else {
        e164 = `+44${digits}`;
        nationalDigits = `0${digits}`;
      }
    } else if (defaultCountry === 'AU') {
      country = 'AU';
      isoCountry = 'AU';
      if (digits.startsWith('61') && digits.length >= 10) {
        e164 = `+${digits}`;
        nationalDigits = '0' + digits.slice(2);
      } else if (digits.startsWith('0') && digits.length === 10) {
        nationalDigits = digits;
        e164 = `+61${digits.slice(1)}`;
      } else if ((digits.startsWith('1300') || digits.startsWith('1800')) && digits.length === 10) {
        nationalDigits = digits;
        e164 = `+61${digits}`;
      } else {
        e164 = `+61${digits}`;
        nationalDigits = digits;
      }
    } else if (defaultCountry === 'NZ') {
      country = 'NZ';
      isoCountry = 'NZ';
      if (digits.startsWith('64') && digits.length >= 9) {
        e164 = `+${digits}`;
        nationalDigits = '0' + digits.slice(2);
      } else if (digits.startsWith('0')) {
        nationalDigits = digits;
        e164 = `+64${digits.slice(1)}`;
      } else {
        e164 = `+64${digits}`;
        nationalDigits = digits;
      }
    } else if (defaultCountry === 'IE') {
      country = 'IE';
      isoCountry = 'IE';
      if (digits.startsWith('353') && digits.length >= 10) {
        e164 = `+${digits}`;
        nationalDigits = '0' + digits.slice(3);
      } else if (digits.startsWith('0')) {
        nationalDigits = digits;
        e164 = `+353${digits.slice(1)}`;
      } else {
        e164 = `+353${digits}`;
        nationalDigits = digits;
      }
    }
  }

  // Australian landline state scoping for faster Overpass queries
  if (country === 'AU' && nationalDigits.length === 10) {
    if (nationalDigits.startsWith('07')) isoRegion = 'AU-QLD';
    // Note: 02 covers NSW+ACT, 03 covers VIC+TAS, 08 covers WA+SA+NT, so we keep isoCountry = 'AU' for those
  }

  // Build common formatted variants for exact-match SPARQL (Wikidata P1329)
  const variantsSet = new Set<string>();
  if (e164) variantsSet.add(e164);

  if ((country === 'US' || country === 'CA') && nationalDigits.length === 10) {
    const a = nationalDigits.slice(0, 3);
    const b = nationalDigits.slice(3, 6);
    const c = nationalDigits.slice(6, 10);
    variantsSet.add(`+1-${a}-${b}-${c}`);
    variantsSet.add(`+1 ${a}-${b}-${c}`);
    variantsSet.add(`+1 ${a} ${b} ${c}`);
    variantsSet.add(`+1 (${a}) ${b}-${c}`);
    variantsSet.add(`${a}-${b}-${c}`);
    variantsSet.add(`(${a}) ${b}-${c}`);
  } else if (country === 'GB' && nationalDigits.startsWith('0') && nationalDigits.length >= 10) {
    const body = nationalDigits.slice(1);
    variantsSet.add(`+44 ${body}`);
    variantsSet.add(`+44-${body}`);
    if (body.startsWith('20') && body.length === 10) {
      // London: +44 20 7946 0123
      variantsSet.add(`+44 20 ${body.slice(2, 6)} ${body.slice(6)}`);
      variantsSet.add(`+44-20-${body.slice(2, 6)}-${body.slice(6)}`);
    } else if (body.length === 10) {
      variantsSet.add(`+44 ${body.slice(0, 4)} ${body.slice(4)}`);
      variantsSet.add(`+44 ${body.slice(0, 3)} ${body.slice(3, 6)} ${body.slice(6)}`);
    }
  } else if (country === 'AU') {
    if (nationalDigits.startsWith('0') && nationalDigits.length === 10) {
      const body = nationalDigits.slice(1); // 9 digits
      variantsSet.add(`+61 ${body[0]} ${body.slice(1, 5)} ${body.slice(5)}`);
      variantsSet.add(`+61-${body[0]}-${body.slice(1, 5)}-${body.slice(5)}`);
      variantsSet.add(`+61 ${body.slice(0, 3)} ${body.slice(3, 6)} ${body.slice(6)}`);
      variantsSet.add(`${nationalDigits.slice(0, 2)} ${nationalDigits.slice(2, 6)} ${nationalDigits.slice(6)}`);
    } else if ((nationalDigits.startsWith('1300') || nationalDigits.startsWith('1800')) && nationalDigits.length === 10) {
      variantsSet.add(`${nationalDigits.slice(0, 4)} ${nationalDigits.slice(4, 7)} ${nationalDigits.slice(7)}`);
      variantsSet.add(nationalDigits);
    }
  }

  // Overpass regex: match the significant local digits (without leading trunk 0 or country code)
  const coreForOverpass =
    (country === 'US' || country === 'CA') && nationalDigits.length === 10
      ? nationalDigits
      : nationalDigits.startsWith('0') && nationalDigits.length >= 9
      ? nationalDigits.slice(1)
      : digits.slice(-9);

  return {
    raw: trimmed,
    digits,
    cacheKey: e164 || digits,
    isShortCode: false,
    country,
    e164,
    nationalDigits,
    variants: Array.from(variantsSet),
    overpassRegex: buildFlexibleDigitsRegex(coreForOverpass),
    isoRegion,
    isoCountry
  };
}
