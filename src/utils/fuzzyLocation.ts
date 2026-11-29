export type LocationSearchField = 'pickup' | 'dropoff' | 'landmark';
export type LocationSearchRole = 'passenger' | 'driver' | 'parceller' | 'user';

export interface LocationSuggestion {
    place_id: string;
    id?: string;
    name: string;
    display_name: string;
    subtitle?: string;
    lat: string;
    lon: string;
    lng?: number;
    type: string;
    importance?: number;
    score?: number;
    distanceKm?: number;
    matchedField?: string;
    highlights?: string[];
    source?: string;
    aliases?: string[];
    isRecent?: boolean;
    recentField?: LocationSearchField;
}

export interface HighlightSegment {
    text: string;
    highlighted: boolean;
}

export const COMMON_UTTARAKHAND_TOWNS: LocationSuggestion[] = [
    { place_id: 't1', name: 'Almora', display_name: 'Almora, Uttarakhand', subtitle: 'Uttarakhand', lat: '29.5892', lon: '79.6467', type: 'town' },
    { place_id: 't2', name: 'Bageshwar', display_name: 'Bageshwar, Uttarakhand', subtitle: 'Uttarakhand', lat: '29.8404', lon: '79.7694', type: 'town' },
    { place_id: 't3', name: 'Dehradun', display_name: 'Dehradun, Uttarakhand', subtitle: 'Uttarakhand', lat: '30.3165', lon: '78.0322', type: 'city' },
    { place_id: 't4', name: 'Rishikesh', display_name: 'Rishikesh, Uttarakhand', subtitle: 'Uttarakhand', lat: '30.0869', lon: '78.2676', type: 'town' },
    { place_id: 't5', name: 'Haldwani', display_name: 'Haldwani, Uttarakhand', subtitle: 'Uttarakhand', lat: '29.2183', lon: '79.5130', type: 'city', aliases: ['Kathgodam'] },
    { place_id: 't6', name: 'Nainital', display_name: 'Nainital, Uttarakhand', subtitle: 'Uttarakhand', lat: '29.3919', lon: '79.4542', type: 'town' },
    { place_id: 't7', name: 'Haridwar', display_name: 'Haridwar, Uttarakhand', subtitle: 'Uttarakhand', lat: '29.9457', lon: '78.1642', type: 'city' },
    { place_id: 't8', name: 'Roorkee', display_name: 'Roorkee, Uttarakhand', subtitle: 'Uttarakhand', lat: '29.8543', lon: '77.8880', type: 'city' },
    { place_id: 't9', name: 'Rudrapur', display_name: 'Rudrapur, Uttarakhand', subtitle: 'Uttarakhand', lat: '28.9816', lon: '79.4059', type: 'city' },
    { place_id: 't10', name: 'Kashipur', display_name: 'Kashipur, Uttarakhand', subtitle: 'Uttarakhand', lat: '29.2104', lon: '78.9619', type: 'city' },
    { place_id: 't11', name: 'Pithoragarh', display_name: 'Pithoragarh, Uttarakhand', subtitle: 'Uttarakhand', lat: '29.5829', lon: '80.2182', type: 'town' },
    { place_id: 't12', name: 'Ramnagar', display_name: 'Ramnagar, Uttarakhand', subtitle: 'Uttarakhand', lat: '29.3948', lon: '79.1271', type: 'town' },
    { place_id: 't13', name: 'Kotdwar', display_name: 'Kotdwar, Uttarakhand', subtitle: 'Uttarakhand', lat: '29.7491', lon: '78.5255', type: 'town', aliases: ['Kotdwara'] },
    { place_id: 't14', name: 'Mussoorie', display_name: 'Mussoorie, Uttarakhand', subtitle: 'Uttarakhand', lat: '30.4598', lon: '78.0664', type: 'town' },
    { place_id: 't15', name: 'Ranikhet', display_name: 'Ranikhet, Uttarakhand', subtitle: 'Uttarakhand', lat: '29.6434', lon: '79.4322', type: 'town' },
    { place_id: 't16', name: 'Chamoli', display_name: 'Chamoli, Uttarakhand', subtitle: 'Uttarakhand', lat: '30.2736', lon: '79.3234', type: 'town', aliases: ['Gopeshwar'] },
    { place_id: 't17', name: 'Uttarkashi', display_name: 'Uttarkashi, Uttarakhand', subtitle: 'Uttarakhand', lat: '30.7268', lon: '78.4354', type: 'town' },
    { place_id: 't18', name: 'Pauri', display_name: 'Pauri, Uttarakhand', subtitle: 'Uttarakhand', lat: '30.1458', lon: '78.7758', type: 'town' },
    { place_id: 't19', name: 'Tehri', display_name: 'Tehri, Uttarakhand', subtitle: 'Uttarakhand', lat: '30.3807', lon: '78.4800', type: 'town', aliases: ['New Tehri'] },
    { place_id: 't20', name: 'Joshimath', display_name: 'Joshimath, Uttarakhand', subtitle: 'Uttarakhand', lat: '30.5506', lon: '79.5660', type: 'town', aliases: ['Jyotirmath'] },
    { place_id: 't21', name: 'Badrinath', display_name: 'Badrinath, Uttarakhand', subtitle: 'Uttarakhand', lat: '30.7433', lon: '79.4938', type: 'town' },
    { place_id: 't22', name: 'Kedarnath', display_name: 'Kedarnath, Uttarakhand', subtitle: 'Uttarakhand', lat: '30.7352', lon: '79.0669', type: 'town' },
    { place_id: 't23', name: 'Gangotri', display_name: 'Gangotri, Uttarakhand', subtitle: 'Uttarakhand', lat: '30.9947', lon: '78.9398', type: 'town' },
    { place_id: 't24', name: 'Yamunotri', display_name: 'Yamunotri, Uttarakhand', subtitle: 'Uttarakhand', lat: '31.0140', lon: '78.4600', type: 'town' },
    { place_id: 't25', name: 'Reema', display_name: 'Reema, Uttarakhand', subtitle: 'Uttarakhand', lat: '29.8330', lon: '79.8000', type: 'village', aliases: ['Rima'] },
];

