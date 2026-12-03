(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { ActivityIndicator, Linking, Modal, Platform, StyleSheet, Text } from 'react-native';

const mockApiRequest = jest.fn<Promise<any>, any[]>();
const mockLogout = jest.fn(async () => {});
const mockNotify = jest.fn<void, any[]>();
const mockConfirmAction = jest.fn<void, any[]>();

let mockAuthUser: any = {
    id: 'driver-1',
    name: 'Driver One',
    role: 'driver',
};

jest.mock('@react-navigation/native', () => ({
    useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
    useRoute: () => ({ params: {} }),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(async () => 'test-token'),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
}));

jest.mock('react-native-vector-icons/Ionicons', () => 'Ionicons');

jest.mock('../src/context/ThemeContext', () => ({
    useTheme: () => ({
        isDark: false,
        colors: {
            primary: '#00BFA5',
            background: '#FFFFFF',
            cardColor: '#FFFFFF',
            borderColor: '#E5E7EB',
            textColor: '#111827',
            subtextColor: '#6B7280',
            inputFillColor: '#F3F4F6',
            inputBorderColor: '#D1D5DB',
        },
    }),
}));

jest.mock('../src/context/AuthContext', () => ({
    useAuth: () => ({
        user: mockAuthUser,
        logout: mockLogout,
    }),
}));

jest.mock('../src/context/LanguageContext', () => ({
    useLanguage: () => ({
        t: (key: string) => key,
    }),
}));

jest.mock('../src/utils/api', () => ({
    apiRequest: (...args: any[]) => mockApiRequest(...args),
}));

jest.mock('../src/utils/notify', () => ({
    notify: (...args: any[]) => mockNotify(...args),
    confirmAction: (...args: any[]) => mockConfirmAction(...args),
}));

import ChatScreen from '../src/screens/ChatScreen';
import RequestsOverlay from '../src/screens/RequestsOverlay';

const makeJsonResponse = (status: number, body: any) => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
});

const flushMicrotasks = async (rounds = 4) => {
    for (let i = 0; i < rounds; i += 1) {
        await act(async () => {
            await Promise.resolve();
        });
    }
};

const collectText = (root: ReactTestRenderer.ReactTestInstance): string =>
    root
        .findAllByType(Text)
        .map(node => {
            const { children } = node.props;
            if (Array.isArray(children)) {
                return children.filter(c => typeof c === 'string' || typeof c === 'number').join('');
            }
            return typeof children === 'string' || typeof children === 'number' ? String(children) : '';
        })
        .join(' ');

