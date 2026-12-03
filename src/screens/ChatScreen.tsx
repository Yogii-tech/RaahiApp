import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    FlatList,
    TextInput,
    KeyboardAvoidingView,
    Platform,
    Image,
    ActivityIndicator,
    Linking,
    BackHandler,
    Modal,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest } from '../utils/api';
import { parseJsonSafe, getApiErrorMessage, createRequestAbort } from '../utils/json';
import { notify } from '../utils/notify';
import { useVisibilityPolling } from '../utils/polling';
import { useRoute, useNavigation } from '@react-navigation/native';
import BackButton from '../components/BackButton';

export const CHAT_POLL_ACTIVE_MS = 4000;
export const CHAT_POLL_WARM_MS = 8000;
export const CHAT_POLL_IDLE_MS = 15000;

export function getNextChatPollIntervalMs(unchangedPolls: number): number {
    if (unchangedPolls >= 3) return CHAT_POLL_IDLE_MS;
    if (unchangedPolls >= 1) return CHAT_POLL_WARM_MS;
    return CHAT_POLL_ACTIVE_MS;
}

export function getChatMessagesSignature(list: { id?: string; _id?: string; createdAt?: string; text?: string }[]): string {
    if (!Array.isArray(list) || list.length === 0) return '0';
    const last = list[list.length - 1];
    const lastId = last?.id || last?._id || '';
    return `${list.length}:${lastId}:${last?.createdAt || ''}:${last?.text || ''}`;
}

interface Message {
    id: string;
    text: string;
    senderId: string;
    role: 'driver' | 'passenger';
    createdAt: string;
}

interface ChatScreenProps {
    bookingId: string;
    recipientName?: string;
    recipientPhone?: string;
    pickup?: string;
    dropoff?: string;
    departureTime?: string;
    pickupLat?: number;
    pickupLng?: number;
    dropoffLat?: number;
    dropoffLng?: number;
    seatInfo?: string;
    onBack: () => void;
}

