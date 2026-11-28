import {
  COMMON_UTTARAKHAND_TOWNS,
  damerauLevenshtein,
  normalizeLocationText,
} from './fuzzyLocation';

export type AdminSearchField = string | number | null | undefined;

interface AliasGroup {
  /** All normalized phrases belonging to this location group (canonical + aliases). */
  phrases: string[];
  /** Individual normalized tokens appearing in any phrase of this group. */
  tokens: string[];
}

const EXTRA_REGIONAL_ALIASES: string[][] = [
  ['chaukori', 'chakori'],
  ['delhi', 'new delhi'],
  ['gurugram', 'gurgaon'],
];

const ALIAS_GROUPS: AliasGroup[] = [
  ...COMMON_UTTARAKHAND_TOWNS.map(town => [town.name, ...(town.aliases ?? [])]),
  ...EXTRA_REGIONAL_ALIASES,
].map(rawList => {
  const phrases = Array.from(
    new Set(rawList.map(normalizeLocationText).filter(Boolean)),
  );
  const tokens = Array.from(
    new Set(phrases.flatMap(p => p.split(' ')).filter(t => t.length >= 3)),
  );
  return { phrases, tokens };
});

function hasDigit(value: string): boolean {
  return /\d/.test(value);
}

function compactSeparators(value: string): string {
  return value.toLowerCase().replace(/[-_\s]+/g, '');
}

function compactPunctuationKeepSpaces(value: string): string {
  return value.toLowerCase().replace(/[-_]+/g, '');
}

function isWordBoundaryChar(ch: string): boolean {
  return !/[a-z0-9]/i.test(ch);
}

function includesAtWordBoundary(haystack: string, needle: string): boolean {
  if (!needle) return true;
  const startsAlpha = /^[a-z]/i.test(needle);
  let fromIndex = 0;
  while (fromIndex <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, fromIndex);
    if (idx === -1) return false;
    if (!startsAlpha || idx === 0 || isWordBoundaryChar(haystack[idx - 1])) {
      return true;
    }
    fromIndex = idx + 1;
  }
  return false;
}

function matchesWordPrefixCompact(words: string[], compactToken: string): boolean {
  if (!compactToken || words.length === 0) return false;
  for (let i = 0; i < words.length; i += 1) {
    if (words.slice(i).join('').startsWith(compactToken)) {
      return true;
    }
  }
  return false;
}

function getAllowedEditDistance(queryLen: number, wordLen: number): number {
  const minLen = Math.min(queryLen, wordLen);
  if (minLen < 4) return 0;
  if (queryLen >= 6 && wordLen >= 6) return 2;
  return 1;
}

interface CandidateContext {
  rawLower: string;
  compactLower: string;
  words: string[];
  aliasPhrases: string[];
  aliasPhraseSet: Set<string>;
}

function buildCandidateContexts(fields: AdminSearchField[]): CandidateContext[] {
  const contexts: CandidateContext[] = [];

  for (const field of fields) {
    if (field === null || field === undefined) continue;
    const raw = String(field).trim();
    if (!raw) continue;

    const rawLower = raw.toLowerCase();
    const compactLower = compactSeparators(rawLower);
    const normalized = normalizeLocationText(raw);
    const words = normalized ? normalized.split(' ').filter(Boolean) : [];
    const aliasPhraseSet = new Set<string>();

    if (normalized) {
      for (const group of ALIAS_GROUPS) {
        const matchesGroup = group.phrases.some(
          phrase =>
            words.includes(phrase) ||
            (phrase.includes(' ') && normalized.includes(phrase)),
        );
        if (matchesGroup) {
          for (const phrase of group.phrases) {
            aliasPhraseSet.add(phrase);
          }
        }
      }
    }

    contexts.push({
      rawLower,
      compactLower,
      words,
      aliasPhrases: Array.from(aliasPhraseSet),
      aliasPhraseSet,
    });
  }

  return contexts;
}

function matchesNumericToken(
  rawToken: string,
  candidates: CandidateContext[],
): number {
  const cleanToken = rawToken.trim().toLowerCase();
  if (!cleanToken) return 0;

  const compactToken = compactSeparators(cleanToken);
  for (const cand of candidates) {
    if (cand.rawLower.includes(cleanToken)) {
      return 120;
    }
    if (compactToken && cand.compactLower.includes(compactToken)) {
      return 110;
    }
  }
  return 0;
}

function scoreWordMatch(queryWord: string, candidateWord: string): number {
  if (!queryWord || !candidateWord) return 0;
  if (candidateWord === queryWord) return 120;

  if (candidateWord.startsWith(queryWord)) {
    return 95;
  }

  // Mid-word prefix fuzzy match while typing (e.g. "hladw" -> "haldwani", "bagesw" -> "bageshwar").
  if (queryWord.length >= 4 && candidateWord.length > queryWord.length) {
    const sameLenSlice = candidateWord.slice(0, queryWord.length);
    const plusOneSlice = candidateWord.slice(0, queryWord.length + 1);
    const prefixDist = Math.min(
      damerauLevenshtein(queryWord, sameLenSlice, 1),
      damerauLevenshtein(queryWord, plusOneSlice, 1),
    );
    if (prefixDist <= 1) {
      return 70;
    }
  }

  const maxDist = getAllowedEditDistance(queryWord.length, candidateWord.length);
  if (maxDist === 0) return 0;

  if (Math.abs(queryWord.length - candidateWord.length) > maxDist) {
    return 0;
  }

  const dist = damerauLevenshtein(queryWord, candidateWord, maxDist);
  if (dist <= maxDist) {
    return dist === 1 ? 65 : 45;
  }

  return 0;
}

