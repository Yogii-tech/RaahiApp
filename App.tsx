import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as Sentry from "@sentry/react-native";
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { registerFCM, unregisterFCM } from './src/services/fcmService';

import {
  StatusBar,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import { NavigationContainer, useNavigation } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
  initialWindowMetrics,
} from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { LanguageProvider, useLanguage } from './src/context/LanguageContext';
// API_BASE is imported per-screen from './src/config/api' — not needed here
import { apiRequest } from './src/utils/api';
import { createRequestAbort, parseJsonSafe } from './src/utils/json';
import { useVisibilityPolling } from './src/utils/polling';
import LoginScreen from './src/screens/LoginScreen';
import AdminDashboardScreen from './src/screens/admin/AdminDashboardScreen';
import HomeScreen from './src/screens/HomeScreen';
import TripsScreen from './src/screens/TripsScreen';
import RequestsOverlay from './src/screens/RequestsOverlay';
import AccountScreen from './src/screens/AccountScreen';
import BrandLogo from './src/components/BrandLogo';
import ChatScreen from './src/screens/ChatScreen';
import ResubmitDocsView from './src/screens/ResubmitDocsView';
import Icon from 'react-native-vector-icons/Ionicons';
import WelcomeScreen from './src/screens/WelcomeScreen';
import {
  pushSubViewHistory,
  replaceSubViewHistory,
  popSubViewHistory,
  useBrowserBack,
} from './src/utils/browserHistory';

// DSN is injected via __DEV__ webpack DefinePlugin / Metro env — never hardcoded
const sentryDsn = (typeof process !== 'undefined' && process.env?.SENTRY_DSN) || '';
if (Platform.OS !== 'web') {
  Sentry.init({
    dsn: sentryDsn,
    enabled: sentryDsn !== '',
    tracesSampleRate: typeof __DEV__ !== 'undefined' && __DEV__ ? 1.0 : 0.1,
    _experiments: {
      profilesSampleRate: typeof __DEV__ !== 'undefined' && __DEV__ ? 1.0 : 0.1,
    },
  });
}

const linking = {
  prefixes: ['http://localhost:3000', 'raahi://'],
  config: {
    screens: {
      Home: 'Home',
      Trips: 'Trips',
      Map: 'Map',
      Account: 'Account',
    },
  },
};

const Tab = createBottomTabNavigator();

// ─── Custom Header ───────────────────────────────────────────────────
export function AppHeader({ onToggleNotifications, notificationCount = 0, onPressLogo }: { onToggleNotifications?: () => void, notificationCount?: number, onPressLogo?: () => void }) {
  const { isDark, toggleTheme, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const navigation = useNavigation();

  const handlePressLogo = () => {
    if (onPressLogo) {
      onPressLogo();
    } else {
      navigation.navigate('Home' as never);
    }
  };

  return (
    <View
      style={[
        headerStyles.container,
        {
          paddingTop: insets.top + 12,
          backgroundColor: colors.background,
        },
      ]}>
      {/* Clickable Logo and Title */}
      <BrandLogo
        size="md"
        wordmarkColor={colors.primary}
        onPress={handlePressLogo}
        accessibilityLabel="Go to Home page"
        testID="app-header-brand-logo"
      />

      <View style={headerStyles.spacer} />

      {/* Theme Toggle */}
      <TouchableOpacity
        onPress={toggleTheme}
        style={[
          headerStyles.themeButton,
          {
            backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(91, 79, 255, 0.05)',
            borderColor: 'transparent',
          },
        ]}
        activeOpacity={0.7}>
        <Icon name={isDark ? 'sunny-outline' : 'moon-outline'} size={22} color={isDark ? '#FBC02D' : '#5B4FFF'} />
      </TouchableOpacity>

      {/* Notification Bell */}
      <View style={{ width: 10 }} />
      <TouchableOpacity
        onPress={onToggleNotifications}
        style={[
          headerStyles.themeButton,
          {
            backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(91, 79, 255, 0.05)',
            borderColor: 'transparent',
          },
        ]}
        activeOpacity={0.7}>
        <View>
          <Icon name="notifications-outline" size={22} color={isDark ? '#FBC02D' : '#5B4FFF'} />
          {notificationCount > 0 && (
            <View style={headerStyles.badge}>
              <Text style={headerStyles.badgeText}>{notificationCount}</Text>
            </View>
          )}
        </View>
      </TouchableOpacity>
    </View>
  );
}

const headerStyles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  spacer: {
    flex: 1,
  },
  themeButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  themeIcon: {
    fontSize: 18,
  },
  gap: {
    width: 12,
  },
  onlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#00695C',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  onlineIcon: {
    fontSize: 12,
    marginRight: 4,
  },
  onlineText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '500',
  },
  badge: {
    position: 'absolute',
    right: -4,
    top: -4,
    backgroundColor: '#FF4081',
    borderRadius: 9,
    width: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: 'bold',
  },
});

