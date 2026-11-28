(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Text, TextInput, TouchableOpacity } from 'react-native';

const mockApiRequest = jest.fn<Promise<any>, any[]>();
const mockLogout = jest.fn(async () => {});
const mockSetAuth = jest.fn(async () => {});
const mockNotify = jest.fn();
const mockAsyncStorageStore = new Map<string, string>();

let mockCurrentUser: any = {
    id: 'user-passenger-1',
    name: 'Test Traveler',
    phone_number: '9999999999',
    role: 'passenger',
    verification_status: 'verified',
};

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(async (key: string) => mockAsyncStorageStore.get(key) ?? null),
    setItem: jest.fn(async (key: string, val: string) => {
        mockAsyncStorageStore.set(key, val);
    }),
    removeItem: jest.fn(async (key: string) => {
        mockAsyncStorageStore.delete(key);
    }),
}));

jest.mock('@react-navigation/native', () => ({
    useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
    useRoute: () => ({ params: {} }),
    useIsFocused: () => true,
}));

jest.mock('react-native-vector-icons/Ionicons', () => 'Icon');

jest.mock('../src/context/ThemeContext', () => ({
    useTheme: () => ({
        isDark: true,
        colors: {
            background: '#111',
            cardColor: '#1F2937',
            borderColor: '#374151',
            textColor: '#F9FAFB',
            subtextColor: '#9CA3AF',
            primary: '#5B4FFF',
            accentColor: '#00FFFF',
            inputFillColor: '#1F2937',
            inputBorderColor: '#374151',
        },
    }),
}));

jest.mock('../src/context/LanguageContext', () => ({
    useLanguage: () => ({
        t: (key: string) => key,
    }),
}));

jest.mock('../src/context/AuthContext', () => ({
    useAuth: () => ({
        token: 'test-token',
        refreshToken: 'test-refresh',
        user: mockCurrentUser,
        isAuthenticated: true,
        isInitialLoading: false,
        logout: mockLogout,
        setAuth: mockSetAuth,
    }),
}));

jest.mock('../src/utils/api', () => ({
    apiRequest: (...args: any[]) => mockApiRequest(...args),
    getAuthSessionGeneration: () => 1,
}));

jest.mock('../src/utils/notify', () => ({
    notify: (...args: any[]) => mockNotify(...args),
    confirmAction: jest.fn(),
}));

jest.mock('../src/utils/documentUpload', () => ({
    uploadDocumentFile: jest.fn(),
    notify: (...args: any[]) => mockNotify(...args),
}));

jest.mock('../src/utils/browserHistory', () => ({
    pushSubViewHistory: jest.fn(),
    popSubViewHistory: jest.fn(),
    useBrowserBack: jest.fn(),
}));

jest.mock('../src/utils/formDraftStorage', () => ({
    saveFormDraft: jest.fn(),
    loadFormDraft: jest.fn((_k: string, fallback: string) => fallback),
    clearFormDraft: jest.fn(),
    getTodayDisplayDate: () => '15/11/2026',
    isTodayOrFutureDisplayDate: () => true,
    resolveDraftDate: (val: string) => val || '15/11/2026',
}));

jest.mock('../src/screens/AvailableRidesScreen', () => () => null);
jest.mock('../src/screens/BookRideScreen', () => () => null);
jest.mock('../src/screens/ResubmitDocsView', () => () => null);
jest.mock('../src/modern_map/components/MapView', () => {
    const ReactLocal = require('react');
    return ReactLocal.forwardRef(() => null);
});
jest.mock('../src/modern_map/components/LiveTrackingPanel', () => () => null);
jest.mock('../src/modern_map/hooks/useUserLocation', () => ({
    useUserLocation: () => ({
        location: { lat: 30.3165, lng: 78.0322, accuracy: 10, heading: 0 },
        error: null,
        isLocating: false,
        relocate: jest.fn(),
    }),
}));