export const DEFAULT_POPULAR_LOCATIONS: LocationSuggestion[] = [
    { place_id: 'p1', name: 'Rishikesh', display_name: 'Rishikesh, Uttarakhand', subtitle: 'Uttarakhand', lat: '30.0869', lon: '78.2676', type: 'popular' },
    { place_id: 'p2', name: 'Dehradun', display_name: 'Dehradun, Uttarakhand', subtitle: 'Uttarakhand', lat: '30.3165', lon: '78.0322', type: 'popular' },
    { place_id: 'p3', name: 'Bageshwar', display_name: 'Bageshwar, Uttarakhand', subtitle: 'Uttarakhand', lat: '29.8404', lon: '79.7694', type: 'popular' },
    { place_id: 'p4', name: 'Haldwani', display_name: 'Haldwani, Uttarakhand', subtitle: 'Uttarakhand', lat: '29.2183', lon: '79.5130', type: 'popular' },
];

/**
 * Normalizes a location label for deterministic fuzzy comparison and deduplication.
 */
export function normalizeLocationText(text: string): string {
    return (text || '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Extracts the canonical primary place name (first comma-separated segment).
 */
export function getPrimaryLocationName(item: Pick<LocationSuggestion, 'name' | 'display_name'>): string {
    const rawName = item.name?.trim();
    if (rawName) return rawName;
    return (item.display_name || '').split(',')[0].trim();
}

/**
 * Computes bounded Damerau-Levenshtein (Optimal String Alignment) distance.
 * Adjacent transpositions (e.g. "almroa" -> "almora") count as edit distance 1.
 */
export function damerauLevenshtein(a: string, b: string, maxDist = 2): number {
    if (a === b) return 0;
    const lenA = a.length;
    const lenB = b.length;
    if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;
    if (lenA === 0) return lenB;
    if (lenB === 0) return lenA;

    const prevPrev = new Array<number>(lenB + 1);
    let prev = new Array<number>(lenB + 1);
    let curr = new Array<number>(lenB + 1);

    for (let j = 0; j <= lenB; j++) {
        prev[j] = j;
    }

    for (let i = 1; i <= lenA; i++) {
        curr[0] = i;
        let rowMin = curr[0];
        const charA = a[i - 1];

        for (let j = 1; j <= lenB; j++) {
            const charB = b[j - 1];
            const cost = charA === charB ? 0 : 1;
            let val = Math.min(
                prev[j] + 1,
                curr[j - 1] + 1,
                prev[j - 1] + cost
            );

            if (i > 1 && j > 1 && charA === b[j - 2] && a[i - 2] === charB) {
                val = Math.min(val, prevPrev[j - 2] + 1);
            }

            curr[j] = val;
            if (val < rowMin) rowMin = val;
        }

        if (rowMin > maxDist && i >= lenB) {
            return maxDist + 1;
        }

        for (let j = 0; j <= lenB; j++) {
            prevPrev[j] = prev[j];
        }
        const tmp = prev;
        prev = curr;
        curr = tmp;
    }

    return prev[lenB];
}

function allowedEditDistance(queryLen: number): number {
    if (queryLen <= 2) return 0;
    if (queryLen <= 5) return 1;
    return 2;
}

function scoreSingleTerm(normQuery: string, normTarget: string): number {
    if (!normQuery || !normTarget) return 0;
    if (normTarget === normQuery) return 1000;
    if (normTarget.startsWith(normQuery)) {
        return 880 - Math.min(60, Math.max(0, normTarget.length - normQuery.length));
    }

    const words = normTarget.split(' ').filter(Boolean);
    for (let i = 0; i < words.length; i++) {
        if (words[i].startsWith(normQuery)) {
            return 760 - i * 20;
        }
    }

    const substrIdx = normTarget.indexOf(normQuery);
    if (substrIdx >= 0) {
        return 640 - Math.min(80, substrIdx * 4);
    }

    const maxDist = allowedEditDistance(normQuery.length);
    if (maxDist <= 0) return 0;

    let bestScore = 0;
    const targets = [normTarget, ...words];
    for (const word of targets) {
        const dist = damerauLevenshtein(normQuery, word, maxDist);
        if (dist <= maxDist) {
            const candidateScore = 480 - dist * 110 - Math.min(40, Math.abs(word.length - normQuery.length) * 8);
            if (candidateScore > bestScore) bestScore = candidateScore;
        }

        // Prefix-typo check while user is mid-word (e.g. "bagesw" or "dehrd" -> "dehradun")
        if (normQuery.length >= 4 && word.length > normQuery.length) {
            const prefixWindow = word.slice(0, Math.min(word.length, normQuery.length + 1));
            const prefixDist = damerauLevenshtein(normQuery, prefixWindow, 1);
            if (prefixDist <= 1) {
                const candidateScore = 410 - prefixDist * 80;
                if (candidateScore > bestScore) bestScore = candidateScore;
            }
        }
    }

    return bestScore;
}

/**
 * Scores a candidate location against a user query using exact, prefix, token,
 * alias, and bounded Damerau-Levenshtein fuzzy matching. Returns 0 when unmatched.
 */
export function scoreLocationMatch(
    query: string,
    candidate: Pick<LocationSuggestion, 'name' | 'display_name' | 'aliases' | 'isRecent'>
): number {
    const normQuery = normalizeLocationText(query);
    if (!normQuery) return 0;

    const primary = normalizeLocationText(getPrimaryLocationName(candidate));
    const full = normalizeLocationText(candidate.display_name || '');
    const aliases = (candidate.aliases || []).map(normalizeLocationText).filter(Boolean);

    let best = Math.max(
        scoreSingleTerm(normQuery, primary),
        Math.round(scoreSingleTerm(normQuery, full) * 0.9)
    );

    for (const alias of aliases) {
        const aliasScore = Math.round(scoreSingleTerm(normQuery, alias) * 0.94);
        if (aliasScore > best) best = aliasScore;
    }

    // Multi-word query fallback: require every token >= 2 chars to match primary/full/aliases
    const queryTokens = normQuery.split(' ').filter(t => t.length >= 2);
    if (best === 0 && queryTokens.length > 1) {
        const searchSurface = [primary, full, ...aliases].filter(Boolean).join(' ');
        let tokenSum = 0;
        let allMatched = true;
        for (const tok of queryTokens) {
            const s = scoreSingleTerm(tok, searchSurface);
            if (s <= 0) {
                allMatched = false;
                break;
            }
            tokenSum += s;
        }
        if (allMatched) {
            best = Math.round(tokenSum / queryTokens.length);
        }
    }

    if (best > 0 && candidate.isRecent) {
        best += 45;
    }

    return best;
}

/**
 * Returns ranked fuzzy matches from a candidate list for instant client-side autocomplete.
 */
export function fuzzyMatchLocations(
    query: string,
    candidates: LocationSuggestion[],
    limit = 8
): LocationSuggestion[] {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const scored: Array<{ item: LocationSuggestion; score: number }> = [];
    for (const item of candidates) {
        const score = scoreLocationMatch(trimmed, item);
        if (score > 0) {
            scored.push({ item, score });
        }
    }

    scored.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (Boolean(b.item.isRecent) !== Boolean(a.item.isRecent)) {
            return b.item.isRecent ? 1 : -1;
        }
        const aName = getPrimaryLocationName(a.item);
        const bName = getPrimaryLocationName(b.item);
        if (aName.length !== bName.length) return aName.length - bName.length;
        return aName.localeCompare(bName);
    });

    return scored.slice(0, limit).map(({ item, score }) => ({
        ...item,
        score: item.score ?? score,
    }));
}