// ─── Tab Icons ───────────────────────────────────────────────────────
const tabIcons: Record<string, { default: string; focused: string }> = {
  Home: { default: 'home-outline', focused: 'home' },
  Trips: { default: 'car-sport-outline', focused: 'car-sport' },
  ParcelTrips: { default: 'cube-outline', focused: 'cube' },
  Map: { default: 'map-outline', focused: 'map' },
  History: { default: 'time-outline', focused: 'time' },
  Account: { default: 'person-outline', focused: 'person' },
};

export const MAIN_TABS_POLL_INTERVAL_MS = 25000;

export function shouldMainTabsPoll(opts: {
  token: string | null;
  notificationsVisible: boolean;
  activeChat: boolean;
  rekycVisible: boolean;
  bookRideActive: boolean;
  currentRoute: string;
  isParcelModeActive: boolean;
}): boolean {
  if (!opts.token) return false;
  if (opts.notificationsVisible || opts.activeChat || opts.rekycVisible || opts.bookRideActive) {
    return false;
  }
  if (opts.currentRoute === 'History') return false;
  if (opts.currentRoute === 'Trips' && !opts.isParcelModeActive) return false;
  return true;
}

// ─── Main Tab Navigator ──────────────────────────────────────────────
export function MainTabs() {
  const { colors, isDark } = useTheme();
  const { user, token, logout } = useAuth();
  const { t } = useLanguage();
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const [notificationCount, setNotificationCount] = useState(0);
  const [activeChat, setActiveChat] = useState<any>(null);
  const [rekycVisible, setRekycVisible] = useState(false);
  const [bookRideActive, setBookRideActive] = useState(false);
  const [parcelMode, setParcelMode] = useState(false);
  const [currentRoute, setCurrentRoute] = useState('Home');
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();

  const isDriver = user?.role === 'driver';
  const isParcelModeActive = user?.role === 'parceller' || parcelMode;
  const mainPollEnabled = shouldMainTabsPoll({
    token,
    notificationsVisible,
    activeChat: Boolean(activeChat),
    rekycVisible,
    bookRideActive,
    currentRoute,
    isParcelModeActive,
  });

  const notificationsVisibleRef = useRef(notificationsVisible);
  notificationsVisibleRef.current = notificationsVisible;
  const activeChatRef = useRef(activeChat);
  activeChatRef.current = activeChat;
  const rekycVisibleRef = useRef(rekycVisible);
  rekycVisibleRef.current = rekycVisible;
  const mainPollEnabledRef = useRef(mainPollEnabled);
  mainPollEnabledRef.current = mainPollEnabled;
  const isMountedRef = useRef(true);
  const notifEpochRef = useRef(0);
  const latestPollIdRef = useRef(0);
  const pollAbortRef = useRef<AbortController | null>(null);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const isDriverRef = useRef(isDriver);
  isDriverRef.current = isDriver;
  const logoutRef = useRef(logout);
  logoutRef.current = logout;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      pollAbortRef.current?.abort();
    };
  }, []);

  const openOverlay = useCallback((target: 'notifications' | 'chat' | 'rekyc', chatBooking?: any) => {
    const hadOverlay = Boolean(
      notificationsVisibleRef.current || activeChatRef.current || rekycVisibleRef.current
    );
    const nextChat = target === 'chat' ? (chatBooking ?? null) : null;
    notificationsVisibleRef.current = target === 'notifications';
    activeChatRef.current = nextChat;
    rekycVisibleRef.current = target === 'rekyc';

    setNotificationsVisible(target === 'notifications');
    setActiveChat(nextChat);
    setRekycVisible(target === 'rekyc');

    if (hadOverlay) {
      replaceSubViewHistory(target);
    } else {
      pushSubViewHistory(target);
    }
  }, []);

  const closeAllOverlays = useCallback((popHistory = true) => {
    const hadOverlay = Boolean(
      notificationsVisibleRef.current || activeChatRef.current || rekycVisibleRef.current
    );
    notificationsVisibleRef.current = false;
    activeChatRef.current = null;
    rekycVisibleRef.current = false;
    setNotificationsVisible(false);
    setActiveChat(null);
    setRekycVisible(false);
    if (popHistory && hadOverlay) {
      popSubViewHistory();
    }
  }, []);

  // ─── FCM: register when authenticated, unregister on logout ─────────────
  const handleFCMNavigate = useCallback((type: string, data: any) => {
    if (data?.action === 'rekyc') {
      openOverlay('rekyc');
      return;
    }
    switch (type) {
      case 'booking_request':
      case 'booking_status':
      case 'ride_started':
      case 'ride_completed':
      case 'document_verification':
      case 'admin_alert':
        openOverlay('notifications');
        break;
      case 'chat':
        if (data?.relatedId) {
          openOverlay('chat', { id: data.relatedId });
        } else {
          openOverlay('notifications');
        }
        break;
      default:
        openOverlay('notifications');
    }
  }, [openOverlay]);

  // Handle Cold-Start Web Deep Links (notification taps that open a new window)
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && user) {
      const urlParams = new URLSearchParams(window.location.search);
      const chatId = urlParams.get('chat');
      const openRequests = urlParams.get('openRequests');
      const openTrips = urlParams.get('openTrips');
      const rekyc = urlParams.get('rekyc');

      // Clean up the URL first so replaceState doesn't clobber the pushed subView state
      if (chatId || openRequests || openTrips || rekyc) {
        window.history.replaceState({}, document.title, '/');
      }

      if (rekyc === 'true') {
        openOverlay('rekyc');
      } else if (chatId) {
        openOverlay('chat', { id: chatId });
      } else if (openRequests === 'true' || openTrips === 'true') {
        openOverlay('notifications');
      }
    }
  }, [user, openOverlay]);

  const fcmRegisteredTokenRef = useRef<string | null>(null);
  const fcmRegisteredUserIdRef = useRef<string | null>(null);
  const activeTokenRef = useRef<string | null>(token);
  activeTokenRef.current = token;
  const userId = user?.id ?? null;

  const triggerNotificationSyncRef = useRef<() => Promise<void>>(async () => {});

  const handleBackgroundPushHint = useCallback(() => {
    if (mainPollEnabledRef.current) {
      void triggerNotificationSyncRef.current();
    }
  }, []);

  useEffect(() => {
    if (token) {
      const registeredUserChanged =
        fcmRegisteredUserIdRef.current !== null && fcmRegisteredUserIdRef.current !== userId;
      if (registeredUserChanged && fcmRegisteredTokenRef.current) {
        const prevToken = fcmRegisteredTokenRef.current;
        fcmRegisteredTokenRef.current = token;
        fcmRegisteredUserIdRef.current = userId;
        unregisterFCM(prevToken).finally(() => {
          if (isMountedRef.current && activeTokenRef.current === token) {
            registerFCM(token, handleFCMNavigate, {
              onPushReceived: handleBackgroundPushHint,
            });
          }
        });
      } else if (!fcmRegisteredTokenRef.current) {
        fcmRegisteredTokenRef.current = token;
        fcmRegisteredUserIdRef.current = userId;
        registerFCM(token, handleFCMNavigate, {
          onPushReceived: handleBackgroundPushHint,
        });
      } else {
        // Same user after access-token refresh: track latest bearer token without teardown
        fcmRegisteredTokenRef.current = token;
      }
    } else if (!token && fcmRegisteredTokenRef.current) {
      const lastToken = fcmRegisteredTokenRef.current;
      fcmRegisteredTokenRef.current = null;
      fcmRegisteredUserIdRef.current = null;
      unregisterFCM(lastToken);
    }
  }, [token, userId, handleFCMNavigate, handleBackgroundPushHint]);

  useEffect(() => {
    return () => {
      if (fcmRegisteredTokenRef.current) {
        const lastToken = activeTokenRef.current || fcmRegisteredTokenRef.current;
        fcmRegisteredTokenRef.current = null;
        fcmRegisteredUserIdRef.current = null;
        unregisterFCM(lastToken);
      }
    };
  }, []);
  // ────────────────────────────────────────────────────────────────────────


  useBrowserBack(Boolean(notificationsVisible || activeChat || rekycVisible), () => {
    closeAllOverlays(false);
  });

  const fetchNotificationCount = useCallback(async () => {
    pollAbortRef.current?.abort();
    const abort = createRequestAbort(12000);
    pollAbortRef.current = abort.controller;
    try {
      const currentToken = tokenRef.current;
      if (!currentToken) return;
      const pollId = ++latestPollIdRef.current;
      const startEpoch = notifEpochRef.current;
      const driver = isDriverRef.current;
      const endpoint = driver ? '/api/rides/requests' : '/api/rides/bookings';
      const response = await apiRequest(endpoint, { signal: abort.signal }, logoutRef.current);
      if (!isMountedRef.current || abort.signal.aborted) return;

      let reqCount = 0;
      let unreadChatTotal = 0;

      if (response.ok) {
        const data = (await parseJsonSafe<any[]>(response)) || [];
        // Filter: Driver sees UNVIEWED 'pending' reqs, Passenger sees UNVIEWED 'accepted' or 'rejected'
        reqCount = data.filter((b: any) =>
          driver
            ? (b.status === 'pending' && !b.viewedByDriver)
            : ((b.status === 'accepted' || b.status === 'rejected') && !b.viewedByPassenger)
        ).length;

        // Add unread chat counts
        unreadChatTotal = data.reduce((sum: number, b: any) => sum + (b.unreadChatCount || 0), 0);
      }

      // Also count unread system notifications (e.g. document approved/rejected)
      let systemNotifCount = 0;
      try {
        const notifResponse = await apiRequest('/api/notifications/', { signal: abort.signal }, logoutRef.current);
        if (notifResponse.ok) {
          const notifs = (await parseJsonSafe<any[]>(notifResponse)) || [];
          systemNotifCount = notifs.filter((n: any) => !n.read).length;
        }
      } catch (_) { /* ignore */ }

      if (!isMountedRef.current || abort.signal.aborted || notifEpochRef.current !== startEpoch || latestPollIdRef.current !== pollId) {
        return;
      }
      setNotificationCount(reqCount + unreadChatTotal + systemNotifCount);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.error('Badge poll fail:', err);
      }
    } finally {
      abort.cleanup();
    }
  }, []);

  const fetchNotificationCountRef = useRef(fetchNotificationCount);
  fetchNotificationCountRef.current = fetchNotificationCount;

  const { triggerSync: triggerNotificationSync } = useVisibilityPolling({
    enabled: mainPollEnabled,
    intervalMs: MAIN_TABS_POLL_INTERVAL_MS,
    onPoll: () => fetchNotificationCountRef.current(),
    onPause: () => pollAbortRef.current?.abort(),
  });
  triggerNotificationSyncRef.current = triggerNotificationSync;

  const handleRideActivity = useCallback(() => {
    if (tokenRef.current) {
      void triggerNotificationSync();
    }
  }, [triggerNotificationSync]);

  const handleMarkViewed = async () => {
    try {
      if (!tokenRef.current) return;
      const startEpoch = notifEpochRef.current;
      const res = await apiRequest(`/api/rides/viewed?role=${isDriverRef.current ? 'driver' : 'passenger'}`, {
        method: 'POST'
      }, logoutRef.current);
      if (res.ok && isMountedRef.current && notifEpochRef.current === startEpoch) {
        notifEpochRef.current += 1;
        setNotificationCount(0);
      }
    } catch (err) {
      console.error('Mark viewed fail:', err);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      {(
        <AppHeader
          notificationCount={notificationCount}
          onPressLogo={() => {
            closeAllOverlays(true);
            setParcelMode(false);
            navigation.navigate('Home' as never);
          }}
          onToggleNotifications={() => {
            if (!notificationsVisibleRef.current) {
              openOverlay('notifications');
              handleMarkViewed();
            } else {
              closeAllOverlays(true);
            }
          }}
        />
      )}

      <Tab.Navigator
        screenListeners={{
          state: (e) => {
            const route = e.data.state.routes[e.data.state.index];
            setCurrentRoute(route.name);
          },
        }}
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarIcon: ({ focused }) => {
            const isParcelMode = user?.role === 'parceller' || parcelMode;
            const isParcelTrips = route.name === 'Trips' && isParcelMode;

            let icon;
            if (isParcelTrips) {
              icon = tabIcons.ParcelTrips;
            } else if (route.name === 'History') {
              icon = tabIcons.History;
            } else {
              icon = tabIcons[route.name];
            }

            return (
              <View>
                <Icon
                  name={focused ? icon.focused : icon.default}
                  size={24}
                  color={focused ? colors.primary : colors.subtextColor}
                />
              </View>
            );
          },
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.subtextColor,
          tabBarStyle: {
            height: 60,
            paddingBottom: 8,
            backgroundColor: colors.background,
            borderTopColor: colors.borderColor,
            display: notificationsVisible || activeChat || rekycVisible ? 'none' : 'flex'
          },
        })}
      >
        <Tab.Screen name="Home">
          {props => (
            <HomeScreen
              {...props}
              setParcelMode={setParcelMode}
              onBookRideActiveChange={setBookRideActive}
              onRideActivity={handleRideActivity}
            />
          )}
        </Tab.Screen>
        <Tab.Screen
          name="Trips"
          children={(props) => <TripsScreen 
            {...props} 
            isParcelMode={user?.role === 'parceller' || parcelMode} 
            onOpenChat={(booking) => openOverlay('chat', booking)}
          />}
          options={{ title: (user?.role === 'parceller' || parcelMode) ? t('tab.trackPackage') : t('tab.trips') }}
        />
        <Tab.Screen
          name="History"
          children={(props) => {
            const isParcel = user?.role === 'parceller' || parcelMode;
            return <TripsScreen 
              {...props} 
              isParcelMode={false} 
              isParcelHistory={isParcel} 
              isRideHistory={!isParcel} 
              title={t('tab.history')} 
              onOpenChat={(booking) => openOverlay('chat', booking)}
            />;
          }}
          options={{ title: t('tab.history') }}
        />
        <Tab.Screen
          name="Account"
          children={(props) => <AccountScreen {...props} isParcelMode={user?.role === 'parceller' || parcelMode} />}
          options={{ title: t('tab.account') }}
        />
      </Tab.Navigator>

      {notificationsVisible && (
        <View style={[StyleSheet.absoluteFill, { top: insets.top + 64, bottom: 0, backgroundColor: colors.background, zIndex: 100, elevation: 10 }]}>
          <RequestsOverlay
            onClose={() => closeAllOverlays(true)}
            onOpenChat={(booking) => openOverlay('chat', booking)}
          />
        </View>
      )}

      {activeChat && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 1000, elevation: 1000 }]}>
          <ChatScreen
            bookingId={activeChat.id}
            recipientName={isDriver ? activeChat.passengerName || "Passenger" : activeChat.ride?.driverName || "Driver"}
            recipientPhone={
              activeChat.type === 'parcel'
                ? (isDriver ? (activeChat.contactNumber || activeChat.passengerPhone) : activeChat.driverPhone)
                : (isDriver ? activeChat.passengerPhone : activeChat.driverPhone)
            }
            pickup={activeChat.ride?.pickup}
            dropoff={activeChat.ride?.dropoff}
            pickupLat={activeChat.ride?.pickupLat}
            pickupLng={activeChat.ride?.pickupLng}
            dropoffLat={activeChat.ride?.dropoffLat}
            dropoffLng={activeChat.ride?.dropoffLng}
            departureTime={activeChat.ride?.departureTime}
            onBack={() => closeAllOverlays(true)}
          />
        </View>
      )}

      {rekycVisible && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 1100, elevation: 1100, backgroundColor: colors.background }]}>
          <ResubmitDocsView
            disableBrowserBack
            onClose={() => closeAllOverlays(true)}
          />
        </View>
      )}
    </View>
  );
}

