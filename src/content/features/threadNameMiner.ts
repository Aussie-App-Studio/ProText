import { SEL, attr } from '../selectors';

export interface SimpleThreadMessage {
  text: string;
  outgoing: boolean;
}

const NAME_TITLES = new Set(['dr', 'dr.', 'pastor', 'mr', 'mr.', 'mrs', 'mrs.', 'ms', 'ms.', 'rev', 'rev.', 'prof', 'prof.']);

const NON_NAME_WORDS = new Set([
  // Greetings, pronouns, group words
  'there', 'everyone', 'everybody', 'guys', 'folks', 'all', 'yall', 'team', 'friend', 'friends',
  'mate', 'buddy', 'pal', 'sir', 'maam', 'madam', 'dear', 'fam', 'family',
  'i', 'me', 'my', 'mine', 'you', 'your', 'yours', 'we', 'our', 'ours', 'they', 'their', 'them',
  'he', 'she', 'him', 'her', 'it', 'its', 'this', 'that', 'these', 'those', 'who', 'what', 'when',
  'where', 'why', 'how', 'which', 'here', 'just', 'still', 'again', 'only', 'also', 'too', 'very',
  'really', 'actually', 'basically', 'probably', 'maybe', 'almost', 'already', 'always', 'never',
  // Common adjectives / verbs / filler that get capitalized at sentence starts
  'good', 'great', 'fine', 'awesome', 'amazing', 'nice', 'cool', 'well', 'sorry', 'thanks', 'thank',
  'please', 'welcome', 'happy', 'merry', 'glad', 'sure', 'okay', 'ok', 'yes', 'no', 'yeah', 'yep',
  'nope', 'hey', 'hi', 'hello', 'morning', 'afternoon', 'evening', 'night', 'today', 'tomorrow',
  'yesterday', 'tonight', 'now', 'soon', 'later', 'back', 'home', 'work', 'office', 'school',
  'church', 'hospital', 'clinic', 'store', 'shop', 'bank', 'support', 'service', 'customer',
  'admin', 'staff', 'manager', 'reception', 'delivery', 'driver', 'courier', 'agent',
  'checking', 'calling', 'texting', 'messaging', 'following', 'reaching', 'sending', 'writing',
  'confirming', 'reminding', 'looking', 'hoping', 'wondering', 'trying', 'going', 'coming',
  'getting', 'having', 'doing', 'making', 'taking', 'seeing', 'saying', 'telling', 'asking',
  'new', 'old', 'my', 'your', 'the', 'and', 'but', 'for', 'not', 'with', 'from', 'about',
  // Days & months
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december',
  // Automated SMS words
  'reminder', 'appointment', 'verification', 'code', 'otp', 'alert', 'notice', 'update',
  'order', 'package', 'parcel', 'account', 'payment', 'invoice', 'receipt', 'balance',
  'stop', 'help', 'info', 'reply', 'unsubscribe', 'confirm', 'cancel', 'scheduled', 'phone',
  'number', 'message', 'text', 'call', 'email', 'link', 'click'
]);

const WORD_RE = /^[A-Z][a-z'’-]{1,18}$/;

function isPlausiblePersonName(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned || cleaned.length < 2 || cleaned.length > 36) return null;

  const parts = cleaned.split(' ');
  if (parts.length > 3) return null;

  let hasTitle = false;
  const nameWords: string[] = [];

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const lower = p.toLowerCase();
    if (i === 0 && NAME_TITLES.has(lower)) {
      hasTitle = true;
      continue;
    }
    if (!WORD_RE.test(p)) return null;
    if (NON_NAME_WORDS.has(lower)) return null;
    nameWords.push(p);
  }

  if (nameWords.length === 0) return null;
  if (hasTitle && nameWords.length > 2) return null;
  if (!hasTitle && nameWords.length > 2) return null;

  // Reject single-letter or all-caps acronyms (already filtered by WORD_RE)
  return hasTitle ? `${parts[0]} ${nameWords.join(' ')}` : nameWords.join(' ');
}

const TITLE_PREFIX = '(?:(?:Dr\\.?|Pastor|Mr\\.?|Mrs\\.?|Ms\\.?|Rev\\.?)\\s+)?';
const NAME_CAPTURE = `(${TITLE_PREFIX}[A-Z][a-z'’-]{1,18}(?:\\s+[A-Z][a-z'’-]{1,18})?)`;

// Incoming self-introduction: "Hi, this is Sarah", "It's Mike from...", "My name is David Miller"
const INCOMING_INTRO_RE = new RegExp(
  `(?:^|[\\s,!?.])(?:[Tt]his is|[Ii]t['’]?s|[Ii]ts|[Ii]['’]m|[Ii] am|[Mm]y name is)\\s+${NAME_CAPTURE}(?=\\s*(?:[,!.?;\\n]|$)|\\s+(?:from|at|with|calling|texting|reaching|here)\\b)`,
  'g'
);

