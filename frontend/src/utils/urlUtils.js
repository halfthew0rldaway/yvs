/**
 * Safe external URL normalization & display helpers.
 * Automatically adds https:// for protocol-less domains (e.g. drive.google.com/..., tokopedia.com/...)
 * while strictly blocking unsafe schemes (javascript:, data:, vbscript:) and non-URL plain text.
 */

const DOMAIN_LIKE_REGEX = /^(?:www\.)?[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+(?:[/?#][^\s]*)?$/;

export function normalizeExternalUrl(raw) {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed || /\s/.test(trimmed)) return null;

    let candidate = trimmed;
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
        if (!DOMAIN_LIKE_REGEX.test(candidate)) return null;
        candidate = `https://${candidate}`;
    }

    try {
        const parsed = new URL(candidate);
        if (!["http:", "https:"].includes(parsed.protocol)) return null;
        if (parsed.username || parsed.password) return null;
        if (!parsed.hostname || !parsed.hostname.includes(".")) return null;
        return parsed.href;
    } catch {
        return null;
    }
}

export function formatExternalHost(url) {
    try {
        const parsed = new URL(url);
        return parsed.hostname.replace(/^www\./i, "");
    } catch {
        return url;
    }
}
