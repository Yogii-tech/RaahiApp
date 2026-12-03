import { getCanonicalRedirectUrl, redirectToCanonicalHost } from '../src/utils/canonicalHost';
import { mapFirebaseOtpError } from '../src/screens/LoginScreen';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
  clear: jest.fn(async () => undefined),
}));

jest.mock('../src/services/fcmService', () => ({
  registerFCM: jest.fn(async () => undefined),
  unregisterFCM: jest.fn(async () => undefined),
}));

jest.mock('../src/utils/documentUpload', () => ({
  pickAndUploadDocument: jest.fn(async () => null),
}));

jest.mock('react-native-vector-icons/Ionicons', () => 'Icon');

describe('Canonical Host Redirect Helper', () => {
  const originalWindow = (global as any).window;

  afterEach(() => {
    (global as any).window = originalWindow;
  });

  test('redirects www.goraahi.in preserving pathname, search, and hash', () => {
    expect(
      getCanonicalRedirectUrl({
        hostname: 'www.goraahi.in',
        pathname: '/rides/book',
        search: '?from=town&to=pass',
        hash: '#confirm',
      })
    ).toBe('https://goraahi.in/rides/book?from=town&to=pass#confirm');

    expect(
      getCanonicalRedirectUrl({
        hostname: 'WWW.GORAAHI.IN',
        pathname: '/',
        search: '',
        hash: '',
      })
    ).toBe('https://goraahi.in/');

    expect(getCanonicalRedirectUrl({ hostname: 'www.goraahi.in' })).toBe('https://goraahi.in');
  });

  test('returns null for goraahi.in, localhost, and empty hostnames', () => {
    expect(
      getCanonicalRedirectUrl({
        hostname: 'goraahi.in',
        pathname: '/rides',
        search: '?a=1',
        hash: '#x',
      })
    ).toBeNull();

    expect(
      getCanonicalRedirectUrl({
        hostname: 'localhost',
        pathname: '/',
      })
    ).toBeNull();

    expect(getCanonicalRedirectUrl({})).toBeNull();
  });

  test('redirectToCanonicalHost replaces location only on www.goraahi.in', () => {
    const replaceMock = jest.fn();
    (global as any).window = {
      location: {
        hostname: 'www.goraahi.in',
        pathname: '/login',
        search: '?ref=sms',
        hash: '#otp',
        replace: replaceMock,
      },
    };

    expect(redirectToCanonicalHost()).toBe(true);
    expect(replaceMock).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith('https://goraahi.in/login?ref=sms#otp');

    replaceMock.mockClear();
    (global as any).window = {
      location: {
        hostname: 'goraahi.in',
        pathname: '/',
        search: '',
        hash: '',
        replace: replaceMock,
      },
    };

    expect(redirectToCanonicalHost()).toBe(false);
    expect(replaceMock).not.toHaveBeenCalled();
  });
});

describe('mapFirebaseOtpError', () => {
  test('maps auth/captcha-check-failed to reCAPTCHA error, never Domain unauthorized', () => {
    const byCode = mapFirebaseOtpError(
      { code: 'auth/captcha-check-failed', message: 'Firebase: Error (auth/captcha-check-failed).' },
      'www.goraahi.in'
    );
    expect(byCode).toBe('reCAPTCHA verification failed. Please tap Send OTP again or refresh the page.');
    expect(byCode).not.toContain('Domain unauthorized');

    const byMessage = mapFirebaseOtpError(
      { message: 'Firebase: Error (auth/captcha-check-failed).' },
      'goraahi.in'
    );
    expect(byMessage).toBe('reCAPTCHA verification failed. Please tap Send OTP again or refresh the page.');
    expect(byMessage).not.toContain('Domain unauthorized');
  });

  test('maps auth/unauthorized-domain and Hostname match not found to Domain unauthorized', () => {
    expect(
      mapFirebaseOtpError({ code: 'auth/unauthorized-domain', message: 'Unauthorized domain' }, 'www.goraahi.in')
    ).toBe("Domain unauthorized: 'www.goraahi.in' is not in Firebase authorized domains.");

    expect(
      mapFirebaseOtpError({ message: 'Firebase: Error (auth/unauthorized-domain).' }, 'preview.goraahi.in')
    ).toBe("Domain unauthorized: 'preview.goraahi.in' is not in Firebase authorized domains.");

    expect(
      mapFirebaseOtpError({ code: 'auth/internal-error', message: 'Hostname match not found' }, 'www.goraahi.in')
    ).toBe("Domain unauthorized: 'www.goraahi.in' is not in Firebase authorized domains.");
  });

  test('maps quota, rate-limit, billing, invalid-phone, network, and fallback errors', () => {
    expect(mapFirebaseOtpError({ code: 'auth/quota-exceeded' }, 'goraahi.in')).toBe(
      'Daily SMS limit reached. Please try again tomorrow or contact support.'
    );
    expect(mapFirebaseOtpError({ code: 'auth/too-many-requests' }, 'goraahi.in')).toBe(
      'Too many attempts. Requests to this number are temporarily paused. Please try again in a few minutes.'
    );
    expect(mapFirebaseOtpError({ code: 'auth/billing-not-enabled' }, 'goraahi.in')).toBe(
      'SMS delivery requires Firebase Blaze plan enabled.'
    );
    expect(mapFirebaseOtpError({ code: 'auth/invalid-phone-number' }, 'goraahi.in')).toBe(
      'Invalid phone number format. Please check the digits.'
    );
    expect(mapFirebaseOtpError({ code: 'auth/network-request-failed' }, 'goraahi.in')).toBe(
      'Network error while verifying phone number. Please check your internet connection and try again.'
    );
    expect(mapFirebaseOtpError({ code: 'auth/unknown', message: 'Something broke' }, 'goraahi.in')).toBe(
      'Something broke (auth/unknown)'
    );
  });
});