/**
 * Validates lat/lon values and rejects missing, non-finite, out-of-range, or (0, 0) coordinates.
 */
export function parseValidCoordinates(
    rawLat: unknown,
    rawLon: unknown
): { lat: number; lng: number; latStr: string; lonStr: string } | null {
    if (rawLat === null || rawLat === undefined || rawLon === null || rawLon === undefined) {
        return null;
    }
    if (typeof rawLat === 'string' && rawLat.trim() === '') return null;
    if (typeof rawLon === 'string' && rawLon.trim() === '') return null;
    if (typeof rawLat === 'boolean' || typeof rawLon === 'boolean') return null;

    const lat = typeof rawLat === 'number' ? rawLat : Number(String(rawLat).trim());
    const lng = typeof rawLon === 'number' ? rawLon : Number(String(rawLon).trim());
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    if (lat === 0 && lng === 0) return null;

    return {
        lat,
        lng,
        latStr: typeof rawLat === 'string' ? rawLat.trim() : String(lat),
        lonStr: typeof rawLon === 'string' ? rawLon.trim() : String(lng),
    };
}

function decodeHtmlEntities(input: string): string {
    return input
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&#x27;|&apos;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&amp;/gi, '&');
}

/**
 * Safely parses Elasticsearch `<em>...</em>` highlight snippets into plain JSX-ready
 * segments without ever injecting raw HTML into the DOM.
 */
