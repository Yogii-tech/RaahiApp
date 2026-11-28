import AsyncStorage from '@react-native-async-storage/async-storage';
import {
    LocationSearchField,
    LocationSuggestion,
    getPrimaryLocationName,
    normalizeLocationText,
    parseValidCoordinates,
} from './fuzzyLocation';

export interface RecentLocationItem extends LocationSuggestion {
    isRecent: true;
    usedAt: number;
    count: number;
}

const STORAGE_KEY_PREFIX = '@goraahi_recent_locations_';
const MAX_RECENT_LOCATIONS = 20;

const memoryCacheByScope = new Map<string, RecentLocationItem[]>();

function getScopeKey(userId?: string | null): string {
    const trimmed = typeof userId === 'string' ? userId.trim() : '';
    return trimmed ? `${STORAGE_KEY_PREFIX}${trimmed}` : `${STORAGE_KEY_PREFIX}anon`;
}

function buildDedupeKey(item: Pick<LocationSuggestion, 'name' | 'display_name'>): string {
    return normalizeLocationText(getPrimaryLocationName(item)) || normalizeLocationText(item.display_name);
}

function sanitizeStoredItems(raw: unknown): RecentLocationItem[] {
    if (!Array.isArray(raw)) return [];
    const results: RecentLocationItem[] = [];
    for (const entry of raw) {
        if (!entry || typeof entry !== 'object') continue;
        const displayName = typeof (entry as any).display_name === 'string' ? (entry as any).display_name.trim() : '';
        const name = typeof (entry as any).name === 'string' && (entry as any).name.trim()
            ? (entry as any).name.trim()
            : displayName.split(',')[0].trim();
        if (!name && !displayName) continue;
        const coords = parseValidCoordinates((entry as any).lat, (entry as any).lon ?? (entry as any).lng);
        results.push({
            place_id: String((entry as any).place_id || (entry as any).id || `recent-${buildDedupeKey({ name, display_name: displayName })}`),
            id: (entry as any).id ? String((entry as any).id) : undefined,
            name,
            display_name: displayName || name,
            subtitle: typeof (entry as any).subtitle === 'string'
                ? (entry as any).subtitle
                : displayName.split(',').slice(1, 3).join(',').trim(),
            lat: coords ? coords.latStr : '',
            lon: coords ? coords.lonStr : '',
            lng: coords ? coords.lng : undefined,
            type: typeof (entry as any).type === 'string' ? (entry as any).type : 'recent',
            recentField: (entry as any).recentField,
            isRecent: true,
            usedAt: typeof (entry as any).usedAt === 'number' ? (entry as any).usedAt : Date.now(),
            count: typeof (entry as any).count === 'number' ? (entry as any).count : 1,
        });
    }
    return results.sort((a, b) => b.usedAt - a.usedAt).slice(0, MAX_RECENT_LOCATIONS);
}

function sortByFieldPriority(items: RecentLocationItem[], field?: LocationSearchField): RecentLocationItem[] {
    if (!field || field === 'landmark') return items;
    return [...items].sort((a, b) => {
        const aMatches = a.recentField === field ? 1 : 0;
        const bMatches = b.recentField === field ? 1 : 0;
        if (bMatches !== aMatches) return bMatches - aMatches;
        return b.usedAt - a.usedAt;
    });
}

/**
 * Synchronously reads already-hydrated recent locations from memory for instant typing suggestions.
 */
export function getCachedRecentLocations(
    userId?: string | null,
    field?: LocationSearchField
): RecentLocationItem[] {
    const scopeKey = getScopeKey(userId);
    const cached = memoryCacheByScope.get(scopeKey) || [];
    return sortByFieldPriority(cached, field);
}

/**
 * Hydrates and returns persisted recent locations from AsyncStorage (user-scoped).
 */
export async function loadRecentLocations(
    userId?: string | null,
    field?: LocationSearchField
): Promise<RecentLocationItem[]> {
    const scopeKey = getScopeKey(userId);
    try {
        const rawJson = await AsyncStorage.getItem(scopeKey);
        if (!rawJson) {
            if (!memoryCacheByScope.has(scopeKey)) {
                memoryCacheByScope.set(scopeKey, []);
            }
            return sortByFieldPriority(memoryCacheByScope.get(scopeKey) || [], field);
        }
        const parsed = sanitizeStoredItems(JSON.parse(rawJson));
        memoryCacheByScope.set(scopeKey, parsed);
        return sortByFieldPriority(parsed, field);
    } catch {
        return sortByFieldPriority(memoryCacheByScope.get(scopeKey) || [], field);
    }
}

async function persistScopeItems(scopeKey: string, items: RecentLocationItem[]): Promise<void> {
    const trimmed = items.slice(0, MAX_RECENT_LOCATIONS);
    memoryCacheByScope.set(scopeKey, trimmed);
    try {
        await AsyncStorage.setItem(scopeKey, JSON.stringify(trimmed));
    } catch {
        // Ignore AsyncStorage write errors so location selection never fails.
    }
}

/**
 * Records a selected location into user-scoped recent history.
 */