function SosScreenTab() {
  const { colors } = useTheme();
  return (
    <View style={[tabStyles.sosPlaceholder, { backgroundColor: colors.background }]}>
      <Text style={{ color: colors.textColor, fontSize: 16 }}>
        Tap the SOS tab for emergency options
      </Text>
    </View>
  );
}

const tabStyles = StyleSheet.create({
  tabIcon: { fontSize: 22 },
  tabIconFocused: { fontSize: 24 },
  sosPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  }
});

export type RootRoute = 'loading' | 'welcome' | 'login' | 'admin' | 'main';

export function resolveRootRoute(opts: {
  isInitialLoading: boolean;
  isAuthenticated: boolean;
  welcomeDone: boolean;
  user?: { name?: string | null; role?: string | null } | null;
}): RootRoute {
  if (opts.isInitialLoading) return 'loading';
  if (!opts.isAuthenticated && !opts.welcomeDone) return 'welcome';
  if (!opts.isAuthenticated) return 'login';
  // Admins proceed directly to AdminDashboardScreen even if profile name isn't set yet
  if (opts.user?.role === 'admin') return 'admin';
  if (!opts.user?.name || !opts.user?.role) return 'login';
  return 'main';
}

function RootApp() {
  const { isAuthenticated, user, isInitialLoading } = useAuth();
  const { isDark } = useTheme();
  const [welcomeDone, setWelcomeDone] = useState(false);
  const wasAuthenticatedRef = useRef(isAuthenticated);

  useEffect(() => {
    if (wasAuthenticatedRef.current && !isAuthenticated) {
      setWelcomeDone(false);
    }
    wasAuthenticatedRef.current = isAuthenticated;

    if (isAuthenticated && Platform.OS === 'web' && typeof window !== 'undefined') {
      const subView = window.history.state?.subView;
      if (typeof subView === 'string' && subView.startsWith('login')) {
        const pageTitle = typeof document !== 'undefined' ? document.title : '';
        window.history.replaceState({}, pageTitle, window.location.pathname + window.location.search);
      }
    }
  }, [isAuthenticated]);

  useBrowserBack(welcomeDone && !isAuthenticated, () => {
    setWelcomeDone(false);
  });

  const route = resolveRootRoute({ isInitialLoading, isAuthenticated, welcomeDone, user });

  if (route === 'loading') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <WelcomeScreen onGetStarted={() => { }} />
      </View>
    );
  }

  if (route === 'welcome') {
    return <WelcomeScreen onGetStarted={() => {
      pushSubViewHistory('login');
      setWelcomeDone(true);
    }} />;
  }

  if (route === 'login') {
    return (
      <View style={{ flex: 1 }}>
        <StatusBar barStyle="light-content" />
        <LoginScreen onAuthenticated={() => { }} />
      </View>
    );
  }

  // Admin users get the dedicated admin dashboard
  if (route === 'admin') {
    return (
      <View style={{ flex: 1 }}>
        <StatusBar barStyle="light-content" />
        <AdminDashboardScreen />
      </View>
    );
  }

  return (
    <NavigationContainer linking={linking}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <MainTabs />
    </NavigationContainer>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <SafeAreaProvider
        style={{ flex: 1, ...(Platform.OS === 'web' ? ({ height: '100dvh' } as any) : {}) }}
        initialMetrics={Platform.OS === 'web' ? { frame: { x: 0, y: 0, width: 0, height: 0 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } } : initialWindowMetrics || undefined}>
        <AuthProvider>
          <ThemeProvider>
            <LanguageProvider>
              <View style={{ flex: 1, backgroundColor: '#181F2A', ...(Platform.OS === 'web' ? ({ height: '100dvh' } as any) : {}) }}>
                <RootApp />
              </View>
            </LanguageProvider>
          </ThemeProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}

export default Platform.OS === 'web' ? App : Sentry.wrap(App);
