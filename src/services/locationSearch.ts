import { apiRequest } from '../utils/api';
import { createTtlCache } from '../utils/ttlCache';
import { parseJsonSafe } from '../utils/json';
import {
    LocationSearchField,
    LocationSearchRole,
    LocationSuggestion,
    getPrimaryLocationName,
    normalizeLocationText,
    parseValidCoordinates,
} from '../utils/fuzzyLocation';

export const LOCATION_SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
export const LOCATION_SEARCH_CACHE_MAX_ENTRIES = 80;
export const DEFAULT_LOCATION_SEARCH_LIMIT = 8;

const locationSearchCache = createTtlCache<LocationSuggestion[]>({
    maxEntries: LOCATION_SEARCH_CACHE_MAX_ENTRIES,
    ttlMs: LOCATION_SEARCH_CACHE_TTL_MS,
});

/** Clears shared location search TTL cache (intended for unit tests). */
export function _resetLocationSearchCacheForTests(): void {
    locationSearchCache.clear();
}

export interface SearchLocationsParams {
    query: string;
    field?: LocationSearchField;
    role?: LocationSearchRole;
    lat?: number;
    lng?: number;
    limit?: number;
    signal?: AbortSignal;
    logout?: () => void;
}

export interface SearchLocationsResponse {
    results: LocationSuggestion[];
    ok: boolean;
    source?: string;
    fromCache?: boolean;
}

function clampLimit(limit?: number): number {
    if (typeof limit !== 'number' || !Number.isFinite(limit)) {
        return DEFAULT_LOCATION_SEARCH_LIMIT;
    }
    return Math.min(20, Math.max(1, Math.round(limit)));
}

function buildCacheKey(params: {
    query: string;
    field?: LocationSearchField;
    role?: LocationSearchRole;
    lat?: number;
    lng?: number;
    limit?: number;
}): string {
    const normQuery = params.query.trim().toLowerCase();
    const role = params.role || 'user';
    const field = params.field || 'any';
    const limit = clampLimit(params.limit);
    const coords = parseValidCoordinates(params.lat, params.lng);
    const latBucket = coords ? coords.lat.toFixed(2) : '';
    const lngBucket = coords ? coords.lng.toFixed(2) : '';
    return `${role}:${field}:${latBucket},${lngBucket}:${limit}:${normQuery}`;
}

/**
 * Normalizes either a backend Elasticsearch envelope item or a legacy Nominatim item
 * into a unified LocationSuggestion with string `lat`/`lon` and numeric `lng`.
 */
export function normalizeLocationRecord(raw: any, fallbackSource?: string): LocationSuggestion | null {
    if (!raw || typeof raw !== 'object') return null;

    const rawDisplay = typeof raw.display_name === 'string' ? raw.display_name.trim() : '';
    const rawName = typeof raw.name === 'string' ? raw.name.trim() : '';
    const displayName = rawDisplay || [rawName, raw.subtitle].filter(Boolean).join(', ').trim();
    if (!displayName && !rawName) return null;

    const name = rawName || displayName.split(',')[0].trim();
    const subtitle = typeof raw.subtitle === 'string' && raw.subtitle.trim()
        ? raw.subtitle.trim()
        : displayName.split(',').slice(1, 3).join(',').trim();

    const rawLat = raw.lat;
    const rawLon = raw.lon !== undefined ? raw.lon : raw.lng;
    const coords = parseValidCoordinates(rawLat, rawLon);

    const placeId = raw.place_id !== undefined && raw.place_id !== null && String(raw.place_id).trim() !== ''
        ? String(raw.place_id)
        : (raw.id !== undefined && raw.id !== null && String(raw.id).trim() !== ''
            ? String(raw.id)
            : `loc_${normalizeLocationText(displayName || name)}`);

    return {
        place_id: placeId,
        id: raw.id !== undefined && raw.id !== null ? String(raw.id) : placeId,
        name,
        display_name: displayName || name,
        subtitle,
        lat: coords ? coords.latStr : '',
        lon: coords ? coords.lonStr : '',
        lng: coords ? coords.lng : undefined,
        type: typeof raw.type === 'string' && raw.type.trim() ? raw.type.trim() : 'place',
        importance: typeof raw.importance === 'number' ? raw.importance : undefined,
        score: typeof raw.score === 'number' ? raw.score : undefined,
        distanceKm: typeof raw.distanceKm === 'number' ? raw.distanceKm : undefined,
        matchedField: typeof raw.matchedField === 'string' ? raw.matchedField : undefined,
        highlights: Array.isArray(raw.highlights)
            ? raw.highlights.filter((h: unknown): h is string => typeof h === 'string')
            : undefined,
        source: typeof raw.source === 'string' ? raw.source : fallbackSource,
    };
}

/**
 * Parses both the Elasticsearch response envelope (`{ query, field, role, source, results }`)
 * and legacy Nominatim flat arrays (`[{ place_id, display_name, lat, lon, type }]`).
 */