const ChatScreen: React.FC<ChatScreenProps> = ({
    bookingId,
    recipientName,
    recipientPhone,
    pickup,
    dropoff,
    departureTime,
    pickupLat,
    pickupLng,
    dropoffLat,
    dropoffLng,
    seatInfo,
    onBack,
}) => {
    const { colors, isDark } = useTheme();
    const { user, logout } = useAuth();
    const { t } = useLanguage();
    const navigation = useNavigation<any>();

    const [messages, setMessages] = useState<Message[]>([]);
    const [inputText, setInputText] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isSending, setIsSending] = useState(false);
    const [resolvedRecipientName, setResolvedRecipientName] = useState(recipientName || '');
    const [resolvedRecipientPhone, setResolvedRecipientPhone] = useState(recipientPhone || '');
    const [resolvedPickup, setResolvedPickup] = useState(pickup || '');
    const [resolvedDropoff, setResolvedDropoff] = useState(dropoff || '');
    const [resolvedDepartureTime, setResolvedDepartureTime] = useState(departureTime || '');
    const [contactLoading, setContactLoading] = useState(false);
    const [callModalVisible, setCallModalVisible] = useState(false);
    const [copiedPhone, setCopiedPhone] = useState(false);
    const flatListRef = useRef<FlatList>(null);
    const lastMarkedReadRef = useRef<string>('');
    const sendingRef = useRef(false);
    const fetchSeqRef = useRef(0);
    const abortRef = useRef<AbortController | null>(null);
    const contactAbortRef = useRef<AbortController | null>(null);
    const contactSeqRef = useRef(0);
    const isMountedRef = useRef(true);
    const lastSignatureRef = useRef<string>('');
    const unchangedPollsRef = useRef(0);
    const pollIntervalRef = useRef<number>(CHAT_POLL_ACTIVE_MS);
    const prevMessageCountRef = useRef(0);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            abortRef.current?.abort();
            contactAbortRef.current?.abort();
        };
    }, []);

    useEffect(() => {
        setResolvedRecipientName(recipientName || '');
        setResolvedRecipientPhone(recipientPhone || '');
        setResolvedPickup(pickup || '');
        setResolvedDropoff(dropoff || '');
        setResolvedDepartureTime(departureTime || '');
        setCallModalVisible(false);
        setCopiedPhone(false);
    }, [bookingId, recipientName, recipientPhone, pickup, dropoff, departureTime]);

    useEffect(() => {
        contactAbortRef.current?.abort();
        const hasPropPhone = Boolean((recipientPhone || '').replace(/[^0-9+]/g, ''));
        if (!bookingId || hasPropPhone) {
            setContactLoading(false);
            return;
        }

        const abort = createRequestAbort(10000);
        contactAbortRef.current = abort.controller;
        const seq = ++contactSeqRef.current;
        setContactLoading(true);

        const applyResolvedContact = (data: {
            recipientName?: string;
            recipientPhone?: string;
            pickup?: string;
            dropoff?: string;
            departureTime?: string;
        }) => {
            if (!isMountedRef.current || seq !== contactSeqRef.current || abort.signal.aborted) return;
            if (data.recipientPhone) {
                setResolvedRecipientPhone(data.recipientPhone);
            }
            if (data.recipientName) {
                setResolvedRecipientName(prev =>
                    !prev || prev === 'Passenger' || prev === 'Driver' ? data.recipientName! : prev
                );
            }
            if (data.pickup) {
                setResolvedPickup(prev => prev || data.pickup!);
            }
            if (data.dropoff) {
                setResolvedDropoff(prev => prev || data.dropoff!);
            }
            if (data.departureTime) {
                setResolvedDepartureTime(prev => prev || data.departureTime!);
            }
        };

        const resolveContact = async () => {
            try {
                const res = await apiRequest(
                    `/api/chat/${bookingId}/contact`,
                    { method: 'GET', signal: abort.signal },
                    logout
                );
                if (!isMountedRef.current || seq !== contactSeqRef.current || abort.signal.aborted) return;

                if (res.ok) {
                    const data = await parseJsonSafe(res);
                    if (data && typeof data === 'object') {
                        applyResolvedContact({
                            recipientName: data.recipientName,
                            recipientPhone: data.recipientPhone,
                            pickup: data.pickup,
                            dropoff: data.dropoff,
                            departureTime: data.departureTime,
                        });
                    }
                    return;
                }

                if (res.status === 404) {
                    const isDriverUser = user?.role === 'driver';
                    const endpoints = isDriverUser
                        ? ['/api/rides/requests', '/api/rides/bookings']
                        : ['/api/rides/bookings', '/api/rides/requests'];

                    for (const endpoint of endpoints) {
                        const fallbackRes = await apiRequest(
                            endpoint,
                            { method: 'GET', signal: abort.signal },
                            logout
                        );
                        if (!isMountedRef.current || seq !== contactSeqRef.current || abort.signal.aborted) return;
                        if (!fallbackRes.ok) continue;
                        const list = await parseJsonSafe(fallbackRes);
                        if (!Array.isArray(list)) continue;
                        const match = list.find((b: any) => b?.id === bookingId || b?._id === bookingId);
                        if (match) {
                            const isRequestsEndpoint = endpoint === '/api/rides/requests';
                            const phone = isRequestsEndpoint
                                ? (match.type === 'parcel'
                                    ? (match.contactNumber || match.passengerPhone)
                                    : (match.passengerPhone || match.contactNumber))
                                : (match.driverPhone || match.ride?.driverPhone);
                            const name = isRequestsEndpoint
                                ? (match.passengerName || match.recipientName)
                                : (match.ride?.driverName || match.driverName);
                            applyResolvedContact({
                                recipientName: name,
                                recipientPhone: phone,
                                pickup: match.ride?.pickup || match.pickup,
                                dropoff: match.ride?.dropoff || match.dropoff,
                                departureTime: match.ride?.departureTime || match.departureTime,
                            });
                            return;
                        }
                    }
                }
            } catch (err: any) {
                if (err?.name === 'AbortError' || abort.signal.aborted) return;
                console.error('Fetch chat contact error:', err);
            } finally {
                abort.cleanup();
                if (isMountedRef.current && seq === contactSeqRef.current) {
                    setContactLoading(false);
                }
            }
        };

        void resolveContact();

        return () => {
            abort.controller.abort();
            abort.cleanup();
        };
    }, [bookingId, recipientPhone, user?.role, logout]);

    useEffect(() => {
        const prevCount = prevMessageCountRef.current;
        prevMessageCountRef.current = messages.length;
        if (messages.length > prevCount && messages.length > 0) {
            const timer = setTimeout(() => {
                flatListRef.current?.scrollToEnd({ animated: prevCount > 0 });
            }, 50);
            return () => clearTimeout(timer);
        }
    }, [messages.length]);

    const myUserId = user?.id || (user as any)?._id;

    const fetchMessages = async () => {
        const targetBookingId = bookingId;
        if (!targetBookingId) {
            setIsLoading(false);
            return;
        }
        abortRef.current?.abort();
        const abort = createRequestAbort(10000);
        abortRef.current = abort.controller;
        const seq = ++fetchSeqRef.current;

        try {
            const response = await apiRequest(
                `/api/chat/${targetBookingId}`,
                { method: 'GET', signal: abort.signal },
                logout
            );
            if (!isMountedRef.current || seq !== fetchSeqRef.current || abort.signal.aborted) return;
            if (response.ok) {
                const data = await parseJsonSafe(response);
                if (!isMountedRef.current || seq !== fetchSeqRef.current || abort.signal.aborted) return;
                const safeMessages: Message[] = Array.isArray(data) ? data : [];
                const nextSignature = getChatMessagesSignature(safeMessages);

                if (nextSignature !== lastSignatureRef.current) {
                    lastSignatureRef.current = nextSignature;
                    unchangedPollsRef.current = 0;
                    pollIntervalRef.current = CHAT_POLL_ACTIVE_MS;
                    setMessages(safeMessages);
                } else {
                    unchangedPollsRef.current += 1;
                    pollIntervalRef.current = getNextChatPollIntervalMs(unchangedPollsRef.current);
                }
                setError(null);
                // Mark as read only when new incoming messages arrive
                const incoming = safeMessages.filter(m => !myUserId || m.senderId !== myUserId);
                const latestIncoming = incoming[incoming.length - 1];
                const latestIncomingId = latestIncoming
                    ? (latestIncoming.id || (latestIncoming as any)._id || latestIncoming.createdAt || String(incoming.length))
                    : '';
                const readMarker = latestIncoming ? `${incoming.length}:${latestIncomingId}` : '';
                if (readMarker && readMarker !== lastMarkedReadRef.current) {
                    lastMarkedReadRef.current = readMarker;
                    apiRequest(`/api/chat/${targetBookingId}/read`, { method: 'POST' }, logout)
                        .then(res => {
                            if (!res.ok && lastMarkedReadRef.current === readMarker) {
                                lastMarkedReadRef.current = '';
                            }
                        })
                        .catch(() => {
                            if (lastMarkedReadRef.current === readMarker) {
                                lastMarkedReadRef.current = '';
                            }
                        });
                }
            } else {
                const errData = await parseJsonSafe(response);
                if (isMountedRef.current && seq === fetchSeqRef.current) {
                    setError(getApiErrorMessage(errData, 'Failed to load messages.', response));
                }
            }
        } catch (err: any) {
            if (err?.name === 'AbortError' || abort.signal.aborted) {
                if (abort.didTimeout() && isMountedRef.current && seq === fetchSeqRef.current) {
                    setError('Connection timed out while loading messages.');
                }
                return;
            }
            console.error('Fetch messages error:', err);
            if (isMountedRef.current && seq === fetchSeqRef.current) {
                setError('Could not load messages. Please check your connection.');
            }
        } finally {
            abort.cleanup();
            if (isMountedRef.current && seq === fetchSeqRef.current && (!abort.signal.aborted || abort.didTimeout())) {
                setIsLoading(false);
            }
        }
    };

    const fetchMessagesRef = useRef(fetchMessages);
    fetchMessagesRef.current = fetchMessages;

    const { triggerSync } = useVisibilityPolling({
        enabled: Boolean(bookingId),
        intervalMs: () => pollIntervalRef.current,
        onPoll: () => fetchMessagesRef.current(),
        onPause: () => abortRef.current?.abort(),
    });

    const prevChatKeyRef = useRef(`${bookingId}:${myUserId || ''}`);
    useEffect(() => {
        const nextKey = `${bookingId}:${myUserId || ''}`;
        if (prevChatKeyRef.current !== nextKey) {
            prevChatKeyRef.current = nextKey;
            abortRef.current?.abort();
            lastMarkedReadRef.current = '';
            lastSignatureRef.current = '';
            unchangedPollsRef.current = 0;
            pollIntervalRef.current = CHAT_POLL_ACTIVE_MS;
            prevMessageCountRef.current = 0;
            setMessages([]);
            setError(null);
            setIsLoading(true);
            if (bookingId) {
                void triggerSync();
            }
        }
    }, [bookingId, myUserId, triggerSync]);

    useEffect(() => {
        const handleHardwareBack = () => {
            onBack();
            return true;
        };
        const subscription = BackHandler.addEventListener('hardwareBackPress', handleHardwareBack);
        return () => subscription.remove();
    }, [onBack]);

    const handleSend = async (customText?: string) => {
        if (isSending || sendingRef.current) return;
        const textToSend = customText ?? inputText;
        if (!textToSend.trim()) return;

        sendingRef.current = true;
        setIsSending(true);
        try {
            const response = await apiRequest(`/api/chat/${bookingId}`, {
                method: 'POST',
                body: JSON.stringify({ text: textToSend }),
            }, logout);

            if (response.ok) {
                if (isMountedRef.current && !customText) {
                    setInputText('');
                }
                unchangedPollsRef.current = 0;
                pollIntervalRef.current = CHAT_POLL_ACTIVE_MS;
                void triggerSync();
            } else {
                const errData = await parseJsonSafe(response);
                notify('Error', getApiErrorMessage(errData, 'Failed to send message', response));
            }
        } catch (err) {
            console.error('Send message error:', err);
            notify('Error', 'Failed to send message');
        } finally {
            sendingRef.current = false;
            if (isMountedRef.current) {
                setIsSending(false);
            }
        }
    };

    const renderMessage = ({ item }: { item: Message }) => {
        const isMe = item.senderId === user?.id || item.senderId === (user as any)?._id;
        return (
            <View style={[styles.messageRow, isMe ? styles.myMessageRow : styles.theirMessageRow]}>
                {!isMe && (
                    <View style={styles.avatarPlaceholder}>
                        <Text style={styles.avatarEmoji}>👳</Text>
                    </View>
                )}
                <View style={[
                    styles.bubble,
                    isMe ?
                        { backgroundColor: colors.primary, borderBottomRightRadius: 4 } :
                        { backgroundColor: isDark ? '#2C3E50' : '#F1F3F4', borderBottomLeftRadius: 4 }
                ]}>
                    <Text style={[styles.messageText, { color: isMe ? '#FFFFFF' : colors.textColor }]}>
                        {item.text}
                    </Text>
                    <View style={styles.messageFooter}>
                        {isMe && <Text style={styles.readCheck}>✓✓</Text>}
                        <Text style={[styles.timeText, { color: isMe ? 'rgba(255,255,255,0.7)' : colors.subtextColor }]}>
                            {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </Text>
                    </View>
                </View>
            </View>
        );
    };

    const quickReplies = [
        { label: t('chat.onMyWay'), text: t('chat.onMyWay') },
        { label: t('chat.fiveMinAway'), text: t('chat.fiveMinAway') },
        { label: t('chat.reachedPickup'), text: t('chat.reachedPickup') },
        { label: t('chat.slightDelay'), text: t('chat.slightDelay') },
    ];

    const safePhone = (resolvedRecipientPhone || '').replace(/[^0-9+]/g, '');
    const displayRecipientName = resolvedRecipientName || (user?.role === 'driver' ? 'Passenger' : 'Driver');

    const handleCallPress = () => {
        if (contactLoading && !safePhone) {
            return;
        }
        if (!safePhone) {
            notify('Phone Unavailable', 'The phone number for this user is not available.');
            return;
        }
        setCopiedPhone(false);
        setCallModalVisible(true);
    };

    const handleCopyPhone = async () => {
        if (!safePhone) return;
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(safePhone);
                if (isMountedRef.current) {
                    setCopiedPhone(true);
                }
                notify('Number Copied', safePhone);
            } else {
                notify('Phone Number', safePhone);
            }
        } catch {
            notify('Phone Number', safePhone);
        }
    };

    const handleNativeDial = () => {
        if (!safePhone) return;
        setCallModalVisible(false);
        Linking.openURL(`tel:${safePhone}`).catch(() => {
            notify('Error', 'Could not open phone dialer. Number: ' + safePhone);
        });
    };

    return (
        <View style={[styles.container, { backgroundColor: colors.background }]}>
            {/* Header */}
            <View style={[styles.header, { backgroundColor: colors.primary }]}>
                <BackButton
                    onPress={onBack}
                    variant="icon"
                    tone="inverted"
                    style={styles.backButton}
                />

                <View style={styles.headerInfo}>
                    <View style={styles.headerTitleRow}>
                        <View style={styles.headerAvatar}>
                            <Text style={{ fontSize: 20 }}>👤</Text>
                        </View>
                        <View style={styles.headerTextWrap}>
                            <Text style={styles.recipientName} numberOfLines={1}>{displayRecipientName}</Text>
                            <View style={styles.routePill}>
                                <Text style={styles.routeText}>RA-{(bookingId || '').slice(-4).toUpperCase()}</Text>
                                {(resolvedPickup || resolvedDropoff) ? (
                                    <Text style={styles.routeArrow} numberOfLines={1}>
                                        {' '}🛣️ {resolvedPickup || '—'} → {resolvedDropoff || '—'}
                                    </Text>
                                ) : null}
                            </View>
                        </View>
                    </View>
                </View>

                <View style={styles.headerActions}>
                    <TouchableOpacity
                        testID="chat-call-button"
                        accessibilityLabel="Call recipient"
                        style={styles.actionCircle}
                        disabled={contactLoading && !safePhone}
                        onPress={handleCallPress}
                    >
                        {contactLoading && !safePhone ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                            <Text>📞</Text>
                        )}
                    </TouchableOpacity>
                </View>
            </View>

            {/* Sub-header */}
            <View style={[styles.subHeader, { backgroundColor: isDark ? '#1C2939' : '#E8F0FE', borderBottomColor: colors.borderColor }]}>
                <Text style={[styles.subHeaderText, { color: colors.primary }]}>
                    ● {user?.role === 'driver' ? `${t('chat.passenger')}: ` : `${t('chat.driver')}: `}{displayRecipientName}  •  {seatInfo || 'Seat 2A'}  •  Dep. {resolvedDepartureTime || '—'}
                </Text>
            </View>

            {isLoading ? (
                <ActivityIndicator size="large" color={colors.primary} style={{ flex: 1 }} />
            ) : error && messages.length === 0 ? (
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
                    <Text style={{ color: '#F44336', fontSize: 15, textAlign: 'center', marginBottom: 12 }}>
                        {error}
                    </Text>
                    <TouchableOpacity
                        onPress={() => {
                            setIsLoading(true);
                            fetchMessagesRef.current();
                        }}
                        style={{ backgroundColor: colors.primary, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8 }}
                    >
                        <Text style={{ color: '#FFF', fontWeight: 'bold' }}>Retry</Text>
                    </TouchableOpacity>
                </View>
            ) : (
                <View style={{ flex: 1 }}>
                    {error ? (
                        <TouchableOpacity
                            onPress={() => fetchMessagesRef.current()}
                            style={{ backgroundColor: 'rgba(244, 67, 54, 0.12)', paddingHorizontal: 14, paddingVertical: 8 }}
                        >
                            <Text style={{ color: '#F44336', fontSize: 12, fontWeight: '600', textAlign: 'center' }}>
                                ⚠️ {error} Tap to retry.
                            </Text>
                        </TouchableOpacity>
                    ) : null}
                    <FlatList
                        ref={flatListRef}
                        data={messages}
                        renderItem={renderMessage}
                        keyExtractor={(item) => item.id}
                        contentContainerStyle={styles.listContent}
                    />
                </View>
            )}

            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                keyboardVerticalOffset={90}>

                {/* Quick Replies */}
                <View style={styles.quickRepliesContainer}>
                    <FlatList
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        data={quickReplies}
                        renderItem={({ item }) => (
                            <TouchableOpacity
                                style={[styles.quickReplyPill, { borderColor: colors.borderColor }, isSending && { opacity: 0.5 }]}
                                disabled={isSending}
                                onPress={() => handleSend(item.text)}>
                                <Text style={[styles.quickReplyText, { color: colors.textColor }]}>{item.label}</Text>
                            </TouchableOpacity>
                        )}
                    />
                </View>

                {/* Input Bar */}
                <View style={[styles.inputBar, { backgroundColor: isDark ? '#1C2939' : '#FFFFFF', borderTopColor: colors.borderColor }]}>

                    <TextInput
                        style={[styles.input, { color: colors.textColor, backgroundColor: isDark ? '#2C3E50' : '#F1F3F4' }]}
                        placeholder={t('chat.typePlaceholder')}
                        placeholderTextColor={colors.subtextColor}
                        value={inputText}
                        onChangeText={setInputText}
                        multiline
                    />

                    <TouchableOpacity style={styles.emojiButton}>
                        <Text style={styles.inputIcon}>😊</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.sendButton, { backgroundColor: inputText.trim() ? colors.primary : '#BDC3C7' }]}
                        onPress={() => handleSend()}
                        disabled={!inputText.trim() || isSending}>
                        <Text style={styles.sendIcon}>➔</Text>
                    </TouchableOpacity>
                </View>
            </KeyboardAvoidingView>

            {/* In-app Call Confirmation Modal */}
            <Modal
                visible={callModalVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setCallModalVisible(false)}
            >
                <View testID="chat-call-modal" style={styles.callModalOverlay}>
                    <View
                        style={[
                            styles.callModalCard,
                            {
                                backgroundColor: isDark ? '#1A2332' : '#FFFFFF',
                                borderColor: colors.borderColor,
                            },
                        ]}
                    >
                        <Text style={styles.callModalIcon}>📞</Text>
                        <Text style={[styles.callModalTitle, { color: colors.textColor }]}>
                            Call {displayRecipientName}
                        </Text>
                        <Text
                            testID="chat-call-modal-phone"
                            selectable
                            style={[styles.callModalPhone, { color: colors.primary }]}
                        >
                            {safePhone}
                        </Text>

                        {Platform.OS === 'web' ? (
                            <>
                                {React.createElement(
                                    'a',
                                    {
                                        href: `tel:${safePhone}`,
                                        'data-testid': 'chat-call-tel-link',
                                        onClick: () => {
                                            setTimeout(() => {
                                                if (isMountedRef.current) {
                                                    setCallModalVisible(false);
                                                }
                                            }, 150);
                                        },
                                        style: {
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            width: '100%',
                                            paddingTop: 12,
                                            paddingBottom: 12,
                                            paddingLeft: 16,
                                            paddingRight: 16,
                                            borderRadius: 12,
                                            backgroundColor: colors.primary,
                                            color: '#FFFFFF',
                                            fontWeight: '700',
                                            fontSize: 15,
                                            textDecoration: 'none',
                                            textAlign: 'center',
                                            boxSizing: 'border-box',
                                            cursor: 'pointer',
                                            marginBottom: 10,
                                        },
                                    },
                                    `📞 Call Now (${safePhone})`
                                )}
                                <TouchableOpacity
                                    testID="chat-call-copy-button"
                                    style={[
                                        styles.callModalSecondaryBtn,
                                        {
                                            borderColor: colors.borderColor,
                                            backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F4F6FA',
                                        },
                                    ]}
                                    onPress={() => {
                                        void handleCopyPhone();
                                    }}
                                >
                                    <Text style={[styles.callModalSecondaryBtnText, { color: colors.textColor }]}>
                                        {copiedPhone ? '✓ Number Copied' : '📋 Copy Number'}
                                    </Text>
                                </TouchableOpacity>
                            </>
                        ) : (
                            <TouchableOpacity
                                testID="chat-call-confirm-button"
                                style={[styles.callModalPrimaryBtn, { backgroundColor: colors.primary }]}
                                onPress={handleNativeDial}
                            >
                                <Text style={styles.callModalPrimaryBtnText}>📞 Call Now</Text>
                            </TouchableOpacity>
                        )}

                        <TouchableOpacity
                            testID="chat-call-cancel-button"
                            style={[styles.callModalCancelBtn, { borderColor: colors.borderColor }]}
                            onPress={() => setCallModalVisible(false)}
                        >
                            <Text style={[styles.callModalCancelText, { color: colors.subtextColor }]}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingTop: 45,
        paddingBottom: 15,
    },
    backButton: {
        marginRight: 10,
        zIndex: 50,
    },
    headerInfo: {
        flex: 1,
        minWidth: 0,
    },
    headerTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        minWidth: 0,
    },
    headerTextWrap: {
        flex: 1,
        minWidth: 0,
    },
    headerAvatar: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: '#FFF',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12,
        flexShrink: 0,
    },
    recipientName: {
        color: '#FFF',
        fontSize: 18,
        fontWeight: 'bold',
    },
    routePill: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 2,
        minWidth: 0,
    },
    routeText: {
        color: '#FFF',
        fontSize: 11,
        opacity: 0.9,
        flexShrink: 0,
    },
    routeArrow: {
        color: '#FFF',
        fontSize: 11,
        opacity: 0.9,
        flex: 1,
        minWidth: 0,
    },
    headerActions: {
        flexDirection: 'row',
        flexShrink: 0,
        zIndex: 50,
    },
    actionCircle: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: 'rgba(255,255,255,0.2)',
        justifyContent: 'center',
        alignItems: 'center',
        marginLeft: 10,
        flexShrink: 0,
        zIndex: 50,
    },
    subHeader: {
        paddingVertical: 10,
        paddingHorizontal: 16,
        borderBottomWidth: 1,
    },
    subHeaderText: {
        fontSize: 12,
        fontWeight: '600',
        textAlign: 'center',
    },
    listContent: {
        padding: 16,
        paddingBottom: 32,
    },
    messageRow: {
        flexDirection: 'row',
        marginBottom: 20,
        maxWidth: '80%',
    },
    myMessageRow: {
        alignSelf: 'flex-end',
    },
    theirMessageRow: {
        alignSelf: 'flex-start',
    },
    avatarPlaceholder: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: '#F1F3F4',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 8,
        marginTop: 8,
    },
    avatarEmoji: {
        fontSize: 18,
    },
    bubble: {
        padding: 12,
        borderRadius: 16,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.1,
        shadowRadius: 2,
        elevation: 1,
    },
    messageText: {
        fontSize: 15,
        lineHeight: 20,
    },
    messageFooter: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        alignItems: 'center',
        marginTop: 4,
    },
    timeText: {
        fontSize: 10,
    },
    readCheck: {
        fontSize: 10,
        color: '#D1E3FF',
        marginRight: 4,
        fontWeight: 'bold',
    },
    quickRepliesContainer: {
        paddingVertical: 12,
        paddingLeft: 16,
    },
    quickReplyPill: {
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 20,
        borderWidth: 1,
        marginRight: 10,
    },
    quickReplyText: {
        fontSize: 13,
        fontWeight: '500',
    },
    inputBar: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderTopWidth: 1,
    },
    attachmentButton: {
        padding: 8,
    },
    emojiButton: {
        position: 'absolute',
        right: 75,
        padding: 8,
    },
    inputIcon: {
        fontSize: 20,
    },
    input: {
        flex: 1,
        borderRadius: 25,
        paddingHorizontal: 16,
        paddingVertical: 8,
        paddingRight: 40,
        fontSize: 15,
        maxHeight: 100,
        marginHorizontal: 8,
    },
    sendButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        justifyContent: 'center',
        alignItems: 'center',
    },
    sendIcon: {
        color: '#FFF',
        fontSize: 20,
        fontWeight: 'bold',
    },
    callModalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.55)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 24,
    },
    callModalCard: {
        width: '100%',
        maxWidth: 360,
        borderRadius: 20,
        borderWidth: 1,
        padding: 24,
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.25,
        shadowRadius: 16,
        elevation: 16,
    },
    callModalIcon: {
        fontSize: 36,
        marginBottom: 8,
    },
    callModalTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        textAlign: 'center',
        marginBottom: 6,
    },
    callModalPhone: {
        fontSize: 18,
        fontWeight: '700',
        letterSpacing: 0.5,
        marginBottom: 18,
    },
    callModalPrimaryBtn: {
        width: '100%',
        paddingVertical: 12,
        paddingHorizontal: 16,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 10,
    },
    callModalPrimaryBtnText: {
        color: '#FFFFFF',
        fontSize: 15,
        fontWeight: '700',
    },
    callModalSecondaryBtn: {
        width: '100%',
        paddingVertical: 11,
        paddingHorizontal: 16,
        borderRadius: 12,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 10,
    },
    callModalSecondaryBtnText: {
        fontSize: 14,
        fontWeight: '600',
    },
    callModalCancelBtn: {
        width: '100%',
        paddingVertical: 10,
        paddingHorizontal: 16,
        borderRadius: 12,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    callModalCancelText: {
        fontSize: 14,
        fontWeight: '600',
    },
});

export default ChatScreen;