export async function recordRecentLocation(
    item: LocationSuggestion,
    userId?: string | null,
    field?: LocationSearchField
): Promise<RecentLocationItem[]> {
    if (!item || item.type === 'custom') {
        return getCachedRecentLocations(userId, field);
    }
    const primaryName = getPrimaryLocationName(item);
    const displayName = (item.display_name || primaryName).trim();
    const dedupeKey = buildDedupeKey({ name: primaryName, display_name: displayName });
    if (!dedupeKey) {
        return getCachedRecentLocations(userId, field);
    }

    const scopeKey = getScopeKey(userId);
    const current = memoryCacheByScope.has(scopeKey)
        ? [...(memoryCacheByScope.get(scopeKey) || [])]
        : await loadRecentLocations(userId);

    const now = Date.now();
    const existingIdx = current.findIndex(entry => buildDedupeKey(entry) === dedupeKey);
    const existing = existingIdx >= 0 ? current[existingIdx] : null;

    const incomingCoords = parseValidCoordinates(item.lat, item.lon ?? item.lng);
    const existingCoords = existing ? parseValidCoordinates(existing.lat, existing.lon ?? existing.lng) : null;
    const resolvedCoords = incomingCoords ?? existingCoords;

    const nextEntry: RecentLocationItem = {
        place_id: item.place_id || item.id || existing?.place_id || `recent-${dedupeKey}`,
        id: item.id || existing?.id,
        name: primaryName,
        display_name: displayName,
        subtitle: item.subtitle ?? (displayName.split(',').slice(1, 3).join(',').trim() || existing?.subtitle),
        lat: resolvedCoords ? resolvedCoords.latStr : '',
        lon: resolvedCoords ? resolvedCoords.lonStr : '',
        lng: resolvedCoords ? resolvedCoords.lng : undefined,
        type: item.type && item.type !== 'recent' ? item.type : (existing?.type || 'recent'),
        recentField: field ?? item.recentField ?? existing?.recentField,
        isRecent: true,
        usedAt: now,
        count: (existing?.count || 0) + 1,
    };

    const filtered = current.filter((_, idx) => idx !== existingIdx);
    const updated = [nextEntry, ...filtered].slice(0, MAX_RECENT_LOCATIONS);
    await persistScopeItems(scopeKey, updated);
    return sortByFieldPriority(updated, field);
}

/**
 * Seeds local recent-place autocomplete history from `/api/rides/recent` items
 * without overwriting richer coordinates that may already be cached locally.
 */
export async function seedRecentLocationsFromRides(
    rides: any[],
    userId?: string | null
): Promise<RecentLocationItem[]> {
    if (!Array.isArray(rides) || rides.length === 0) {
        return getCachedRecentLocations(userId);
    }

    const scopeKey = getScopeKey(userId);
    const existingList = memoryCacheByScope.has(scopeKey)
        ? [...(memoryCacheByScope.get(scopeKey) || [])]
        : await loadRecentLocations(userId);

    const byKey = new Map<string, RecentLocationItem>();
    for (const item of existingList) {
        const k = buildDedupeKey(item);
        if (k) byKey.set(k, item);
    }

    const baseNow = Date.now();
    let offset = 0;

    for (const ride of rides) {
        if (!ride || typeof ride !== 'object') continue;
        const pairs: Array<{
            rawName: unknown;
            field: LocationSearchField;
            lat?: unknown;
            lon?: unknown;
        }> = [
            { rawName: ride.pickup, field: 'pickup', lat: ride.pickupLat, lon: ride.pickupLng ?? ride.pickupLon },
            { rawName: ride.dropoff, field: 'dropoff', lat: ride.dropoffLat, lon: ride.dropoffLng ?? ride.dropoffLon },
        ];

        for (const pair of pairs) {
            if (typeof pair.rawName !== 'string') continue;
            const trimmed = pair.rawName.trim();
            if (!trimmed) continue;
            const primary = trimmed.split(',')[0].trim();
            const key = normalizeLocationText(primary);
            if (!key) continue;

            const existing = byKey.get(key);
            const incomingCoords = parseValidCoordinates(pair.lat, pair.lon);
            const existingCoords = existing ? parseValidCoordinates(existing.lat, existing.lon ?? existing.lng) : null;
            const resolvedCoords = existingCoords ?? incomingCoords;

            if (existing) {
                byKey.set(key, {
                    ...existing,
                    lat: resolvedCoords ? resolvedCoords.latStr : '',
                    lon: resolvedCoords ? resolvedCoords.lonStr : '',
                    lng: resolvedCoords ? resolvedCoords.lng : undefined,
                    recentField: existing.recentField || pair.field,
                });
            } else {
                byKey.set(key, {
                    place_id: `recent-ride-${key}`,
                    name: primary,
                    display_name: trimmed.includes(',') ? trimmed : `${primary}, Uttarakhand`,
                    subtitle: trimmed.includes(',') ? trimmed.split(',').slice(1, 3).join(',').trim() : 'Recent route',
                    lat: resolvedCoords ? resolvedCoords.latStr : '',
                    lon: resolvedCoords ? resolvedCoords.lonStr : '',
                    lng: resolvedCoords ? resolvedCoords.lng : undefined,
                    type: 'recent',
                    recentField: pair.field,
                    isRecent: true,
                    usedAt: baseNow - (++offset * 1000),
                    count: 1,
                });
            }
        }
    }

    const merged = Array.from(byKey.values())
        .sort((a, b) => b.usedAt - a.usedAt)
        .slice(0, MAX_RECENT_LOCATIONS);

    await persistScopeItems(scopeKey, merged);
    return merged;
}

/**
 * Clears in-memory recent locations cache (intended for unit tests).
 */
export function _resetRecentLocationsForTests(): void {
    memoryCacheByScope.clear();
}
