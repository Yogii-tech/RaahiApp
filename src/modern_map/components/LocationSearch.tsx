/**
 * LocationSearch Component
 * ────────────────────────────────────────────────────────────
 * • Autocomplete input with instant local fuzzy + ES backend search
 * • Recent locations & match highlighting
 * • Keyboard navigation (↑↓ Enter Esc)
 * • "Use Current Location" shortcut
 * ────────────────────────────────────────────────────────────
 */
import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { searchPlaces, GeoResult } from '../services/geocoding';
import {
  COMMON_UTTARAKHAND_TOWNS,
  LocationSearchField,
  LocationSearchRole,
  fuzzyMatchLocations,
  getSuggestionHighlightSegments,
} from '../../utils/fuzzyLocation';
import {
  RecentLocationItem,
  getCachedRecentLocations,
  loadRecentLocations,
  recordRecentLocation,
} from '../../utils/recentLocations';
import {
  getCachedLocationSuggestions,
  mergeLocationSuggestions,
} from '../../services/locationSearch';
import styles from './LocationSearch.module.css';

interface LocationSearchProps {
  placeholder: string;
  icon: 'pickup' | 'drop';
  value: string;
  onSelect: (result: GeoResult) => void;
  onUseCurrentLocation?: () => void;
  field?: LocationSearchField;
  role?: LocationSearchRole;
  userId?: string | null;
  biasCoords?: { lat: number; lng: number } | null;
}

