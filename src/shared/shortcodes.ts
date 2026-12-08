import type { ResolvedCountry } from './phoneNormalize';

export interface ShortCodeEntry {
  name: string;
  category?: string;
}

/**
 * Curated, high-confidence, single-brand SMS short codes & well-known service numbers.
 * Intentionally excludes shared aggregator short codes (like 22395 or 89203) that are
 * reused by hundreds of unrelated companies so we never show misleading names.
 */
const US_SHORT_CODES: Record<string, ShortCodeEntry> = {
  // Tech & Platforms
  '22000': { name: 'Google', category: 'Tech' },
  '224444': { name: 'Google', category: 'Tech' },
  '27753': { name: 'Apple', category: 'Tech' },
  '262966': { name: 'Amazon', category: 'Shopping' },
  '732873': { name: 'Microsoft', category: 'Tech' },
  '32665': { name: 'Meta / Facebook', category: 'Social' },
  '40404': { name: 'X (Twitter)', category: 'Social' },
  '26462': { name: 'Coinbase', category: 'Finance' },
  '729725': { name: 'PayPal', category: 'Finance' },
  '86753': { name: 'Venmo', category: 'Finance' },

  // Banks & Cards (US)
  '24273': { name: 'Chase Bank', category: 'Banking' },
  '242733': { name: 'Chase Fraud Alerts', category: 'Banking' },
  '72166': { name: 'Chase', category: 'Banking' },
  '692632': { name: 'Bank of America', category: 'Banking' },
  '322632': { name: 'Bank of America', category: 'Banking' },
  '93557': { name: 'Wells Fargo', category: 'Banking' },
  '93733': { name: 'Wells Fargo', category: 'Banking' },
  '692484': { name: 'Citi', category: 'Banking' },
  '227898': { name: 'Capital One', category: 'Banking' },
  '263987': { name: 'American Express', category: 'Banking' },
  '86509': { name: 'American Express', category: 'Banking' },
  '347268': { name: 'Discover', category: 'Banking' },
  '872265': { name: 'U.S. Bank', category: 'Banking' },
  '25596': { name: 'Ally Bank', category: 'Banking' },
  '87221': { name: 'USAA', category: 'Banking' },
  '34335': { name: 'Fidelity', category: 'Finance' },
  '724922': { name: 'Charles Schwab', category: 'Finance' },

  // Delivery, Ride-share & Travel
  '28777': { name: 'USPS', category: 'Delivery' },
  '69877': { name: 'UPS', category: 'Delivery' },
  '48773': { name: 'FedEx', category: 'Delivery' },
  '827222': { name: 'Uber', category: 'Transport' },
  '46080': { name: 'Lyft', category: 'Transport' },
  '67463': { name: 'DoorDash', category: 'Delivery' },
  '33582': { name: 'Delta Air Lines', category: 'Travel' },
  '26266': { name: 'United Airlines', category: 'Travel' },
  '35922': { name: 'American Airlines', category: 'Travel' },
  '79247': { name: 'Southwest Airlines', category: 'Travel' },

  // Pharmacies, Retail & Carriers
  '287898': { name: 'CVS Pharmacy', category: 'Pharmacy' },
  '898287': { name: 'CVS', category: 'Pharmacy' },
  '21525': { name: 'Walgreens', category: 'Pharmacy' },
  '827438': { name: 'Target', category: 'Retail' },
  '78275': { name: 'Walmart', category: 'Retail' },
  '65624': { name: 'The Home Depot', category: 'Retail' },
  '332211': { name: 'Best Buy', category: 'Retail' },
  '899000': { name: 'Verizon', category: 'Carrier' },
  '746588': { name: 'AT&T', category: 'Carrier' }
};

const GB_SHORT_CODES: Record<string, ShortCodeEntry> = {
  // Public & Health (UK)
  '85258': { name: 'Shout (UK Mental Health)', category: 'Support' },
  '60777': { name: 'NHS / Public Service', category: 'Health' },
  '7726': { name: 'Spam Reporting (7726)', category: 'Carrier' },
  // UK Carriers & Telecom
  '20202': { name: 'O2 UK', category: 'Carrier' },
  '78999': { name: 'Virgin Media / O2', category: 'Carrier' },
  '65075': { name: 'PAC Code Service (UK)', category: 'Carrier' },
  '75075': { name: 'STAC Code Service (UK)', category: 'Carrier' },
  '85075': { name: 'Mobile Switching Info (UK)', category: 'Carrier' },
  // UK Banking & Services
  '60606': { name: 'HMRC / Gov UK Alerts', category: 'Gov' },
  '64222': { name: 'Barclays', category: 'Banking' },
  '60040': { name: 'NatWest', category: 'Banking' },
  '61155': { name: 'Lloyds Bank', category: 'Banking' },
  '60003': { name: 'HSBC UK', category: 'Banking' },
  '81111': { name: 'BBC', category: 'Media' }
};

const AU_SHORT_CODES: Record<string, ShortCodeEntry> = {
  // Well-known Australian 6-digit 13XXXX numbers
  '131114': { name: 'Lifeline Australia', category: 'Support' },
  '131450': { name: 'TIS National', category: 'Gov' },
  '132221': { name: 'CommBank', category: 'Banking' },
  '132265': { name: 'NAB', category: 'Banking' },
  '132032': { name: 'Westpac', category: 'Banking' },
  '131314': { name: 'ANZ', category: 'Banking' },
  '132200': { name: 'Telstra', category: 'Carrier' },
  '133937': { name: 'Optus', category: 'Carrier' },
  '131318': { name: 'Australia Post', category: 'Delivery' },
  '131313': { name: 'Qantas', category: 'Travel' },
  '136789': { name: 'Virgin Australia', category: 'Travel' },
  '132861': { name: 'ATO (Australian Taxation Office)', category: 'Gov' },
  '132011': { name: 'Medicare', category: 'Health' },
  '132850': { name: 'Centrelink', category: 'Gov' },
  '1300224636': { name: 'Beyond Blue', category: 'Support' },
  '1800551800': { name: 'Kids Helpline', category: 'Support' },
  '1800737732': { name: '1800RESPECT', category: 'Support' }
};

export function lookupShortCode(
  digits: string,
  country: ResolvedCountry
): ShortCodeEntry | null {
  const clean = digits.replace(/\D/g, '');
  if (!clean) return null;

  if (country === 'US' || country === 'CA') {
    return US_SHORT_CODES[clean] || null;
  }
  if (country === 'GB') {
    return GB_SHORT_CODES[clean] || null;
  }
  if (country === 'AU') {
    return AU_SHORT_CODES[clean] || null;
  }
  return null;
}
