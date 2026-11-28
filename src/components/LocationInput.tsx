import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    FlatList,
    ActivityIndicator,
    Platform,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import {
    FORM_LABEL_TYPOGRAPHY,
    FORM_INPUT_TEXT_TYPOGRAPHY,
    FORM_INPUT_BOX_METRICS,
} from '../styles/formTypography';
import {
    COMMON_UTTARAKHAND_TOWNS,
    DEFAULT_POPULAR_LOCATIONS,
    LocationSearchField,
    LocationSearchRole,
    LocationSuggestion,
    fuzzyMatchLocations,
    getPrimaryLocationName,
    getSuggestionHighlightSegments,
    normalizeLocationText,
} from '../utils/fuzzyLocation';
import {
    RecentLocationItem,
    getCachedRecentLocations,
    loadRecentLocations,
    recordRecentLocation,
    _resetRecentLocationsForTests,
} from '../utils/recentLocations';
import {
    getCachedLocationSuggestions,
    mergeLocationSuggestions,
    searchLocationSuggestions,
    _resetLocationSearchCacheForTests,
} from '../services/locationSearch';

export type GeoResult = LocationSuggestion;

interface LocationInputProps {
    label: string;
    value: string;
    onChangeText: (text: string) => void;
    onSelect: (result: LocationSuggestion) => void;
    placeholder?: string;
    labelColor?: string;
    containerZIndex?: number;
    field?: LocationSearchField;
    role?: LocationSearchRole;
    userId?: string | null;
    biasCoords?: { lat: number; lng: number } | null;
    allowCustomFallback?: boolean;
}

const LOCATION_SEARCH_DEBOUNCE_MS = 300;
const MIN_REMOTE_SEARCH_LENGTH = 2;
const MAX_DROPDOWN_RESULTS = 8;

export { _resetLocationSearchCacheForTests, _resetRecentLocationsForTests };

const buildCustomResult = (query: string): LocationSuggestion => ({
    place_id: `custom-${normalizeLocationText(query) || 'place'}`,
    name: query,
    display_name: `${query}, Uttarakhand (Custom)`,
    subtitle: 'Custom location',
    lat: '',
    lon: '',
    type: 'custom',
});

function buildIdleSuggestions(recentPlaces: RecentLocationItem[]): LocationSuggestion[] {
    const combined = mergeLocationSuggestions({
        recentMatches: recentPlaces.slice(0, 4),
        remoteResults: [],
        presetMatches: DEFAULT_POPULAR_LOCATIONS,
        limit: 6,
    });
    return combined;
}

function getInstantFuzzyMatches(
    trimmed: string,
    recentPlaces: RecentLocationItem[]
): { recentMatches: LocationSuggestion[]; presetMatches: LocationSuggestion[]; combined: LocationSuggestion[] } {
    const recentMatches = fuzzyMatchLocations(trimmed, recentPlaces, 4);
    const presetMatches = fuzzyMatchLocations(trimmed, COMMON_UTTARAKHAND_TOWNS, 6);
    const combined = mergeLocationSuggestions({
        recentMatches,
        remoteResults: [],
        presetMatches,
        limit: MAX_DROPDOWN_RESULTS,
    });
    return { recentMatches, presetMatches, combined };
}