import {
    COMMON_UTTARAKHAND_TOWNS,
    computeHighlightSegments,
    damerauLevenshtein,
    fuzzyMatchLocations,
    getSuggestionHighlightSegments,
    parseEmHighlights,
    parseValidCoordinates,
} from '../src/utils/fuzzyLocation';
import {
    _resetRecentLocationsForTests,
    loadRecentLocations,
    recordRecentLocation,
    seedRecentLocationsFromRides,
} from '../src/utils/recentLocations';
import {
    _resetLocationSearchCacheForTests,
    buildLocationSearchEndpoint,
    mergeLocationSuggestions,
    normalizeLocationRecord,
    parseLocationSearchResponse,
    searchLocationSuggestions,
} from '../src/services/locationSearch';
import LocationInput from '../src/components/LocationInput';
import LocationSearch from '../src/modern_map/components/LocationSearch';
import { searchPlaces } from '../src/modern_map/services/geocoding';
import ModernMapApp from '../src/modern_map/ModernMapApp';
import HomeScreen from '../src/screens/HomeScreen';
import ParcelBookingView from '../src/screens/ParcelBookingView';

const jsonResponse = (body: any, ok = true, status = 200) => ({
    ok,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
});

const flushMicrotasks = async (cycles = 6) => {
    for (let i = 0; i < cycles; i += 1) {
        await Promise.resolve();
    }
};

const collectNodeText = (node: ReactTestRenderer.ReactTestInstance): string => {
    const walk = (inst: ReactTestRenderer.ReactTestInstance | string | number, insideText = false): string => {
        if (typeof inst === 'string' || typeof inst === 'number') return String(inst);
        if (!inst || typeof inst !== 'object') return '';
        const isText = inst.type === Text || insideText;
        return (inst.children || []).map(child => walk(child as any, isText)).join(isText ? '' : ' ');
    };
    return walk(node).replace(/\s+/g, ' ').trim();
};

const collectElementText = (node: ReactTestRenderer.ReactTestInstance): string => {
    const walk = (inst: ReactTestRenderer.ReactTestInstance | string | number): string => {
        if (typeof inst === 'string' || typeof inst === 'number') return String(inst);
        if (!inst || typeof inst !== 'object') return '';
        return (inst.children || []).map(child => walk(child as any)).join('');
    };
    return walk(node);
};