export function parseEmHighlights(raw: string): HighlightSegment[] {
    if (!raw || typeof raw !== 'string') return [];
    const segments: HighlightSegment[] = [];
    const regex = /<em>([\s\S]*?)<\/em>/gi;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(raw)) !== null) {
        if (match.index > lastIndex) {
            const plain = decodeHtmlEntities(raw.slice(lastIndex, match.index).replace(/<[^>]+>/g, ''));
            if (plain) segments.push({ text: plain, highlighted: false });
        }
        const highlightedText = decodeHtmlEntities(match[1].replace(/<[^>]+>/g, ''));
        if (highlightedText) {
            segments.push({ text: highlightedText, highlighted: true });
        }
        lastIndex = regex.lastIndex;
    }

    if (lastIndex < raw.length) {
        const tail = decodeHtmlEntities(raw.slice(lastIndex).replace(/<[^>]+>/g, ''));
        if (tail) segments.push({ text: tail, highlighted: false });
    }

    return mergeAdjacentSegments(segments);
}

function mergeAdjacentSegments(segments: HighlightSegment[]): HighlightSegment[] {
    const merged: HighlightSegment[] = [];
    for (const seg of segments) {
        if (!seg.text) continue;
        const prev = merged[merged.length - 1];
        if (prev && prev.highlighted === seg.highlighted) {
            prev.text += seg.text;
        } else {
            merged.push({ ...seg });
        }
    }
    return merged;
}