export function parseLocationSearchResponse(data: unknown): { results: LocationSuggestion[]; source?: string } {
    if (Array.isArray(data)) {
        const results = data
            .map(item => normalizeLocationRecord(item))
            .filter((item): item is LocationSuggestion => item !== null);
        return { results, source: 'legacy' };
    }

    if (data && typeof data === 'object' && Array.isArray((data as any).results)) {
        const envelopeSource = typeof (data as any).source === 'string' ? (data as any).source : undefined;
        const results = (data as any).results
            .map((item: any) => normalizeLocationRecord(item, envelopeSource))
            .filter((item: LocationSuggestion | null): item is LocationSuggestion => item !== null);
        return { results, source: envelopeSource };
    }

    return { results: [] };
}

/**
 * Builds the `/api/location/search` endpoint URL with field/role/geo/limit context
 * without blindly appending `, Uttarakhand, India` so ES fuzzy/prefix matching works.
 */
export function buildLocationSearchEndpoint(params: {
    query: string;
    field?: LocationSearchField;
    role?: LocationSearchRole;
    lat?: number;
    lng?: number;
    limit?: number;
}): string {
    const queryParts: string[] = [`q=${encodeURIComponent(params.query.trim())}`];
    if (params.field) queryParts.push(`field=${encodeURIComponent(params.field)}`);
    if (params.role) queryParts.push(`role=${encodeURIComponent(params.role)}`);
    const coords = parseValidCoordinates(params.lat, params.lng);
    if (coords) {
        queryParts.push(`lat=${encodeURIComponent(String(coords.lat))}`);
        queryParts.push(`lng=${encodeURIComponent(String(coords.lng))}`);
    }
    if (params.limit !== undefined) {
        queryParts.push(`limit=${clampLimit(params.limit)}`);
    }
    return `/api/location/search?${queryParts.join('&')}`;
}

/**
 * Synchronously checks the shared TTL cache for cached location results.
 */
export function getCachedLocationSuggestions(params: {
    query: string;
    field?: LocationSearchField;
    role?: LocationSearchRole;
    lat?: number;
    lng?: number;
    limit?: number;
}): LocationSuggestion[] | undefined {
    const trimmed = params.query.trim();
    if (!trimmed) return undefined;
    return locationSearchCache.get(buildCacheKey({ ...params, query: trimmed }));
}

/**
 * Fetches location suggestions from `/api/location/search` with TTL caching,
 * AbortSignal forwarding, and backward-compatible envelope/array normalization.
 */
export async function searchLocationSuggestions(
    params: SearchLocationsParams
): Promise<SearchLocationsResponse> {
    const trimmed = params.query.trim();
    if (!trimmed) {
        return { results: [], ok: true, fromCache: false };
    }

    const cacheKey = buildCacheKey({ ...params, query: trimmed });
    const cached = locationSearchCache.get(cacheKey);
    if (cached) {
        return { results: cached, ok: true, fromCache: true };
    }

    const endpoint = buildLocationSearchEndpoint({ ...params, query: trimmed });
    const res = await apiRequest(
        endpoint,
        params.signal ? { signal: params.signal } : {},
        params.logout
    );

    if (params.signal?.aborted) {
        return { results: [], ok: false };
    }

    if (!res.ok) {
        return { results: [], ok: false };
    }

    const data = await parseJsonSafe(res);
    if (params.signal?.aborted) {
        return { results: [], ok: false };
    }

    const { results, source } = parseLocationSearchResponse(data);
    locationSearchCache.set(cacheKey, results);
    return { results, ok: true, source, fromCache: false };
}

/**
 * Merges instant local recent/preset fuzzy matches with backend ES results,
 * deduplicating by normalized primary location name while preserving ES metadata
 * (coordinates, distanceKm, highlights, score).
 */
export function mergeLocationSuggestions(opts: {
    recentMatches: LocationSuggestion[];
    remoteResults: LocationSuggestion[];
    presetMatches: LocationSuggestion[];
    limit?: number;
}): LocationSuggestion[] {
    const maxItems = clampLimit(opts.limit);
    const merged: LocationSuggestion[] = [];
    const byNormKey = new Map<string, number>();

    const enrichOrAdd = (item: LocationSuggestion) => {
        const primaryKey = normalizeLocationText(getPrimaryLocationName(item)) || normalizeLocationText(item.display_name);
        if (!primaryKey) return;

        const existingIdx = byNormKey.get(primaryKey);
        if (existingIdx !== undefined) {
            const existing = merged[existingIdx];
            merged[existingIdx] = {
                ...existing,
                // Upgrade coordinates / highlights / distanceKm if the newer source provides richer metadata
                lat: existing.lat || item.lat,
                lon: existing.lon || item.lon,
                lng: existing.lng ?? item.lng,
                highlights: existing.highlights?.length ? existing.highlights : item.highlights,
                distanceKm: existing.distanceKm ?? item.distanceKm,
                subtitle: existing.subtitle || item.subtitle,
                isRecent: existing.isRecent || item.isRecent,
                source: existing.source || item.source,
            };
            return;
        }

        byNormKey.set(primaryKey, merged.length);
        merged.push(item);
    };

    for (const item of opts.recentMatches) enrichOrAdd(item);
    for (const item of opts.remoteResults) enrichOrAdd(item);
    for (const item of opts.presetMatches) enrichOrAdd(item);

    return merged.slice(0, maxItems);
}