// Incoming sign-off: "Thanks, - Rachel" / "Cheers,\nTom"
const INCOMING_SIGNOFF_RE = new RegExp(
  `(?:[Tt]hanks|[Tt]hank you|[Cc]heers|[Rr]egards|[Bb]est|[Bb]lessings|[Ss]incerely)[,!.]?\\s*(?:\\n\\s*|[-—]\\s*)${NAME_CAPTURE}\\s*[!.]?$`,
  'm'
);

// Incoming standalone dash sign-off at end of message: "...see you then - Alex"
const INCOMING_DASH_SIGNOFF_RE = new RegExp(
  `(?:\\n|\\s)[-—~]\\s*${NAME_CAPTURE}\\s*$`
);

// Outgoing greeting: "Hey Sarah," / "Hi Pastor John!" / "Good morning David,"
const OUTGOING_GREETING_RE = new RegExp(
  `^(?:[Hh]ey|[Hh]i|[Hh]ello|[Dd]ear|[Mm]orning|[Gg]ood morning|[Gg]ood afternoon|[Gg]ood evening)\\s+${NAME_CAPTURE}(?=\\s*[,!?.:\\n]|$)`
);

/**
 * Pure, fast (<1ms) local extractor that mines human names from an array of thread messages.
 * Zero network calls, zero external dependencies.
 */
export function extractNameFromMessages(messages: SimpleThreadMessage[]): string | null {
  if (!messages || messages.length === 0) return null;

  const scores = new Map<string, { display: string; score: number }>();

  const addCandidate = (raw: string | undefined, weight: number) => {
    if (!raw) return;
    const valid = isPlausiblePersonName(raw);
    if (!valid) return;
    const key = valid.toLowerCase();
    const prev = scores.get(key);
    if (prev) {
      prev.score += weight;
    } else {
      scores.set(key, { display: valid, score: weight });
    }
  };

  for (const msg of messages) {
    const text = (msg.text || '').trim();
    if (!text || text.length > 600) continue;

    if (!msg.outgoing) {
      // Incoming: self-introductions (highest confidence)
      INCOMING_INTRO_RE.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = INCOMING_INTRO_RE.exec(text)) !== null) {
        addCandidate(match[1], 3);
      }

      // Incoming: explicit sign-offs
      const signoff = INCOMING_SIGNOFF_RE.exec(text);
      if (signoff) {
        addCandidate(signoff[1], 2);
      } else {
        const dashSignoff = INCOMING_DASH_SIGNOFF_RE.exec(text);
        if (dashSignoff) {
          addCandidate(dashSignoff[1], 2);
        }
      }
    } else {
      // Outgoing: user directly greeting the recipient by name
      const greet = OUTGOING_GREETING_RE.exec(text);
      if (greet) {
        addCandidate(greet[1], 2);
      }
    }
  }

  if (scores.size === 0) return null;

  // Merge single-word first-name votes into a matching fuller name (e.g. "Sarah" + "Sarah Miller")
  const entries = Array.from(scores.values());
  for (const full of entries) {
    const fullParts = full.display.toLowerCase().split(' ');
    if (fullParts.length >= 2) {
      const firstWord = fullParts[0];
      const shorter = scores.get(firstWord);
      if (shorter && shorter !== full) {
        full.score += shorter.score;
      }
    }
  }

  entries.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.display.length - a.display.length;
  });

  const best = entries[0];
  return best && best.score >= 2 ? best.display : null;
}

/**
 * Reads up to `maxMessages` visible message bubbles from the currently open conversation DOM
 * and extracts a plausible contact name if one is present.
 */
export function mineNameFromOpenThread(maxMessages = 30): string | null {
  try {
    const listRoot = document.querySelector(SEL.messagesContent) || document.querySelector(SEL.messagesList);
    if (!listRoot) return null;

    const wrappers = listRoot.querySelectorAll(SEL.messageWrapper);
    if (!wrappers || wrappers.length === 0) return null;

    const messages: SimpleThreadMessage[] = [];
    const total = wrappers.length;
    const start = Math.max(0, total - maxMessages);

    for (let i = start; i < total; i++) {
      const wrap = wrappers[i];
      const core = wrap.querySelector(SEL.messageCore);
      const textEl = wrap.querySelector(SEL.messageText);
      const text = textEl?.textContent?.trim();
      if (!text) continue;

      const outgoing = core?.getAttribute(attr.outgoing) === 'true';
      messages.push({ text, outgoing });
    }

    return extractNameFromMessages(messages);
  } catch {
    return null;
  }
}