/**
 * Computes highlight segments for a title against a typed query, supporting exact substrings,
 * multi-token prefixes, and fuzzy/typo matches (highlighting the matched prefix/word cleanly).
 */
export function computeHighlightSegments(title: string, query: string): HighlightSegment[] {
    if (!title) return [];
    const trimmedQuery = query.trim();
    if (!trimmedQuery) return [{ text: title, highlighted: false }];

    const lowerTitle = title.toLowerCase();
    const lowerQuery = trimmedQuery.toLowerCase();

    // 1. Direct case-insensitive substring match
    const directIdx = lowerTitle.indexOf(lowerQuery);
    if (directIdx >= 0) {
        return mergeAdjacentSegments([
            { text: title.slice(0, directIdx), highlighted: false },
            { text: title.slice(directIdx, directIdx + trimmedQuery.length), highlighted: true },
            { text: title.slice(directIdx + trimmedQuery.length), highlighted: false },
        ]);
    }

    // 2. Token / fuzzy word-level matching
    const queryTokens = normalizeLocationText(trimmedQuery).split(' ').filter(Boolean);
    if (queryTokens.length === 0) return [{ text: title, highlighted: false }];

    const mask = new Array<boolean>(title.length).fill(false);
    const wordRegex = /[a-zA-Z0-9]+/g;
    let wordMatch: RegExpExecArray | null;

    while ((wordMatch = wordRegex.exec(title)) !== null) {
        const word = wordMatch[0];
        const wordLower = word.toLowerCase();
        const start = wordMatch.index;

        for (const qTok of queryTokens) {
            const subIdx = wordLower.indexOf(qTok);
            if (subIdx >= 0) {
                for (let k = start + subIdx; k < start + subIdx + qTok.length; k++) {
                    mask[k] = true;
                }
                continue;
            }

            const maxDist = allowedEditDistance(qTok.length);
            if (maxDist > 0) {
                const fullDist = damerauLevenshtein(qTok, wordLower, maxDist);
                if (fullDist <= maxDist) {
                    const highlightLen = Math.min(word.length, Math.max(qTok.length, word.length));
                    for (let k = start; k < start + highlightLen; k++) {
                        mask[k] = true;
                    }
                    continue;
                }
                if (qTok.length >= 4 && wordLower.length > qTok.length) {
                    const prefixSlice = wordLower.slice(0, Math.min(wordLower.length, qTok.length + 1));
                    if (damerauLevenshtein(qTok, prefixSlice, 1) <= 1) {
                        for (let k = start; k < start + prefixSlice.length; k++) {
                            mask[k] = true;
                        }
                    }
                }
            }
        }
    }

    if (!mask.some(Boolean)) {
        return [{ text: title, highlighted: false }];
    }

    const segments: HighlightSegment[] = [];
    for (let i = 0; i < title.length; i++) {
        segments.push({ text: title[i], highlighted: mask[i] });
    }
    return mergeAdjacentSegments(segments);
}

/**
 * Resolves safe highlight segments for a dropdown row's primary title, preferring
 * Elasticsearch `<em>` highlights when they correspond to the title.
 */
export function getSuggestionHighlightSegments(
    item: Pick<LocationSuggestion, 'name' | 'display_name' | 'highlights'>,
    query: string
): HighlightSegment[] {
    const primaryTitle = getPrimaryLocationName(item);
    if (!primaryTitle) return [];

    if (Array.isArray(item.highlights) && item.highlights.length > 0) {
        const normPrimary = normalizeLocationText(primaryTitle);
        for (const rawHighlight of item.highlights) {
            if (typeof rawHighlight !== 'string' || !rawHighlight.includes('<em>')) continue;
            // If backend highlighted a full "Name, State" string, trim to primary segment before comma.
            const primaryRaw = rawHighlight.split(',')[0];
            const parsed = parseEmHighlights(primaryRaw);
            const plain = parsed.map(s => s.text).join('');
            if (
                parsed.some(s => s.highlighted) &&
                normalizeLocationText(plain) === normPrimary
            ) {
                return parsed;
            }
        }
    }

    return computeHighlightSegments(primaryTitle, query);
}
