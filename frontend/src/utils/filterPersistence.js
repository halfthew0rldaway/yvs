/**
 * Session-scoped Filter Persistence Utility
 *
 * Keeps applied list filters active across page reloads and route navigation
 * during the current login session, and clears automatically on logout or relogin.
 */

const FILTER_STORAGE_PREFIX = "yvs_filter_state:";
const RESET_EVENT = "yvs:filters-reset";

function getActiveStorage() {
    try {
        if (localStorage.getItem("token") || localStorage.getItem("yvs_remember_me") === "true") {
            return localStorage;
        }
        return sessionStorage;
    } catch {
        return null;
    }
}

export function loadPersistedFilters(moduleKey, defaults = {}) {
    const key = `${FILTER_STORAGE_PREFIX}${moduleKey}`;
    try {
        const raw = localStorage.getItem(key) ?? sessionStorage.getItem(key);
        if (!raw) return { ...defaults };
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return { ...defaults };
        return { ...defaults, ...parsed };
    } catch {
        return { ...defaults };
    }
}

export function savePersistedFilters(moduleKey, state) {
    const key = `${FILTER_STORAGE_PREFIX}${moduleKey}`;
    try {
        const storage = getActiveStorage();
        if (!storage) return;
        storage.setItem(key, JSON.stringify(state));
        const other = storage === localStorage ? sessionStorage : localStorage;
        other.removeItem(key);
    } catch {
        // Ignore quota / privacy storage errors
    }
}

export function clearAllPersistedFilters() {
    try {
        for (const storage of [localStorage, sessionStorage]) {
            const keysToRemove = [];
            for (let i = 0; i < storage.length; i++) {
                const k = storage.key(i);
                if (k && k.startsWith(FILTER_STORAGE_PREFIX)) {
                    keysToRemove.push(k);
                }
            }
            keysToRemove.forEach((k) => storage.removeItem(k));
        }
        if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent(RESET_EVENT));
        }
    } catch {
        // Ignore storage errors
    }
}

export function subscribeFilterReset(callback) {
    if (typeof window === "undefined") return () => {};
    window.addEventListener(RESET_EVENT, callback);
    return () => window.removeEventListener(RESET_EVENT, callback);
}
