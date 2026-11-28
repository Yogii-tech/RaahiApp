import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';

import {
  matchesAdminFuzzySearch,
  scoreAdminFuzzyMatch,
} from '../src/utils/adminFuzzySearch';
import { AdminCacheProvider } from '../src/utils/adminCache';

// ─── Shared Mocks for Admin Component Rendering ──────────────────────────────

const mockFetchWithAuth = jest.fn<Promise<any>, [string, RequestInit?]>();

jest.mock('../src/apiConfig', () => ({
  API_BASE: 'http://test.local',
}));

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    token: 'admin-test-token',
    user: { id: 'admin-1', name: 'Test Admin', role: 'admin' },
    fetchWithAuth: (...args: [string, RequestInit?]) => mockFetchWithAuth(...args),
  }),
}));

jest.mock('../src/components/AdminChart', () => () => null);
jest.mock('../src/utils/exportUtils', () => ({
  downloadCSV: jest.fn(),
}));
jest.mock('../src/utils/notify', () => ({
  notify: jest.fn(),
  confirmAction: jest.fn(),
}));

import AdminRidesDetailView from '../src/screens/admin/AdminRidesDetailView';
import AdminRoutesDetailView from '../src/screens/admin/AdminRoutesDetailView';
import AdminBookingsView from '../src/screens/admin/AdminBookingsView';
import AdminParcelsDetailView from '../src/screens/admin/AdminParcelsDetailView';
import AdminDriversView from '../src/screens/admin/AdminDriversView';
import AdminVehiclesView from '../src/screens/admin/AdminVehiclesView';
import AdminFinanceView from '../src/screens/admin/AdminFinanceView';
import AdminReportsView from '../src/screens/admin/AdminReportsView';
import AdminAuditLogsView from '../src/screens/admin/AdminAuditLogsView';
import AdminVisitorsDetailView from '../src/screens/admin/AdminVisitorsDetailView';
import { AdminNotificationsView } from '../src/screens/admin/AdminNotificationsPanel';
import { AdminNotification } from '../src/utils/adminNotifications';

function makeJsonResponse(body: unknown, status = 200) {
  const jsonText = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => jsonText,
    json: async () => body,
  };
}

function collectText(renderer: ReactTestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map(node => {
      const children = node.props.children;
      if (Array.isArray(children)) return children.join('');
      if (children === null || children === undefined) return '';
      return String(children);
    })
    .join('\n');
}

async function renderWithCache(element: React.ReactElement) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <AdminCacheProvider scopeKey="admin-fuzzy-test">{element}</AdminCacheProvider>,
    );
  });
  await act(async () => {
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve();
    }
  });
  return renderer;
}

async function unmountView(renderer: ReactTestRenderer.ReactTestRenderer) {
  await act(async () => {
    renderer.unmount();
  });
}

// ─── Unit Tests: adminFuzzySearch ────────────────────────────────────────────

