/**
 * Phonetic onset classifier for smart indefinite article agreement (`a` <-> `an`).
 * Handles standard vowel onsets, silent-h words (hour, honest, honor, heir),
 * palatal /ju:/ glides (user, university, unique, unit), /w/ onsets (one, once),
 * and common initialisms (FBI, HTML, MRI, URL, USB).
 */

const SILENT_H_PREFIXES = [
  'hour',
  'honest',
  'honor',
  'honour',
  'heir',
  'herb', // General American silent-h
];

const CONSONANT_U_GLIDE_PATTERNS = [
  /^use(?:[drs]|ful|less|abil)/i,
  /^usu(?:al)/i,
  /^util/i,
  /^utop/i,
  /^ukulele/i,
  /^ubiquit/i,
  /^unanim/i,
  /^unifor/i,
  /^unilat/i,
  /^union/i,
  /^uniqu/i,
  /^unis/i,
  /^unit(?:e|ed|es|ing|y|s)?$/i,
  /^unitary/i,
  /^univers/i,
  /^unicycl/i,
  /^uran/i,
  /^urin/i,
  /^urolog/i,
  /^usurp/i,
];

const CONSONANT_EU_GLIDE_PATTERNS = [
  /^eu(?:log|phem|phor|rope|thanas|gen)/i,
  /^ew(?:e|er)/i,
];

const ONE_GLIDE_PATTERN = /^once\b|^one(?:[- ]|$|s\b)/i;

// Uppercase initialisms whose first letter is pronounced with a vowel onset:
// F (/ɛf/), H (/eɪtʃ/), L (/ɛl/), M (/ɛm/), N (/ɛn/), R (/ɑːr/), S (/ɛs/), X (/ɛks/)
// plus A, E, I, O. Note: U (/juː/) is a consonant glide!
const VOWEL_INITIALISM_LETTERS = new Set(['A', 'E', 'F', 'H', 'I', 'L', 'M', 'N', 'O', 'R', 'S', 'X']);

/**
 * Returns true if the spoken onset of `phrase` begins with a vowel sound
 * and therefore takes "an" instead of "a".
 */
export function shouldUseAn(phrase: string): boolean {
  const cleaned = phrase.trim().replace(/^["'‘“(\[\s]+/, '');
  if (!cleaned) return false;

  const firstToken = cleaned.split(/\s+/)[0].replace(/[^A-Za-z0-9'-]/g, '');
  if (!firstToken) return false;

  // Handle all-caps or mostly-caps acronyms/initialisms like FBI, HTML, MRI, URL, USB
  if (/^[A-Z]{2,}(?:-[A-Za-z0-9]+)?s?$/.test(firstToken)) {
    return VOWEL_INITIALISM_LETTERS.has(firstToken[0]);
  }

  const lower = firstToken.toLowerCase();

  // "one", "one-off", "once" -> /wʌn/ (consonant onset -> "a")
  if (ONE_GLIDE_PATTERN.test(lower)) {
    return false;
  }

  // Silent-h words -> vowel onset ("an hour", "an honest")
  for (const prefix of SILENT_H_PREFIXES) {
    if (lower.startsWith(prefix)) {
      return true;
    }
  }

  // "u..." with /juː/ glide -> consonant onset ("a user", "a university")
  if (lower.startsWith('u')) {
    for (const pat of CONSONANT_U_GLIDE_PATTERNS) {
      if (pat.test(lower)) {
        return false;
      }
    }
    // Single letter "u" or "u-turn"
    if (/^u(?:-|$)/i.test(lower)) {
      return false;
    }
    return true;
  }

  // "eu..." / "ew..." with /juː/ glide -> consonant onset ("a eulogy", "a European")
  for (const pat of CONSONANT_EU_GLIDE_PATTERNS) {
    if (pat.test(lower)) {
      return false;
    }
  }

  // Numeric prefixes: 8 -> eight (vowel), 11 -> eleven (vowel), 18 -> eighteen (vowel), 80 -> eighty
  if (/^(?:8|11|18)\b/.test(firstToken) || /^8\d/.test(firstToken)) {
    return true;
  }

  const firstChar = lower[0];
  return firstChar === 'a' || firstChar === 'e' || firstChar === 'i' || firstChar === 'o';
}

/**
 * Formats replacement article preserving the capitalization of `originalArticle`.
 */
export function matchArticleCase(originalArticle: string, useAn: boolean): string {
  const base = useAn ? 'an' : 'a';
  if (originalArticle === originalArticle.toUpperCase() && originalArticle.length > 1) {
    return base.toUpperCase();
  }
  if (originalArticle[0] === originalArticle[0].toUpperCase()) {
    return base[0].toUpperCase() + base.slice(1);
  }
  return base;
}

/**
 * Given preceding text immediately before an alternative word span,
 * returns updated preceding text if it ends with `a` or `an` (+ whitespace).
 */
export function updatePrecedingArticle(
  precedingText: string,
  targetWord: string
): { text: string; changed: boolean } {
  const match = precedingText.match(/^(.*?)(\b(?:a|an))(\s+)$/i);
  if (!match) {
    return { text: precedingText, changed: false };
  }
  const [, prefix, article, trailingSpace] = match;
  const useAn = shouldUseAn(targetWord);
  const nextArticle = matchArticleCase(article, useAn);
  if (nextArticle === article) {
    return { text: precedingText, changed: false };
  }
  return {
    text: `${prefix}${nextArticle}${trailingSpace}`,
    changed: true,
  };
}