describe('ChatScreen call & contact resolution', () => {
    const originalOS = Platform.OS;
    const originalWindow = (global as any).window;
    let activeTree: ReactTestRenderer.ReactTestRenderer | null = null;

    beforeEach(() => {
        jest.clearAllMocks();
        mockAuthUser = { id: 'driver-1', name: 'Driver One', role: 'driver' };
    });

    afterEach(async () => {
        if (activeTree) {
            await act(async () => {
                activeTree?.unmount();
            });
            activeTree = null;
        }
        (Platform as any).OS = originalOS;
        if (originalWindow === undefined) {
            delete (global as any).window;
        } else {
            (global as any).window = originalWindow;
        }
    });

    it('resolves missing recipientPhone from /api/chat/:bookingId/contact and opens web call modal with tel: link without window.confirm', async () => {
        (Platform as any).OS = 'web';
        const confirmSpy = jest.fn(() => false);
        (global as any).window = { ...(originalWindow || {}), confirm: confirmSpy };

        mockApiRequest.mockImplementation(async (url: string) => {
            if (url === '/api/chat/booking-123/contact') {
                return makeJsonResponse(200, {
                    bookingId: 'booking-123',
                    type: 'seat',
                    recipientName: 'Aarav Verma',
                    recipientPhone: '+91 98765-43210',
                    pickup: 'Connaught Place New Delhi Terminal',
                    dropoff: 'Jaipur Sindhi Camp Bus Stand',
                    departureTime: '08:30 AM',
                });
            }
            if (url === '/api/chat/booking-123') {
                return makeJsonResponse(200, []);
            }
            return makeJsonResponse(404, { error: 'Not found' });
        });

        await act(async () => {
            activeTree = ReactTestRenderer.create(
                <ChatScreen
                    bookingId="booking-123"
                    recipientName="Passenger"
                    pickup=""
                    dropoff=""
                    departureTime=""
                    onBack={jest.fn()}
                />
            );
        });
        await flushMicrotasks();

        const root = activeTree!.root;
        expect(mockApiRequest).toHaveBeenCalledWith(
            '/api/chat/booking-123/contact',
            expect.objectContaining({ method: 'GET' }),
            mockLogout
        );

        const textContent = collectText(root);
        expect(textContent).toContain('Aarav Verma');
        expect(textContent).toContain('Connaught Place New Delhi Terminal');
        expect(textContent).toContain('08:30 AM');

        const callButton = root.findByProps({ testID: 'chat-call-button' });
        expect(callButton).toBeDefined();

        const nameNodes = root.findAll(
            node => node.type === Text && node.props.numberOfLines === 1 && collectText(node).includes('Aarav Verma')
        );
        expect(nameNodes.length).toBeGreaterThan(0);

        const headerActionsStyle = StyleSheet.flatten(callButton.parent?.props?.style);
        expect(headerActionsStyle.flexShrink).toBe(0);
        expect(headerActionsStyle.zIndex).toBe(50);

        await act(async () => {
            callButton.props.onPress();
        });

        expect(confirmSpy).not.toHaveBeenCalled();
        expect(mockConfirmAction).not.toHaveBeenCalled();
        expect(mockNotify).not.toHaveBeenCalledWith('Phone Unavailable', expect.any(String));

        const modal = root.findByType(Modal);
        expect(modal.props.visible).toBe(true);

        const modalPhone = root.findByProps({ testID: 'chat-call-modal-phone' });
        expect(modalPhone.props.children).toBe('+919876543210');

        const telLink = root.findByProps({ 'data-testid': 'chat-call-tel-link' });
        expect(telLink.type).toBe('a');
        expect(telLink.props.href).toBe('tel:+919876543210');

        const copyBtn = root.findByProps({ testID: 'chat-call-copy-button' });
        expect(copyBtn).toBeDefined();
    });

    it('falls back to /api/rides/requests when /api/chat/:bookingId/contact returns 404', async () => {
        (Platform as any).OS = 'ios';
        const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as any);

        mockApiRequest.mockImplementation(async (url: string) => {
            if (url === '/api/chat/parcel-404/contact') {
                return makeJsonResponse(404, { error: 'Not found' });
            }
            if (url === '/api/rides/requests') {
                return makeJsonResponse(200, [
                    {
                        id: 'parcel-404',
                        type: 'parcel',
                        passengerName: 'Meera Nair',
                        passengerPhone: '9000011111',
                        contactNumber: '9811122233',
                        ride: {
                            pickup: 'Noida Sector 18',
                            dropoff: 'Agra Cantt',
                            departureTime: '02:00 PM',
                        },
                    },
                ]);
            }
            if (url === '/api/chat/parcel-404') {
                return makeJsonResponse(200, []);
            }
            return makeJsonResponse(404, {});
        });

        await act(async () => {
            activeTree = ReactTestRenderer.create(
                <ChatScreen
                    bookingId="parcel-404"
                    recipientName="Passenger"
                    onBack={jest.fn()}
                />
            );
        });
        await flushMicrotasks();

        const root = activeTree!.root;
        expect(mockApiRequest).toHaveBeenCalledWith(
            '/api/rides/requests',
            expect.objectContaining({ method: 'GET' }),
            mockLogout
        );

        const callButton = root.findByProps({ testID: 'chat-call-button' });
        await act(async () => {
            callButton.props.onPress();
        });

        const modalPhone = root.findByProps({ testID: 'chat-call-modal-phone' });
        expect(modalPhone.props.children).toBe('9811122233');

        const nativeCallBtn = root.findByProps({ testID: 'chat-call-confirm-button' });
        await act(async () => {
            nativeCallBtn.props.onPress();
        });

        expect(openUrlSpy).toHaveBeenCalledWith('tel:9811122233');
        openUrlSpy.mockRestore();
    });

    it('shows loading state on call button while contact fetch is still pending', async () => {
        let resolveContact!: (value: any) => void;
        const contactPromise = new Promise(resolve => {
            resolveContact = resolve;
        });

        mockApiRequest.mockImplementation((url: string) => {
            if (url === '/api/chat/pending-1/contact') {
                return contactPromise;
            }
            return Promise.resolve(makeJsonResponse(200, []));
        });

        await act(async () => {
            activeTree = ReactTestRenderer.create(
                <ChatScreen
                    bookingId="pending-1"
                    recipientName="Passenger"
                    onBack={jest.fn()}
                />
            );
        });
        await flushMicrotasks(2);

        const root = activeTree!.root;
        const callButton = root.findByProps({ testID: 'chat-call-button' });
        expect(callButton.props.disabled).toBe(true);
        expect(callButton.findAllByType(ActivityIndicator).length).toBe(1);
        expect(mockNotify).not.toHaveBeenCalledWith('Phone Unavailable', expect.any(String));

        await act(async () => {
            resolveContact(
                makeJsonResponse(200, {
                    bookingId: 'pending-1',
                    recipientName: 'Rohan',
                    recipientPhone: '9988776655',
                })
            );
        });
        await flushMicrotasks();

        expect(callButton.props.disabled).toBe(false);
        expect(callButton.findAllByType(ActivityIndicator).length).toBe(0);
    });

    it('RequestsOverlay passes full matched booking when tapping a chat notification', async () => {
        const nowIso = new Date().toISOString();
        const onOpenChat = jest.fn();

        mockApiRequest.mockImplementation(async (url: string) => {
            if (url === '/api/rides/requests') {
                return makeJsonResponse(200, [
                    {
                        id: 'booking-99',
                        status: 'accepted',
                        type: 'seat',
                        passengerName: 'Kiran Patel',
                        passengerPhone: '9876500001',
                        createdAt: nowIso,
                        ride: { pickup: 'Pune', dropoff: 'Mumbai', departureTime: '09:00 AM' },
                    },
                ]);
            }
            if (url === '/api/notifications/') {
                return makeJsonResponse(200, [
                    {
                        id: 'notif-1',
                        type: 'chat',
                        relatedId: 'booking-99',
                        title: 'New message from Kiran Patel',
                        message: 'Where are you?',
                        read: true,
                        createdAt: nowIso,
                    },
                ]);
            }
            return makeJsonResponse(200, {});
        });

        await act(async () => {
            activeTree = ReactTestRenderer.create(
                <RequestsOverlay onClose={jest.fn()} onOpenChat={onOpenChat} />
            );
        });
        await flushMicrotasks();

        const root = activeTree!.root;
        const notifCard = root.findAll(
            node =>
                typeof node.props?.onPress === 'function' &&
                collectText(node).includes('New message from Kiran Patel')
        )[0];
        expect(notifCard).toBeDefined();

        await act(async () => {
            notifCard.props.onPress();
        });

        expect(onOpenChat).toHaveBeenCalledWith(
            expect.objectContaining({
                id: 'booking-99',
                passengerName: 'Kiran Patel',
                passengerPhone: '9876500001',
            })
        );
    });
});
