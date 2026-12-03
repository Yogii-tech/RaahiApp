export interface HostLocationLike {
    hostname?: string;
    pathname?: string;
    search?: string;
    hash?: string;
}

const CANONICAL_ORIGIN = 'https://goraahi.in';
const REDIRECT_HOST = 'www.goraahi.in';

export function getCanonicalRedirectUrl(loc: HostLocationLike): string | null {
    const hostname = (loc?.hostname || '').toLowerCase();
    if (hostname !== REDIRECT_HOST) {
        return null;
    }
    const pathname = loc.pathname ?? '';
    const search = loc.search ?? '';
    const hash = loc.hash ?? '';
    return `${CANONICAL_ORIGIN}${pathname}${search}${hash}`;
}

export function redirectToCanonicalHost(): boolean {
    if (typeof window === 'undefined' || !window.location) {
        return false;
    }
    const target = getCanonicalRedirectUrl(window.location);
    if (!target) {
        return false;
    }
    window.location.replace(target);
    return true;
}