describe('adminFuzzySearch utility', () => {
  it('passes through empty/whitespace queries and matches exact substrings', () => {
    expect(matchesAdminFuzzySearch('', ['Haldwani → Bageshwar'])).toBe(true);
    expect(matchesAdminFuzzySearch('   ', ['Go-0047'])).toBe(true);
    expect(scoreAdminFuzzyMatch('', ['anything'])).toBe(1);

    expect(
      matchesAdminFuzzySearch('Haldwani', ['Haldwani → Bageshwar']),
    ).toBe(true);
    expect(
      matchesAdminFuzzySearch('Go-0047', ['Go-0047', 'Aarav Mehta']),
    ).toBe(true);
    expect(
      matchesAdminFuzzySearch('ops@goraahi.in', ['ops@goraahi.in']),
    ).toBe(true);
  });

  it('matches Uttarakhand towns, routes, names, and reports with realistic typos', () => {
    expect(
      matchesAdminFuzzySearch('bageswar', ['Haldwani → Bageshwar']),
    ).toBe(true);
    expect(
      matchesAdminFuzzySearch('almroa', ['Bageshwar → Almora']),
    ).toBe(true);
    expect(
      matchesAdminFuzzySearch('naintal', ['Kathgodam → Nainital']),
    ).toBe(true);
    expect(
      matchesAdminFuzzySearch('hladwani bageswar', ['Haldwani → Bageshwar']),
    ).toBe(true);
    // Mid-word prefix typos while typing
    expect(
      matchesAdminFuzzySearch('hladw', ['Haldwani → Almora']),
    ).toBe(true);
    expect(
      matchesAdminFuzzySearch('bagesw', ['Haldwani → Bageshwar']),
    ).toBe(true);
    // Multi-token across fields
    expect(
      matchesAdminFuzzySearch('suresh bolro', [
        'Suresh Bisht',
        'Mahindra Bolero',
      ]),
    ).toBe(true);
    expect(
      matchesAdminFuzzySearch('revnue', ['Revenue Summary', 'revenue']),
    ).toBe(true);
  });

  it('supports bidirectional Uttarakhand & regional location aliases', () => {
    expect(matchesAdminFuzzySearch('rima', ['Reema → Haldwani'])).toBe(true);
    expect(matchesAdminFuzzySearch('reema', ['Rima Village'])).toBe(true);
    expect(matchesAdminFuzzySearch('kathgodam', ['Haldwani → Almora'])).toBe(
      true,
    );
    expect(matchesAdminFuzzySearch('kotdwara', ['Kotdwar → Dehradun'])).toBe(
      true,
    );
    expect(matchesAdminFuzzySearch('gopeshwar', ['Chamoli → Rishikesh'])).toBe(
      true,
    );
    expect(matchesAdminFuzzySearch('new tehri', ['Tehri'])).toBe(true);
    expect(matchesAdminFuzzySearch('jyotirmath', ['Joshimath'])).toBe(true);
    expect(matchesAdminFuzzySearch('chakori', ['Chaukori'])).toBe(true);
  });

  it('avoids false positives on multi-word names and unrelated words', () => {
    expect(
      matchesAdminFuzzySearch('ram prasad', ['Vikram Prasad']),
    ).toBe(false);
    expect(
      matchesAdminFuzzySearch('ramprasad', ['Vikram Prasad']),
    ).toBe(false);
    expect(matchesAdminFuzzySearch('ram', ['Vikram'])).toBe(false);
    expect(matchesAdminFuzzySearch('ram', ['Raj'])).toBe(false);
    expect(matchesAdminFuzzySearch('haldwani', ['Dehradun → Rishikesh'])).toBe(
      false,
    );
  });

  it('strictly guards numeric, ID, phone, vehicle plate, and IP tokens against edit-distance noise', () => {
    // Booking IDs
    expect(matchesAdminFuzzySearch('0047', ['Go-0047'])).toBe(true);
    expect(matchesAdminFuzzySearch('go0047', ['Go-0047'])).toBe(true);
    expect(matchesAdminFuzzySearch('go 47', ['Go-0047'])).toBe(true);
    expect(matchesAdminFuzzySearch('0047', ['Go-0048'])).toBe(false);
    expect(matchesAdminFuzzySearch('go-0048', ['Go-0047'])).toBe(false);

    // Phone numbers
    expect(matchesAdminFuzzySearch('9811112222', ['9811112222'])).toBe(true);
    expect(matchesAdminFuzzySearch('9811112222', ['9811112223'])).toBe(false);

    // Vehicle plates (separator-compact allowed, digit mismatch rejected)
    expect(matchesAdminFuzzySearch('uk07aa1234', ['UK-07-AA-1234'])).toBe(true);
    expect(matchesAdminFuzzySearch('uk07aa1235', ['UK-07-AA-1234'])).toBe(
      false,
    );

    // IP addresses (dots preserved, digits exact)
    expect(matchesAdminFuzzySearch('103.21.56.12', ['103.21.56.12'])).toBe(
      true,
    );
    expect(matchesAdminFuzzySearch('103.21.56.13', ['103.21.56.12'])).toBe(
      false,
    );
    expect(matchesAdminFuzzySearch('2156', ['103.21.56.12'])).toBe(false);
    expect(
      matchesAdminFuzzySearch('yogesh 103.21.56.13', [
        'Yogesh A.',
        '103.21.56.12',
      ]),
    ).toBe(false);
  });

  it('ranks exact matches higher than fuzzy typo matches', () => {
    const exactScore = scoreAdminFuzzyMatch('Bageshwar', ['Bageshwar']);
    const typoScore = scoreAdminFuzzyMatch('bageswar', ['Bageshwar']);
    expect(exactScore).toBeGreaterThan(typoScore);
    expect(typoScore).toBeGreaterThan(0);
  });
});