function scoreAlphabeticToken(
  alphaToken: string,
  candidates: CandidateContext[],
): number {
  let best = 0;

  for (const cand of candidates) {
    for (const word of cand.words) {
      const wordScore = scoreWordMatch(alphaToken, word);
      if (wordScore > best) best = wordScore;
    }

    if (
      alphaToken.length >= 6 &&
      matchesWordPrefixCompact(cand.words, alphaToken)
    ) {
      best = Math.max(best, 75);
    }

    for (const aliasPhrase of cand.aliasPhrases) {
      if (aliasPhrase === alphaToken) {
        best = Math.max(best, 85);
        continue;
      }
      for (const aliasWord of aliasPhrase.split(' ')) {
        const aliasScore = scoreWordMatch(alphaToken, aliasWord);
        if (aliasScore > 0) {
          best = Math.max(best, aliasScore - 10);
        }
      }
    }
  }

  return best;
}

/**
 * Scores how well an admin search query matches a record's searchable fields.
 * Returns > 0 on match (higher is stronger), 0 on non-match, and 1 for empty queries.
 *
 * Numeric / digit-bearing tokens (IDs, phones, vehicle plates, IPs) strictly require
 * case-insensitive substring/separator-compact matching with zero edit-distance fuzziness.
 */
export function scoreAdminFuzzyMatch(
  query: string,
  fields: AdminSearchField[],
): number {
  const trimmed = (query || '').trim();
  if (!trimmed) return 1;

  const candidates = buildCandidateContexts(fields);
  if (candidates.length === 0) return 0;

  const rawQueryLower = trimmed.toLowerCase();
  const hasSpaces = /\s/.test(rawQueryLower);
  const queryHasDigits = hasDigit(rawQueryLower);
  const compactQueryLower = compactSeparators(rawQueryLower);
  const punctuationCompactQuery = compactPunctuationKeepSpaces(rawQueryLower);

  // 1. Preserve exact substring & separator-compact matching first.
  //    Digit-bearing queries keep unrestricted substring matching; alphabetic queries
  //    enforce a left word boundary so trailing suffixes ("ram" in "vikram") do not
  //    match across word boundaries ("ram prasad" != "Vikram Prasad").
  for (const cand of candidates) {
    if (queryHasDigits) {
      if (cand.rawLower.includes(rawQueryLower)) {
        return 1000;
      }
      if (
        !hasSpaces &&
        compactQueryLower.length >= 3 &&
        cand.compactLower.includes(compactQueryLower)
      ) {
        return 950;
      }
      if (
        hasSpaces &&
        punctuationCompactQuery.length >= 3 &&
        compactPunctuationKeepSpaces(cand.rawLower).includes(punctuationCompactQuery)
      ) {
        return 950;
      }
      continue;
    }

    if (includesAtWordBoundary(cand.rawLower, rawQueryLower)) {
      return 1000;
    }
    if (
      !hasSpaces &&
      compactQueryLower.length >= 4 &&
      matchesWordPrefixCompact(cand.words, compactQueryLower)
    ) {
      return 950;
    }
    if (
      hasSpaces &&
      punctuationCompactQuery.length >= 3 &&
      includesAtWordBoundary(
        compactPunctuationKeepSpaces(cand.rawLower),
        punctuationCompactQuery,
      )
    ) {
      return 950;
    }
  }

  // 2. Whole multi-word location alias match (e.g., "new tehri" -> "Tehri").
  const queryNorm = normalizeLocationText(trimmed);
  if (queryNorm) {
    for (const cand of candidates) {
      if (cand.aliasPhraseSet.has(queryNorm)) {
        return 850;
      }
    }
  }

  // 3. Tokenized matching: every whitespace token in the query must match >= 1 field.
  const rawTokens = trimmed.split(/\s+/).filter(Boolean);
  if (rawTokens.length === 0) return 1;

  let totalScore = 0;

  for (const rawTok of rawTokens) {
    if (hasDigit(rawTok)) {
      const numScore = matchesNumericToken(rawTok, candidates);
      if (numScore === 0) return 0;
      totalScore += numScore;
      continue;
    }

    const alphaSubTokens = normalizeLocationText(rawTok)
      .split(' ')
      .filter(Boolean);

    // Punctuation-only token falls back to raw substring check.
    if (alphaSubTokens.length === 0) {
      const lowerTok = rawTok.toLowerCase();
      const matched = candidates.some(c => c.rawLower.includes(lowerTok));
      if (!matched) return 0;
      totalScore += 50;
      continue;
    }

    for (const alphaTok of alphaSubTokens) {
      const tokScore = scoreAlphabeticToken(alphaTok, candidates);
      if (tokScore === 0) return 0;
      totalScore += tokScore;
    }
  }

  return totalScore;
}

/**
 * Returns true if the record's fields match the admin search query via exact substring,
 * separator-insensitive ID/plate matching, Uttarakhand town aliases, or bounded
 * Damerau-Levenshtein typo tolerance on alphabetic tokens.
 */
export function matchesAdminFuzzySearch(
  query: string,
  fields: AdminSearchField[],
): boolean {
  return scoreAdminFuzzyMatch(query, fields) > 0;
}