function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export default function LocationSearch({
  placeholder,
  icon,
  value,
  onSelect,
  onUseCurrentLocation,
  field,
  role = 'user',
  userId,
  biasCoords,
}: LocationSearchProps) {
  const effectiveField: LocationSearchField = field ?? (icon === 'pickup' ? 'pickup' : 'dropoff');
  const [query, setQuery] = useState(value);
  const [recentPlaces, setRecentPlaces] = useState<RecentLocationItem[]>(() =>
    getCachedRecentLocations(userId, effectiveField)
  );
  const [resultsState, setResultsState] = useState<{ query: string; items: GeoResult[] }>({
    query: '',
    items: [],
  });
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchSeqRef = useRef(0);
  const skipNextSearchRef = useRef(false);
  const recentPlacesRef = useRef(recentPlaces);
  recentPlacesRef.current = recentPlaces;

  const debouncedQuery = useDebounce(query, 300);

  useEffect(() => {
    let active = true;
    setRecentPlaces(getCachedRecentLocations(userId, effectiveField));
    loadRecentLocations(userId, effectiveField).then(items => {
      if (active) setRecentPlaces(items);
    });
    return () => {
      active = false;
    };
  }, [userId, effectiveField]);

  useEffect(() => {
    skipNextSearchRef.current = true;
    setQuery(value);
    setResultsState({ query: '', items: [] });
  }, [value]);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current) {
        clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
    };
  }, []);

  // Instant local fuzzy matches while typing (>= 1 char)
  const instantLocal = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return { recentMatches: [], presetMatches: [], combined: [] };
    const recentMatches = fuzzyMatchLocations(trimmed, recentPlaces, 4);
    const presetMatches = fuzzyMatchLocations(trimmed, COMMON_UTTARAKHAND_TOWNS, 6);
    const combined = mergeLocationSuggestions({
      recentMatches,
      remoteResults: [],
      presetMatches,
      limit: 8,
    });
    return { recentMatches, presetMatches, combined };
  }, [query, recentPlaces]);

  // Fetch Elasticsearch/backend suggestions after debounce (>= 2 chars)
  useEffect(() => {
    const seq = ++searchSeqRef.current;

    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      setLoading(false);
      return;
    }

    const trimmed = debouncedQuery.trim();
    if (!trimmed) {
      setResultsState({ query: '', items: [] });
      setLoading(false);
      return;
    }

    const recentMatches = fuzzyMatchLocations(trimmed, recentPlacesRef.current, 4);
    const presetMatches = fuzzyMatchLocations(trimmed, COMMON_UTTARAKHAND_TOWNS, 6);

    if (trimmed.length < 2) {
      setResultsState({
        query: trimmed,
        items: mergeLocationSuggestions({
          recentMatches,
          remoteResults: [],
          presetMatches,
          limit: 8,
        }),
      });
      setLoading(false);
      return;
    }

    const cached = getCachedLocationSuggestions({
      query: trimmed,
      field: effectiveField,
      role,
      lat: biasCoords?.lat,
      lng: biasCoords?.lng,
      limit: 8,
    });
    if (cached) {
      setResultsState({
        query: trimmed,
        items: mergeLocationSuggestions({
          recentMatches,
          remoteResults: cached,
          presetMatches,
          limit: 8,
        }),
      });
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    searchPlaces(trimmed, {
      signal: controller.signal,
      field: effectiveField,
      role,
      lat: biasCoords?.lat,
      lng: biasCoords?.lng,
      limit: 8,
    })
      .then((data) => {
        if (!controller.signal.aborted && seq === searchSeqRef.current) {
          setResultsState({
            query: trimmed,
            items: mergeLocationSuggestions({
              recentMatches,
              remoteResults: data,
              presetMatches,
              limit: 8,
            }),
          });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted && seq === searchSeqRef.current) {
          setResultsState({
            query: trimmed,
            items: mergeLocationSuggestions({
              recentMatches,
              remoteResults: [],
              presetMatches,
              limit: 8,
            }),
          });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted && seq === searchSeqRef.current) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [debouncedQuery, effectiveField, role, biasCoords?.lat, biasCoords?.lng]);

  const handleSelect = useCallback((r: GeoResult) => {
    skipNextSearchRef.current = true;
    searchSeqRef.current += 1;
    setQuery(r.display_name);
    setResultsState({ query: '', items: [] });
    setLoading(false);
    setActiveIdx(-1);
    setFocused(false);
    if (r.type !== 'custom') {
      recordRecentLocation(r, userId, effectiveField)
        .then(updated => setRecentPlaces(updated))
        .catch(() => {});
    }
    onSelect(r);
    inputRef.current?.blur();
  }, [onSelect, userId, effectiveField]);

  const trimmedQuery = query.trim();
  const cachedRemote = useMemo(() => {
    if (trimmedQuery.length < 2) return undefined;
    return getCachedLocationSuggestions({
      query: trimmedQuery,
      field: effectiveField,
      role,
      lat: biasCoords?.lat,
      lng: biasCoords?.lng,
      limit: 8,
    });
  }, [trimmedQuery, effectiveField, role, biasCoords?.lat, biasCoords?.lng]);

  const hasFreshRemoteResults = resultsState.query === trimmedQuery || Boolean(cachedRemote);
  const displayResults: GeoResult[] = useMemo(() => {
    if (trimmedQuery.length === 0) {
      return recentPlaces.slice(0, 4);
    }
    if (cachedRemote) {
      return mergeLocationSuggestions({
        recentMatches: instantLocal.recentMatches,
        remoteResults: cachedRemote,
        presetMatches: instantLocal.presetMatches,
        limit: 8,
      });
    }
    if (resultsState.query === trimmedQuery && resultsState.items.length > 0) {
      return resultsState.items;
    }
    return instantLocal.combined;
  }, [trimmedQuery, recentPlaces, cachedRemote, resultsState.query, resultsState.items, instantLocal]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!displayResults.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx(i => Math.min(i + 1, displayResults.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && activeIdx >= 0 && displayResults[activeIdx]) {
      e.preventDefault();
      handleSelect(displayResults[activeIdx]);
    } else if (e.key === 'Escape') {
      setResultsState({ query: '', items: [] });
      setActiveIdx(-1);
      inputRef.current?.blur();
    }
  };

  const canShowCurrentLocation = Boolean(onUseCurrentLocation && query.length === 0);
  const canShowNoResult =
    displayResults.length === 0 &&
    !loading &&
    hasFreshRemoteResults &&
    debouncedQuery.trim().length >= 2 &&
    trimmedQuery.length >= 2;
  const showDropdown = focused && (displayResults.length > 0 || loading || canShowCurrentLocation || canShowNoResult);

  return (
    <div className={styles.wrapper}>
      <div className={`${styles.inputRow} ${focused ? styles.focused : ''}`}>
        <span className={`${styles.dot} ${styles[icon]}`} />
        <input
          ref={inputRef}
          className={styles.input}
          placeholder={placeholder}
          value={query}
          onChange={e => {
            skipNextSearchRef.current = false;
            const nextVal = e.target.value;
            setQuery(nextVal);
            if (!nextVal.trim()) {
              setResultsState({ query: '', items: [] });
            }
            setActiveIdx(-1);
          }}
          onFocus={() => {
            if (blurTimerRef.current) {
              clearTimeout(blurTimerRef.current);
              blurTimerRef.current = null;
            }
            setFocused(true);
            loadRecentLocations(userId, effectiveField)
              .then(items => setRecentPlaces(items))
              .catch(() => {});
          }}
          onBlur={() => {
            if (blurTimerRef.current) {
              clearTimeout(blurTimerRef.current);
            }
            blurTimerRef.current = setTimeout(() => {
              blurTimerRef.current = null;
              setFocused(false);
            }, 200);
          }}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          spellCheck={false}
        />
        {loading && <span className={styles.spinner} />}
        {query && !loading && (
          <button
            className={styles.clearBtn}
            onClick={() => {
              setQuery('');
              setResultsState({ query: '', items: [] });
              inputRef.current?.focus();
            }}
            tabIndex={-1}
          >✕</button>
        )}
      </div>

      {showDropdown && (
        <ul ref={listRef} className={styles.dropdown}>
          {canShowCurrentLocation && onUseCurrentLocation && (
            <li
              className={styles.item}
              onMouseDown={() => {
                setFocused(false);
                onUseCurrentLocation();
              }}
            >
              <span className={styles.itemIcon}>📍</span>
              <span className={styles.itemText}>Use current location</span>
            </li>
          )}
          {trimmedQuery.length === 0 && displayResults.length > 0 && (
            <li className={styles.sectionHeader}>Recent locations</li>
          )}
          {displayResults.map((r, i) => {
            const segments = getSuggestionHighlightSegments(r, trimmedQuery);
            const subParts: string[] = [];
            const baseSub = r.subtitle || r.display_name.split(',').slice(1, 3).join(',').trim();
            if (baseSub) subParts.push(baseSub);
            if (r.isRecent) subParts.push('Recent');
            if (typeof r.distanceKm === 'number' && Number.isFinite(r.distanceKm)) {
              subParts.push(`${r.distanceKm.toFixed(1)} km`);
            }

            return (
              <li
                key={r.place_id}
                className={`${styles.item} ${i === activeIdx ? styles.active : ''}`}
                onMouseDown={() => handleSelect(r)}
              >
                <span className={styles.itemIcon}>
                  {r.isRecent ? '🕒' : (icon === 'pickup' ? '🟢' : '🔴')}
                </span>
                <div className={styles.itemInfo}>
                  <span className={styles.itemName}>
                    {segments.map((seg, idx) =>
                      seg.highlighted ? (
                        <strong key={idx} className={styles.highlight}>{seg.text}</strong>
                      ) : (
                        <span key={idx}>{seg.text}</span>
                      )
                    )}
                  </span>
                  {subParts.length > 0 && (
                    <span className={styles.itemSub}>
                      {subParts.join(' · ')}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
          {canShowNoResult && (
            <li className={`${styles.item} ${styles.noResult}`}>
              No results found for "{query}"
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