// ─── Component Integration Tests Across All 11 Searchable Admin Views ─────────

describe('Admin Panel components fuzzy search integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetchWithAuth.mockImplementation(async (url: string) => {
      if (url.includes('/api/admin/stats')) {
        return makeJsonResponse({
          rides: { total: 2, available: 1, ongoing: 0, completed: 1, cancelled: 0 },
          monthlyTrend: [],
          parcels: { total: 2, pending: 1, shipped: 0, delivered: 1, revenue: 900 },
          users: { total: 2, drivers: 1, passengers: 1, admins: 0 },
        });
      }
      if (url.includes('/api/admin/rides')) {
        return makeJsonResponse([
          {
            id: 'RD-5512',
            driver: 'Suresh Bisht',
            route: 'Haldwani → Bageshwar',
            date: '2026-11-28',
            departureTime: '07:30',
            seatsTotal: 4,
            seatsBooked: 2,
            pricePerSeat: 600,
            status: 'available',
            distanceKm: 150,
          },
          {
            id: 'RD-9901',
            driver: 'Deepak Joshi',
            route: 'Dehradun → Rishikesh',
            date: '2026-11-28',
            departureTime: '09:00',
            seatsTotal: 4,
            seatsBooked: 1,
            pricePerSeat: 300,
            status: 'completed',
            distanceKm: 45,
          },
        ]);
      }
      if (url.includes('/api/admin/routes')) {
        return makeJsonResponse([
          {
            id: 'RT-1',
            route: 'Haldwani → Almora',
            bookings: 24,
            cancellations: 1,
            topDriver: 'Mahesh Negi',
            avgPrice: 500,
            status: 'active',
          },
          {
            id: 'RT-2',
            route: 'Dehradun → Mussoorie',
            bookings: 12,
            cancellations: 0,
            topDriver: 'Rohan Chauhan',
            avgPrice: 350,
            status: 'active',
          },
        ]);
      }
      if (url.includes('/api/admin/bookings')) {
        return makeJsonResponse([
          {
            id: 'bk-1',
            bookingId: 'Go-0047',
            passengerName: 'Aarav Mehta',
            passengerPhone: '9811112222',
            status: 'accepted',
            driverName: 'Suresh Bisht',
            ride: 'Haldwani → Nainital',
            seats: 2,
          },
          {
            id: 'bk-2',
            bookingId: 'Go-0048',
            passengerName: 'Priya Kandpal',
            passengerPhone: '9811112223',
            status: 'pending',
            driverName: 'Deepak Joshi',
            ride: 'Dehradun → Haridwar',
            seats: 1,
          },
        ]);
      }
      if (url.includes('/api/admin/parcels')) {
        return makeJsonResponse([
          {
            id: 'RA-P-1001',
            type: 'package',
            sender: 'Kiran Negi',
            recipient: 'Neha Bhatt',
            pickup: 'Reema',
            dropoff: 'Bageshwar',
            status: 'pending',
            price: '350',
            date: '2026-11-28',
          },
          {
            id: 'RA-P-1002',
            type: 'document',
            sender: 'Mohit Rawat',
            recipient: 'Ankit Pant',
            pickup: 'Roorkee',
            dropoff: 'Haridwar',
            status: 'completed',
            price: '200',
            date: '2026-11-28',
          },
        ]);
      }
      if (url.includes('/api/admin/drivers')) {
        return makeJsonResponse([
          {
            id: 'DRV-101',
            name: 'Suresh Bisht',
            phone: '9876500001',
            location: 'Kotdwar',
            verificationStatus: 'verified',
            vehicleName: 'Mahindra Bolero',
            vehicleNumber: 'UK-07-AA-1234',
            vehicleType: 'SUV',
          },
          {
            id: 'DRV-102',
            name: 'Vikram Singh',
            phone: '9876500002',
            location: 'Dehradun',
            verificationStatus: 'pending',
            vehicleName: 'Maruti Ertiga',
            vehicleNumber: 'UK-07-BB-9999',
            vehicleType: 'MPV',
          },
        ]);
      }
      if (url.includes('/api/admin/users')) {
        return makeJsonResponse([
          {
            id: 'USR-11',
            name: 'Anjali Verma',
            phone: '9711122233',
            role: 'passenger',
            joinedAt: '2026-10-01',
            totalRides: 5,
          },
          {
            id: 'USR-12',
            name: 'Tarun Negi',
            phone: '9711122244',
            role: 'driver',
            joinedAt: '2026-10-02',
            totalRides: 14,
          },
        ]);
      }
      return makeJsonResponse([]);
    });
  });

  it('filters AdminRidesDetailView with route/driver typos while guarding ride IDs', async () => {
    const fuzzyView = await renderWithCache(
      <AdminRidesDetailView isDark={true} searchQuery="hladwani bageswar" />,
    );
    const fuzzyText = collectText(fuzzyView);
    expect(fuzzyText).toContain('Haldwani → Bageshwar');
    expect(fuzzyText).not.toContain('Dehradun → Rishikesh');
    await unmountView(fuzzyView);

    const guardedIdView = await renderWithCache(
      <AdminRidesDetailView isDark={true} searchQuery="RD-5513" />,
    );
    expect(collectText(guardedIdView)).not.toContain('Haldwani → Bageshwar');
    await unmountView(guardedIdView);
  });

  it('filters AdminRoutesDetailView with location aliases and route typos', async () => {
    const view = await renderWithCache(
      <AdminRoutesDetailView isDark={true} searchQuery="kathgodam almroa" />,
    );
    const text = collectText(view);
    expect(text).toContain('Haldwani → Almora');
    expect(text).not.toContain('Dehradun → Mussoorie');
    await unmountView(view);
  });

  it('filters AdminBookingsView with passenger typos while preserving exact BID/phone guards', async () => {
    const fuzzyView = await renderWithCache(
      <AdminBookingsView token="tok" searchQuery="arav naintal" />,
    );
    const fuzzyText = collectText(fuzzyView);
    expect(fuzzyText).toContain('Aarav Mehta');
    expect(fuzzyText).not.toContain('Priya Kandpal');
    await unmountView(fuzzyView);

    const exactBidView = await renderWithCache(
      <AdminBookingsView token="tok" searchQuery="Go-0047" />,
    );
    const exactBidText = collectText(exactBidView);
    expect(exactBidText).toContain('Aarav Mehta');
    expect(exactBidText).not.toContain('Priya Kandpal');
    await unmountView(exactBidView);
  });

  it('filters AdminParcelsDetailView with Reema/Rima alias and pickup/dropoff typos', async () => {
    const view = await renderWithCache(
      <AdminParcelsDetailView isDark={true} searchQuery="rima bageswar" />,
    );
    const text = collectText(view);
    expect(text).toContain('Kiran Negi');
    expect(text).not.toContain('Mohit Rawat');
    await unmountView(view);
  });

  it('filters AdminDriversView and AdminVehiclesView with aliases, vehicle typos, and compact plates', async () => {
    const driversView = await renderWithCache(
      <AdminDriversView token="tok" searchQuery="kotdwara sures" />,
    );
    const driversText = collectText(driversView);
    expect(driversText).toContain('Suresh Bisht');
    expect(driversText).not.toContain('Vikram Singh');
    await unmountView(driversView);

    const vehiclesView = await renderWithCache(
      <AdminVehiclesView token="tok" isDark={true} searchQuery="bolro" />,
    );
    const vehiclesText = collectText(vehiclesView);
    expect(vehiclesText).toContain('Mahindra Bolero');
    expect(vehiclesText).not.toContain('Maruti Ertiga');
    await unmountView(vehiclesView);

    const plateView = await renderWithCache(
      <AdminVehiclesView token="tok" isDark={true} searchQuery="uk07aa1234" />,
    );
    const plateText = collectText(plateView);
    expect(plateText).toContain('UK-07-AA-1234');
    expect(plateText).not.toContain('UK-07-BB-9999');
    await unmountView(plateView);
  });

  it('filters AdminFinanceView with driver name typos', async () => {
    const view = await renderWithCache(
      <AdminFinanceView token="tok" isDark={true} searchQuery="sures bish" />,
    );
    const text = collectText(view);
    expect(text).toContain('Suresh Bisht');
    expect(text).not.toContain('Deepak Joshi');
    await unmountView(view);
  });

  it('filters AdminReportsView with report title typos and renders empty state when unmatched', async () => {
    const view = await renderWithCache(
      <AdminReportsView token="tok" searchQuery="revnue" />,
    );
    const text = collectText(view);
    expect(text).toContain('Revenue Summary');
    expect(text).not.toContain('Daily Bookings');
    expect(text).not.toContain('Driver Payouts');
    await unmountView(view);

    const emptyView = await renderWithCache(
      <AdminReportsView token="tok" searchQuery="zzzzunknown" />,
    );
    expect(collectText(emptyView)).toContain('No reports match your search.');
    await unmountView(emptyView);
  });

  it('filters AdminAuditLogsView with actor/target typos while guarding IP addresses strictly', async () => {
    const fuzzyView = await renderWithCache(
      <AdminAuditLogsView isDark={true} searchQuery="bageswar almroa" />,
    );
    const fuzzyText = collectText(fuzzyView);
    expect(fuzzyText).toContain('Bageshwar');
    await unmountView(fuzzyView);

    const badIpView = await renderWithCache(
      <AdminAuditLogsView isDark={true} searchQuery="103.21.56.13" />,
    );
    expect(collectText(badIpView)).not.toContain('103.21.56.12');
    await unmountView(badIpView);
  });

  it('filters AdminVisitorsDetailView with user name typos', async () => {
    const view = await renderWithCache(
      <AdminVisitorsDetailView isDark={true} searchQuery="anjli verma" />,
    );
    const text = collectText(view);
    expect(text).toContain('Anjali Verma');
    expect(text).not.toContain('Tarun Negi');
    await unmountView(view);
  });

  it('filters AdminNotificationsView across title, message, type, and metadata with fuzzy typos', async () => {
    const notifications: AdminNotification[] = [
      {
        id: 'n-1',
        title: 'New Booking Request',
        message: 'Aarav Mehta requested Haldwani to Bageshwar',
        type: 'booking_created',
        category: 'bookings',
        read: false,
        createdAt: '2026-11-28T07:00:00Z',
        metadata: { bid: 'Go-0047', route: 'Haldwani → Bageshwar' },
      },
      {
        id: 'n-2',
        title: 'Parcel Delivered',
        message: 'Roorkee shipment completed safely',
        type: 'parcel_delivered',
        category: 'parcels',
        read: false,
        createdAt: '2026-11-28T07:05:00Z',
        metadata: { parcelId: 'RA-P-1002' },
      },
    ];

    const view = await renderWithCache(
      <AdminNotificationsView
        notifications={notifications}
        unreadCount={2}
        loading={false}
        refreshing={false}
        error={null}
        markingAllRead={false}
        clearing={false}
        testingPush={false}
        searchQuery="arav bageswar"
        isDark={true}
        pushPermission="granted"
        onRefresh={jest.fn()}
        onMarkRead={jest.fn()}
        onMarkAllRead={jest.fn()}
        onClearAll={jest.fn()}
        onNavigateNotification={jest.fn()}
        onRequestPushPermission={jest.fn()}
        onSendTestPush={jest.fn()}
      />,
    );
    const text = collectText(view);
    expect(text).toContain('New Booking Request');
    expect(text).not.toContain('Parcel Delivered');
    await unmountView(view);
  });
});