const LocationInput: React.FC<LocationInputProps> = ({
    label,
    value,
    onChangeText,
    onSelect,
    placeholder,
    labelColor,
    containerZIndex,
    field = 'pickup',
    role = 'passenger',
    userId,
    biasCoords,
    allowCustomFallback = true,
}) => {
    const { colors, isDark } = useTheme();
    const { user, logout } = useAuth();
    const effectiveUserId = userId !== undefined ? userId : user?.id ?? null;

    const [recentPlaces, setRecentPlaces] = useState<RecentLocationItem[]>(() =>
        getCachedRecentLocations(effectiveUserId, field)
    );
    const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
    const [loading, setLoading] = useState(false);
    const [showDropdown, setShowDropdown] = useState(false);
    const [isFocused, setIsFocused] = useState(false);

    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const suggestAbortRef = useRef<AbortController | null>(null);
    const suggestSeqRef = useRef(0);
    const inputFocusedRef = useRef(false);
    const recentPlacesRef = useRef(recentPlaces);
    recentPlacesRef.current = recentPlaces;
    // On web, a click on a dropdown item fires: mousedown -> input blur -> mouseup -> click.
    const mouseDownOnDropdown = useRef(false);

    useEffect(() => {
        let active = true;
        setRecentPlaces(getCachedRecentLocations(effectiveUserId, field));
        loadRecentLocations(effectiveUserId, field).then(items => {
            if (active) {
                setRecentPlaces(items);
            }
        });
        return () => {
            active = false;
        };
    }, [effectiveUserId, field]);

    useEffect(() => {
        return () => {
            if (timerRef.current) clearTimeout(timerRef.current);
            if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
            suggestAbortRef.current?.abort();
        };
    }, []);

    const fetchRemoteSuggestions = async (query: string) => {
        suggestAbortRef.current?.abort();
        const seq = ++suggestSeqRef.current;

        const trimmed = query.trim();
        if (trimmed.length < MIN_REMOTE_SEARCH_LENGTH) {
            setSuggestions(trimmed.length > 0 ? getInstantFuzzyMatches(trimmed, recentPlacesRef.current).combined : []);
            setLoading(false);
            return;
        }

        const { recentMatches, presetMatches, combined: localCombined } = getInstantFuzzyMatches(
            trimmed,
            recentPlacesRef.current
        );

        const cached = getCachedLocationSuggestions({
            query: trimmed,
            field,
            role,
            lat: biasCoords?.lat,
            lng: biasCoords?.lng,
            limit: MAX_DROPDOWN_RESULTS,
        });
        if (cached) {
            const mergedCached = mergeLocationSuggestions({
                recentMatches,
                remoteResults: cached,
                presetMatches,
                limit: MAX_DROPDOWN_RESULTS,
            });
            setSuggestions(
                mergedCached.length > 0
                    ? mergedCached
                    : (allowCustomFallback ? [buildCustomResult(trimmed)] : [])
            );
            setLoading(false);
            return;
        }

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        suggestAbortRef.current = controller;
        setLoading(true);
        try {
            const response = await searchLocationSuggestions({
                query: trimmed,
                field,
                role,
                lat: biasCoords?.lat,
                lng: biasCoords?.lng,
                limit: MAX_DROPDOWN_RESULTS,
                signal: controller?.signal,
                logout,
            });
            if (seq !== suggestSeqRef.current || controller?.signal.aborted) return;

            if (response.ok) {
                const merged = mergeLocationSuggestions({
                    recentMatches,
                    remoteResults: response.results,
                    presetMatches,
                    limit: MAX_DROPDOWN_RESULTS,
                });
                setSuggestions(
                    merged.length > 0
                        ? merged
                        : (allowCustomFallback ? [buildCustomResult(trimmed)] : [])
                );
            } else if (localCombined.length > 0) {
                setSuggestions(localCombined);
            } else {
                setSuggestions(allowCustomFallback ? [buildCustomResult(trimmed)] : []);
            }
        } catch (err: any) {
            if (err?.name === 'AbortError' || controller?.signal.aborted) return;
            console.error('Geocoding search error:', err);
            if (seq === suggestSeqRef.current) {
                if (localCombined.length > 0) {
                    setSuggestions(localCombined);
                } else {
                    setSuggestions(allowCustomFallback ? [buildCustomResult(trimmed)] : []);
                }
            }
        } finally {
            if (seq === suggestSeqRef.current && !controller?.signal.aborted) {
                setLoading(false);
            }
        }
    };

    const scheduleBlurClose = (delayMs: number) => {
        if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
        blurTimerRef.current = setTimeout(() => {
            if (!inputFocusedRef.current && !mouseDownOnDropdown.current) {
                setIsFocused(false);
                setShowDropdown(false);
            }
        }, delayMs);
    };

    const handleTextChange = (text: string) => {
        onChangeText(text);
        setShowDropdown(true);
        if (timerRef.current) clearTimeout(timerRef.current);

        const trimmed = text.trim();
        if (!trimmed) {
            suggestSeqRef.current++;
            suggestAbortRef.current?.abort();
            setLoading(false);
            setSuggestions([]);
            return;
        }

        // Instant zero-network fuzzy match across recent history + local Uttarakhand hubs
        const { recentMatches, presetMatches, combined } = getInstantFuzzyMatches(
            trimmed,
            recentPlacesRef.current
        );

        if (trimmed.length >= MIN_REMOTE_SEARCH_LENGTH) {
            const cached = getCachedLocationSuggestions({
                query: trimmed,
                field,
                role,
                lat: biasCoords?.lat,
                lng: biasCoords?.lng,
                limit: MAX_DROPDOWN_RESULTS,
            });
            if (cached) {
                suggestSeqRef.current++;
                suggestAbortRef.current?.abort();
                setLoading(false);
                const mergedCached = mergeLocationSuggestions({
                    recentMatches,
                    remoteResults: cached,
                    presetMatches,
                    limit: MAX_DROPDOWN_RESULTS,
                });
                setSuggestions(
                    mergedCached.length > 0
                        ? mergedCached
                        : (allowCustomFallback ? [buildCustomResult(trimmed)] : [])
                );
                return;
            }

            suggestSeqRef.current++;
            suggestAbortRef.current?.abort();
            setLoading(false);
            setSuggestions(combined);
            timerRef.current = setTimeout(() => {
                fetchRemoteSuggestions(trimmed);
            }, LOCATION_SEARCH_DEBOUNCE_MS);
        } else {
            suggestSeqRef.current++;
            suggestAbortRef.current?.abort();
            setLoading(false);
            setSuggestions(combined);
        }
    };

    const handleSelect = (item: LocationSuggestion) => {
        if (timerRef.current) clearTimeout(timerRef.current);
        if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
        suggestSeqRef.current++;
        suggestAbortRef.current?.abort();
        setLoading(false);

        const selectedName = getPrimaryLocationName(item);
        onChangeText(selectedName);
        onSelect(item);

        if (item.type !== 'custom') {
            recordRecentLocation(item, effectiveUserId, field)
                .then(updated => {
                    setRecentPlaces(updated);
                })
                .catch(() => {});
        }

        setSuggestions([]);
        setShowDropdown(false);
        setIsFocused(false);
        inputFocusedRef.current = false;
        mouseDownOnDropdown.current = false;
    };

    const trimmedValue = value.trim();
    const showIdleList = isFocused && trimmedValue.length === 0 && suggestions.length === 0;
    const idleSuggestions = showIdleList ? buildIdleSuggestions(recentPlaces) : [];
    const displayList = suggestions.length > 0 ? suggestions : idleSuggestions;
    const shouldShow = showDropdown && (displayList.length > 0 || loading);
    const hasRecentInIdle = idleSuggestions.some(item => item.isRecent);

    return (
        <View style={[styles.container, { zIndex: containerZIndex !== undefined ? containerZIndex : 100 }]}>
            <Text style={[styles.label, { color: labelColor || colors.subtextColor }]}>
                {label.toUpperCase()}
            </Text>
            <View style={styles.spacer6} />
            <View style={[
                styles.inputWrapper,
                {
                    backgroundColor: colors.inputFillColor,
                    borderColor: isFocused ? colors.primary : colors.inputBorderColor,
                    borderWidth: isFocused ? 2 : 1,
                },
            ]}>
                <TextInput
                    style={[
                        styles.input,
                        { color: colors.textColor },
                        // @ts-ignore
                        Platform.OS === 'web' && { outlineStyle: 'none', borderWidth: 0 },
                    ]}
                    value={value}
                    onChangeText={handleTextChange}
                    onFocus={() => {
                        if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
                        inputFocusedRef.current = true;
                        setIsFocused(true);
                        setShowDropdown(true);
                        loadRecentLocations(effectiveUserId, field)
                            .then(items => setRecentPlaces(items))
                            .catch(() => {});
                    }}
                    onBlur={() => {
                        inputFocusedRef.current = false;
                        if (mouseDownOnDropdown.current) return;
                        scheduleBlurClose(200);
                    }}
                    placeholder={placeholder}
                    placeholderTextColor={colors.subtextColor}
                    autoComplete="off"
                />
                {loading && <ActivityIndicator size="small" color={colors.primary} style={styles.loader} />}
            </View>

            {shouldShow && (
                <View
                    style={[
                        styles.dropdown,
                        {
                            backgroundColor: colors.cardColor,
                            borderColor: colors.borderColor,
                            shadowColor: isDark ? '#000' : colors.primary,
                        },
                    ]}
                    {...(Platform.OS === 'web' ? {
                        onMouseDown: () => {
                            if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
                            mouseDownOnDropdown.current = true;
                        },
                        onMouseUp: () => {
                            mouseDownOnDropdown.current = false;
                            if (!inputFocusedRef.current) {
                                scheduleBlurClose(150);
                            }
                        },
                        onMouseLeave: () => {
                            if (mouseDownOnDropdown.current) {
                                mouseDownOnDropdown.current = false;
                                if (!inputFocusedRef.current) {
                                    scheduleBlurClose(150);
                                }
                            }
                        },
                    } as any : {})}
                >
                    {showIdleList && (
                        <View style={styles.sectionHeader}>
                            <Text style={styles.sectionHeaderText}>
                                {hasRecentInIdle ? '🕒 RECENT & POPULAR' : '🔥 POPULAR RECOMMENDATIONS'}
                            </Text>
                        </View>
                    )}
                    <FlatList
                        data={displayList}
                        keyExtractor={(item, index) => item.place_id?.toString() || index.toString()}
                        renderItem={({ item }) => {
                            const segments = getSuggestionHighlightSegments(item, trimmedValue);
                            const subtitleParts: string[] = [];
                            const baseSub = item.subtitle || item.display_name.split(',').slice(1, 3).join(',').trim();
                            if (baseSub) subtitleParts.push(baseSub);
                            if (item.isRecent) subtitleParts.push('Recent');
                            if (typeof item.distanceKm === 'number' && Number.isFinite(item.distanceKm)) {
                                subtitleParts.push(`${item.distanceKm.toFixed(1)} km`);
                            }

                            const iconEmoji = item.isRecent
                                ? '🕒'
                                : (item.type === 'popular' && suggestions.length === 0 ? '✨' : '📍');

                            return (
                                <TouchableOpacity
                                    style={[styles.item, { borderBottomColor: colors.borderColor }]}
                                    onPress={() => handleSelect(item)}>
                                    <View style={styles.itemIconContainer}>
                                        <Text style={styles.itemIcon}>{iconEmoji}</Text>
                                    </View>
                                    <View style={styles.itemInfo}>
                                        {segments.length === 1 ? (
                                            <Text
                                                style={[
                                                    styles.itemName,
                                                    { color: segments[0].highlighted ? colors.primary : colors.textColor },
                                                    segments[0].highlighted && styles.itemNameHighlighted,
                                                ]}
                                                numberOfLines={1}
                                            >
                                                {segments[0].text}
                                            </Text>
                                        ) : (
                                            <Text style={[styles.itemName, { color: colors.textColor }]} numberOfLines={1}>
                                                {segments.map((seg, idx) => (
                                                    <Text
                                                        key={idx}
                                                        style={seg.highlighted ? [styles.itemNameHighlighted, { color: colors.primary }] : undefined}
                                                    >
                                                        {seg.text}
                                                    </Text>
                                                ))}
                                            </Text>
                                        )}
                                        {subtitleParts.length > 0 && (
                                            <Text style={[styles.itemSub, { color: colors.subtextColor }]} numberOfLines={1}>
                                                {subtitleParts.join(' · ')}
                                            </Text>
                                        )}
                                    </View>
                                </TouchableOpacity>
                            );
                        }}
                        style={{ maxHeight: 250 }}
                        keyboardShouldPersistTaps="always"
                    />
                </View>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        width: '100%',
        zIndex: 100,
    },
    label: {
        ...FORM_LABEL_TYPOGRAPHY,
        marginBottom: 8,
    },
    spacer6: { height: 0 },
    inputWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        ...FORM_INPUT_BOX_METRICS,
    },
    input: {
        flex: 1,
        ...FORM_INPUT_TEXT_TYPOGRAPHY,
        height: '100%',
        padding: 0,
        backgroundColor: 'transparent',
    },
    loader: {
        marginLeft: 8,
    },
    dropdown: {
        position: 'absolute',
        top: 85,
        left: 0,
        right: 0,
        borderRadius: 16,
        borderWidth: 1,
        elevation: 10,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.2,
        shadowRadius: 20,
        zIndex: 1000,
        overflow: 'hidden',
    },
    sectionHeader: {
        paddingVertical: 10,
        paddingHorizontal: 16,
        backgroundColor: 'rgba(255,255,255,0.03)',
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(255,255,255,0.05)',
    },
    sectionHeaderText: {
        fontSize: 10,
        fontWeight: '900',
        color: '#888',
        letterSpacing: 1,
    },
    item: {
        flexDirection: 'row',
        paddingVertical: 12,
        paddingHorizontal: 16,
        borderBottomWidth: 1,
        alignItems: 'center',
    },
    itemIconContainer: {
        width: 32,
        height: 32,
        borderRadius: 8,
        backgroundColor: 'rgba(255,255,255,0.05)',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12,
    },
    itemIcon: {
        fontSize: 14,
    },
    itemInfo: {
        flex: 1,
    },
    itemName: {
        fontSize: 14,
        fontWeight: '600',
    },
    itemNameHighlighted: {
        fontWeight: '800',
    },
    itemSub: {
        fontSize: 11,
        marginTop: 2,
    },
});

export default LocationInput;