describe('Elasticsearch & Fuzzy Location Search', () => {
    const originalFetch = (global as any).fetch;
    let activeRenderer: ReactTestRenderer.ReactTestRenderer | null = null;

    beforeEach(() => {
        jest.clearAllMocks();
        mockAsyncStorageStore.clear();
        _resetLocationSearchCacheForTests();
        _resetRecentLocationsForTests();
        mockCurrentUser = {
            id: 'user-passenger-1',
            name: 'Test Traveler',
            phone_number: '9999999999',
            role: 'passenger',
            verification_status: 'verified',
        };
    });

    afterEach(async () => {
        if (activeRenderer) {
            const toUnmount = activeRenderer;
            activeRenderer = null;
            await act(async () => {
                toUnmount.unmount();
            });
        }
        jest.useRealTimers();
        jest.restoreAllMocks();
        (global as any).fetch = originalFetch;
    });

    test('fuzzyLocation matches typos, transpositions, mid-word prefixes, and aliases', () => {
        expect(damerauLevenshtein('almroa', 'almora', 2)).toBe(1);
        expect(damerauLevenshtein('bageswar', 'bageshwar', 2)).toBe(1);

        expect(fuzzyMatchLocations('almroa', COMMON_UTTARAKHAND_TOWNS)[0]?.name).toBe('Almora');
        expect(fuzzyMatchLocations('bageswar', COMMON_UTTARAKHAND_TOWNS)[0]?.name).toBe('Bageshwar');
        expect(fuzzyMatchLocations('naintal', COMMON_UTTARAKHAND_TOWNS)[0]?.name).toBe('Nainital');
        expect(fuzzyMatchLocations('dehrd', COMMON_UTTARAKHAND_TOWNS)[0]?.name).toBe('Dehradun');
        expect(fuzzyMatchLocations('rima', COMMON_UTTARAKHAND_TOWNS)[0]?.name).toBe('Reema');
        expect(fuzzyMatchLocations('kathgodam', COMMON_UTTARAKHAND_TOWNS)[0]?.name).toBe('Haldwani');
        expect(fuzzyMatchLocations('zzzzqqq', COMMON_UTTARAKHAND_TOWNS)).toEqual([]);
    });

    test('highlight parser safely parses ES <em> tags and computes fuzzy client highlights', () => {
        const parsed = parseEmHighlights('<em>Bagesh</em>war <script>alert(1)</script>Stand');
        expect(parsed).toEqual([
            { text: 'Bagesh', highlighted: true },
            { text: 'war alert(1)Stand', highlighted: false },
        ]);

        const fromEs = getSuggestionHighlightSegments(
            {
                name: 'Bageshwar',
                display_name: 'Bageshwar, Uttarakhand, India',
                highlights: ['<em>Bageshwar</em>, Uttarakhand, India'],
            },
            'bageswar'
        );
        expect(fromEs).toEqual([{ text: 'Bageshwar', highlighted: true }]);

        const entityHighlight = getSuggestionHighlightSegments(
            {
                name: "B&B Point's \"View\"",
                display_name: "B&B Point's \"View\", Nainital",
                highlights: ['<em>B&amp;B</em> Point&#39;s &quot;View&quot;, Nainital'],
            },
            'b&b'
        );
        expect(entityHighlight).toEqual([
            { text: 'B&B', highlighted: true },
            { text: " Point's \"View\"", highlighted: false },
        ]);

        const clientFuzzy = computeHighlightSegments('Almora', 'almroa');
        expect(clientFuzzy.some(s => s.highlighted && s.text === 'Almora')).toBe(true);

        const prefixHighlight = computeHighlightSegments('Dehradun ISBT', 'dehr');
        expect(prefixHighlight).toEqual([
            { text: 'Dehr', highlighted: true },
            { text: 'adun ISBT', highlighted: false },
        ]);
    });

    test('recentLocations persists user-scoped places, skips custom entries, and seeds from /api/rides/recent', async () => {
        await recordRecentLocation(
            {
                place_id: 'custom-xyz',
                name: 'Unknown',
                display_name: 'Unknown, Uttarakhand (Custom)',
                lat: '',
                lon: '',
                type: 'custom',
            },
            'u1',
            'pickup'
        );
        expect(await loadRecentLocations('u1')).toHaveLength(0);

        await recordRecentLocation(
            {
                place_id: 'loc-1',
                name: 'Kotdwar',
                display_name: 'Kotdwar, Uttarakhand',
                lat: '29.7491',
                lon: '78.5255',
                type: 'town',
            },
            'u1',
            'dropoff'
        );
        await recordRecentLocation(
            {
                place_id: 'loc-2',
                name: 'Rishikesh',
                display_name: 'Rishikesh, Uttarakhand',
                lat: '30.0869',
                lon: '78.2676',
                type: 'town',
            },
            'u1',
            'pickup'
        );

        const pickupOrder = await loadRecentLocations('u1', 'pickup');
        expect(pickupOrder.map(i => i.name)).toEqual(['Rishikesh', 'Kotdwar']);

        const dropoffOrder = await loadRecentLocations('u1', 'dropoff');
        expect(dropoffOrder[0].name).toBe('Kotdwar');

        // Seeding from rides should keep Kotdwar's existing coords while leaving ungeocoded places empty (not "0")
        await seedRecentLocationsFromRides(
            [{ pickup: 'Kotdwar', dropoff: 'Pauri' }],
            'u1'
        );
        const afterSeed = await loadRecentLocations('u1');
        const kotdwar = afterSeed.find(i => i.name === 'Kotdwar');
        const pauri = afterSeed.find(i => i.name === 'Pauri');
        expect(kotdwar?.lat).toBe('29.7491');
        expect(pauri).toBeDefined();
        expect(pauri?.lat).toBe('');
        expect(pauri?.lon).toBe('');
        expect(pauri?.lng).toBeUndefined();
        expect(await loadRecentLocations('u2')).toHaveLength(0);
    });

    test('locationSearch service builds ES context params, guards (0, 0) coords, parses envelope + legacy arrays, and caches by context', async () => {
        expect(parseValidCoordinates(0, 0)).toBeNull();
        expect(parseValidCoordinates('', '')).toBeNull();
        expect(parseValidCoordinates(null, null)).toBeNull();
        expect(parseValidCoordinates(29.2183, 79.513)).not.toBeNull();

        const zeroNormalized = normalizeLocationRecord({
            id: 'loc_haldwani_uncoord',
            name: 'Haldwani',
            display_name: 'Haldwani, Uttarakhand',
            lat: 0,
            lon: 0,
            lng: 0,
            type: 'recent',
        });
        expect(zeroNormalized).toMatchObject({ lat: '', lon: '', lng: undefined });

        const haldwaniPreset = COMMON_UTTARAKHAND_TOWNS.find(t => t.name === 'Haldwani')!;
        const mergedWithPreset = mergeLocationSuggestions({
            recentMatches: [],
            remoteResults: zeroNormalized ? [zeroNormalized] : [],
            presetMatches: [haldwaniPreset],
        });
        expect(mergedWithPreset[0].lat).toBe('29.2183');
        expect(mergedWithPreset[0].lon).toBe('79.5130');

        const endpoint = buildLocationSearchEndpoint({
            query: 'bageswar',
            field: 'pickup',
            role: 'driver',
            lat: 30.3165,
            lng: 78.0322,
            limit: 8,
        });
        expect(endpoint).toBe(
            '/api/location/search?q=bageswar&field=pickup&role=driver&lat=30.3165&lng=78.0322&limit=8'
        );
        expect(endpoint).not.toContain('Uttarakhand');
        expect(buildLocationSearchEndpoint({ query: 'pauri', lat: 0, lng: 0 })).toBe('/api/location/search?q=pauri');

        const envParsed = parseLocationSearchResponse({
            query: 'bageswar',
            field: 'pickup',
            role: 'driver',
            source: 'elasticsearch',
            results: [
                {
                    id: 'loc_bageshwar',
                    name: 'Bageshwar',
                    display_name: 'Bageshwar, Uttarakhand, India',
                    subtitle: 'Uttarakhand, India',
                    type: 'town',
                    lat: 29.837,
                    lon: 79.7713,
                    lng: 79.7713,
                    score: 42.5,
                    distanceKm: 1.2,
                    highlights: ['<em>Bageshwar</em>'],
                },
            ],
        });
        expect(envParsed.source).toBe('elasticsearch');
        expect(envParsed.results[0]).toMatchObject({
            place_id: 'loc_bageshwar',
            name: 'Bageshwar',
            lat: '29.837',
            lon: '79.7713',
            distanceKm: 1.2,
            highlights: ['<em>Bageshwar</em>'],
        });

        mockApiRequest.mockResolvedValueOnce(
            jsonResponse({
                query: 'pauri',
                source: 'elasticsearch',
                results: [
                    {
                        id: 'loc_pauri',
                        name: 'Pauri',
                        display_name: 'Pauri, Uttarakhand',
                        lat: 30.1458,
                        lng: 78.7758,
                        type: 'town',
                    },
                ],
            })
        );

        const first = await searchLocationSuggestions({ query: 'pauri', field: 'dropoff', role: 'passenger' });
        const second = await searchLocationSuggestions({ query: 'pauri', field: 'dropoff', role: 'passenger' });
        expect(first.ok).toBe(true);
        expect(first.results[0].lon).toBe('78.7758');
        expect(second.fromCache).toBe(true);
        expect(mockApiRequest).toHaveBeenCalledTimes(1);
    });

    test('LocationInput renders instant fuzzy matches, calls ES with field/role/biasCoords, merges & highlights, and saves recents', async () => {
        jest.useFakeTimers();

        mockApiRequest.mockImplementation(async (endpoint: string) => {
            if (endpoint.startsWith('/api/location/search')) {
                return jsonResponse({
                    query: 'bageswar',
                    field: 'dropoff',
                    role: 'driver',
                    source: 'elasticsearch',
                    results: [
                        {
                            id: 'es-bageshwar-stand',
                            name: 'Bageshwar Bus Stand',
                            display_name: 'Bageshwar Bus Stand, Bageshwar, Uttarakhand',
                            subtitle: 'Bageshwar, Uttarakhand',
                            type: 'stop',
                            lat: 29.839,
                            lon: 79.77,
                            lng: 79.77,
                            distanceKm: 14.3,
                            highlights: ['<em>Bageshwar</em> Bus Stand'],
                        },
                    ],
                });
            }
            return jsonResponse({ results: [] });
        });

        const onSelect = jest.fn();

        function Harness() {
            const [val, setVal] = React.useState('');
            return (
                <LocationInput
                    label="Dropoff"
                    value={val}
                    onChangeText={setVal}
                    onSelect={onSelect}
                    field="dropoff"
                    role="driver"
                    userId="driver-1"
                    biasCoords={{ lat: 30.3165, lng: 78.0322 }}
                />
            );
        }

        await act(async () => {
            activeRenderer = ReactTestRenderer.create(<Harness />);
            await flushMicrotasks();
        });

        const input = activeRenderer!.root.findByType(TextInput);

        // Typo "bageswar" immediately surfaces fuzzy local match "Bageshwar" before debounce
        await act(async () => {
            input.props.onFocus();
            input.props.onChangeText('bageswar');
            await flushMicrotasks();
        });
        expect(mockApiRequest).not.toHaveBeenCalled();
        expect(collectNodeText(activeRenderer!.root)).toContain('Bageshwar');

        // After 300ms debounce, backend ES search is invoked with field, role, and biasCoords
        await act(async () => {
            jest.advanceTimersByTime(300);
            await flushMicrotasks(8);
        });
        expect(mockApiRequest).toHaveBeenCalledTimes(1);
        const calledUrl = mockApiRequest.mock.calls[0][0] as string;
        expect(calledUrl).toContain('/api/location/search?q=bageswar');
        expect(calledUrl).toContain('field=dropoff');
        expect(calledUrl).toContain('role=driver');
        expect(calledUrl).toContain('lat=30.3165');
        expect(calledUrl).toContain('lng=78.0322');
        expect(calledUrl).not.toContain('Uttarakhand');

        const dropdownText = collectNodeText(activeRenderer!.root);
        expect(dropdownText).toContain('Bageshwar Bus Stand');
        expect(dropdownText).toContain('14.3 km');

        // Select ES hit -> triggers onSelect and saves to recent history
        const esBtn = activeRenderer!.root.findAllByType(TouchableOpacity).find(btn =>
            collectNodeText(btn).includes('Bageshwar Bus Stand')
        );
        expect(esBtn).toBeDefined();
        await act(async () => {
            esBtn!.props.onPress();
            await flushMicrotasks();
        });
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ name: 'Bageshwar Bus Stand' }));

        // Clearing & re-focusing shows RECENT & POPULAR with Bageshwar Bus Stand
        await act(async () => {
            input.props.onChangeText('');
            input.props.onFocus();
            await flushMicrotasks();
        });
        const idleText = collectNodeText(activeRenderer!.root);
        expect(idleText).toContain('RECENT & POPULAR');
        expect(idleText).toContain('Bageshwar Bus Stand');
    });

    test('LocationSearch (modern_map) supports fuzzy typing, keyboard selection, ES highlights, and ModernMapApp uses searchPlaces', async () => {
        jest.useFakeTimers();
        const globalFetchMock = jest.fn(async () => jsonResponse({ routes: [] }));
        (global as any).fetch = globalFetchMock;

        mockApiRequest.mockImplementation(async (endpoint: string) => {
            if (endpoint.startsWith('/api/location/search')) {
                return jsonResponse({
                    query: 'almroa',
                    source: 'elasticsearch',
                    results: [
                        {
                            id: 'es-almora-mall',
                            name: 'Almora Mall Road',
                            display_name: 'Almora Mall Road, Almora, Uttarakhand',
                            lat: 29.591,
                            lon: 79.648,
                            highlights: ['<em>Almora</em> Mall Road'],
                        },
                    ],
                });
            }
            return jsonResponse({ results: [] });
        });

        const onSelect = jest.fn();
        await act(async () => {
            activeRenderer = ReactTestRenderer.create(
                <LocationSearch
                    placeholder="From: Pickup"
                    icon="pickup"
                    value=""
                    role="passenger"
                    userId="web-u1"
                    onSelect={onSelect}
                />
            );
            await flushMicrotasks();
        });

        const htmlInput = activeRenderer!.root.findByType('input' as any);
        await act(async () => {
            htmlInput.props.onFocus();
            htmlInput.props.onChange({ target: { value: 'almroa' } });
            await flushMicrotasks();
        });

        // Instant fuzzy match appears before debounce
        const itemsBefore = activeRenderer!.root.findAllByType('li' as any);
        expect(itemsBefore.some(li => collectElementText(li).includes('Almora'))).toBe(true);

        // Debounce triggers ES query
        await act(async () => {
            jest.advanceTimersByTime(300);
            await flushMicrotasks(8);
        });
        expect(mockApiRequest).toHaveBeenCalledTimes(1);
        expect(mockApiRequest.mock.calls[0][0]).toContain('field=pickup');
        expect(mockApiRequest.mock.calls[0][0]).toContain('role=passenger');

        // Highlighted <strong> node exists
        const strongNodes = activeRenderer!.root.findAllByType('strong' as any);
        expect(strongNodes.some(s => s.props.children === 'Almora')).toBe(true);

        // Typing a second query before debounce must NOT show stale 'Almora Mall Road' ES results
        await act(async () => {
            htmlInput.props.onChange({ target: { value: 'pauri' } });
            await flushMicrotasks();
        });
        const secondQueryItems = activeRenderer!.root.findAllByType('li' as any).map(collectElementText);
        expect(secondQueryItems.some(txt => txt.includes('Pauri'))).toBe(true);
        expect(secondQueryItems.some(txt => txt.includes('Almora Mall Road'))).toBe(false);

        // Switch back to 'almroa' (hits cache cleanly) and select via keyboard ArrowDown + Enter
        await act(async () => {
            htmlInput.props.onChange({ target: { value: 'almroa' } });
            await flushMicrotasks();
        });
        await act(async () => {
            jest.advanceTimersByTime(300);
            await flushMicrotasks(4);
        });
        await act(async () => {
            htmlInput.props.onKeyDown({ key: 'ArrowDown', preventDefault: jest.fn() });
        });
        await act(async () => {
            htmlInput.props.onKeyDown({ key: 'Enter', preventDefault: jest.fn() });
            await flushMicrotasks();
        });
        expect(onSelect).toHaveBeenCalledTimes(1);
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ name: 'Almora Mall Road' }));

        // Verify searchPlaces helper directly
        const places = await searchPlaces('almroa', { field: 'pickup', role: 'passenger' });
        expect(places[0]?.name).toBe('Almora Mall Road');

        // Verify ModernMapApp initFromParams uses /api/location/search instead of direct nominatim search
        await act(async () => {
            activeRenderer!.update(
                <ModernMapApp initialParams={{ pickupLabel: 'almroa', dropLabel: 'pauri' }} />
            );
            await flushMicrotasks(8);
        });
        expect(globalFetchMock).not.toHaveBeenCalledWith(
            expect.stringContaining('nominatim.openstreetmap.org/search'),
            expect.anything()
        );
    });

    test('HomeScreen wires passenger & driver role/field/biasCoords and supports tapping RECENT ROUTES', async () => {
        mockApiRequest.mockImplementation(async (endpoint: string) => {
            if (endpoint.startsWith('/api/rides/recent')) {
                return jsonResponse([
                    {
                        id: 'r1',
                        pickup: 'Kotdwar',
                        dropoff: 'Pauri',
                        date: '15/11/2026',
                        departureTime: '08:00 AM',
                        seatsTotal: 4,
                        takenSeats: [0],
                    },
                ]);
            }
            if (endpoint.startsWith('/api/location/landmarks')) {
                return jsonResponse([{ name: 'Kotdwar Bus Stand', type: 'bus_station', distanceM: 120 }]);
            }
            return jsonResponse({ results: [] });
        });

        // 1. Passenger flow
        await act(async () => {
            activeRenderer = ReactTestRenderer.create(<HomeScreen />);
            await flushMicrotasks(8);
        });

        let locInputs = activeRenderer!.root.findAllByType(LocationInput);
        expect(locInputs).toHaveLength(2);
        expect(locInputs[0].props.field).toBe('pickup');
        expect(locInputs[0].props.role).toBe('passenger');
        expect(locInputs[1].props.field).toBe('dropoff');
        expect(locInputs[1].props.role).toBe('passenger');

        // Selecting pickup biases dropoff coords and loads nearby landmarks
        await act(async () => {
            await locInputs[0].props.onSelect({
                place_id: 't13',
                name: 'Kotdwar',
                display_name: 'Kotdwar, Uttarakhand',
                lat: '29.7491',
                lon: '78.5255',
                type: 'town',
            });
            await flushMicrotasks(6);
        });
        locInputs = activeRenderer!.root.findAllByType(LocationInput);
        expect(locInputs[1].props.biasCoords).toEqual({ lat: 29.7491, lng: 78.5255 });
        expect(collectNodeText(activeRenderer!.root)).toContain('Kotdwar Bus Stand');

        // Clear and tap recent route card -> populates pickup and dropoff
        await act(async () => {
            locInputs[0].props.onChangeText('');
            locInputs[1].props.onChangeText('');
        });
        const recentCard = activeRenderer!.root.findByProps({ testID: 'recent-route-card-0' });
        await act(async () => {
            recentCard.props.onPress();
            await flushMicrotasks();
        });
        locInputs = activeRenderer!.root.findAllByType(LocationInput);
        expect(locInputs[0].props.value).toBe('Kotdwar');
        expect(locInputs[1].props.value).toBe('Pauri');

        // 2. Driver flow
        mockCurrentUser = {
            id: 'user-driver-1',
            name: 'Driver Rawat',
            phone_number: '9888888888',
            role: 'driver',
            verification_status: 'verified',
        };
        await act(async () => {
            activeRenderer!.unmount();
            activeRenderer = ReactTestRenderer.create(<HomeScreen />);
            await flushMicrotasks(8);
        });

        locInputs = activeRenderer!.root.findAllByType(LocationInput);
        expect(locInputs[0].props.field).toBe('pickup');
        expect(locInputs[0].props.role).toBe('driver');
        expect(locInputs[1].props.field).toBe('dropoff');
        expect(locInputs[1].props.role).toBe('driver');
    });

    test('ParcelBookingView passes role=parceller, parses ES envelope in Step 1 fallback, and guards custom coords', async () => {
        (global as any).fetch = jest.fn(async (url: string) => {
            if (url.includes('router.project-osrm.org')) {
                return jsonResponse({
                    routes: [{ distance: 45000, duration: 5400 }],
                });
            }
            return jsonResponse({});
        });

        mockApiRequest.mockImplementation(async (endpoint: string) => {
            if (endpoint.includes('q=Kotdwar')) {
                return jsonResponse({
                    query: 'Kotdwar',
                    source: 'elasticsearch',
                    results: [{ id: 'p1', name: 'Kotdwar', display_name: 'Kotdwar, Uttarakhand', lat: 29.7491, lon: 78.5255 }],
                });
            }
            if (endpoint.includes('q=Pauri')) {
                return jsonResponse({
                    query: 'Pauri',
                    source: 'elasticsearch',
                    results: [{ id: 'p2', name: 'Pauri', display_name: 'Pauri, Uttarakhand', lat: 30.1458, lon: 78.7758 }],
                });
            }
            return jsonResponse({ results: [] });
        });

        await act(async () => {
            activeRenderer = ReactTestRenderer.create(<ParcelBookingView onBack={jest.fn()} />);
            await flushMicrotasks();
        });

        const step1Inputs = activeRenderer!.root.findAllByType(LocationInput);
        expect(step1Inputs).toHaveLength(2);
        expect(step1Inputs[0].props.field).toBe('pickup');
        expect(step1Inputs[0].props.role).toBe('parceller');
        expect(step1Inputs[1].props.field).toBe('dropoff');
        expect(step1Inputs[1].props.role).toBe('parceller');

        // Selecting a custom fallback item must not assign fake coordinates; typing resolves via ES envelope on submit
        await act(async () => {
            step1Inputs[0].props.onSelect({
                place_id: 'custom-kotdwar',
                name: 'Kotdwar',
                display_name: 'Kotdwar, Uttarakhand (Custom)',
                lat: '',
                lon: '',
                type: 'custom',
            });
            step1Inputs[0].props.onChangeText('Kotdwar');
            step1Inputs[1].props.onChangeText('Pauri');
            await flushMicrotasks();
        });

        const submitBtn = activeRenderer!.root
            .findAllByType(TouchableOpacity)
            .find(btn => collectNodeText(btn).includes('PARCEL.SCHEDULEPICKUP'));
        expect(submitBtn).toBeDefined();

        await act(async () => {
            await submitBtn!.props.onPress();
            await flushMicrotasks(8);
        });

        // Advanced cleanly to Step 2 (Recipient Details) where dropLocation LocationInput uses field="landmark"
        expect(collectNodeText(activeRenderer!.root)).toContain('parcel.recipientDetails');
        const step2Inputs = activeRenderer!.root.findAllByType(LocationInput);
        expect(step2Inputs[0].props.field).toBe('landmark');
        expect(step2Inputs[0].props.role).toBe('parceller');
    });

    test('ParcelBookingView rejects (0, 0) coordinates from ES fallback without calling OSRM', async () => {
        const osrmFetchMock = jest.fn();
        (global as any).fetch = osrmFetchMock;

        mockApiRequest.mockResolvedValue(
            jsonResponse({
                query: 'Ungeocoded',
                source: 'fallback',
                results: [
                    {
                        id: 'u-1',
                        name: 'Ungeocoded Stop',
                        display_name: 'Ungeocoded Stop, Uttarakhand',
                        lat: 0,
                        lon: 0,
                        lng: 0,
                        type: 'recent',
                    },
                ],
            })
        );

        await act(async () => {
            activeRenderer = ReactTestRenderer.create(<ParcelBookingView onBack={jest.fn()} />);
            await flushMicrotasks();
        });

        const step1Inputs = activeRenderer!.root.findAllByType(LocationInput);
        await act(async () => {
            step1Inputs[0].props.onSelect({
                place_id: 'u-1',
                name: 'Ungeocoded Stop',
                display_name: 'Ungeocoded Stop, Uttarakhand',
                lat: '0',
                lon: '0',
                type: 'recent',
            });
            step1Inputs[0].props.onChangeText('Ungeocoded Stop');
            step1Inputs[1].props.onChangeText('Pauri');
            await flushMicrotasks();
        });

        const submitBtn = activeRenderer!.root
            .findAllByType(TouchableOpacity)
            .find(btn => collectNodeText(btn).includes('PARCEL.SCHEDULEPICKUP'));
        expect(submitBtn).toBeDefined();

        await act(async () => {
            await submitBtn!.props.onPress();
            await flushMicrotasks(8);
        });

        expect(osrmFetchMock).not.toHaveBeenCalled();
        expect(mockNotify).toHaveBeenCalledWith(
            'common.error',
            expect.stringContaining('Could not determine route distance')
        );
        expect(collectNodeText(activeRenderer!.root)).not.toContain('parcel.recipientDetails');
    });
});
