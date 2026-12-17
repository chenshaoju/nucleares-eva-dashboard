'use client';

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';

export type LocalStorageOptions<T> = {
    /** Validate/migrate the parsed JSON before it enters React state. */
    deserialize?: (raw: unknown) => T;
    /** Minimum interval between writes; avoids stringifying 600 points every second. */
    throttleMs?: number;
};

/**
 * Persistent state with validation, throttled writes and safe failure handling.
 * - Reads are validated via `deserialize` (e.g. sanitizeHistory).
 * - Writes are throttled; pending writes are flushed on pagehide/hidden/unmount.
 * - Storage errors (quota, privacy mode) are caught and disable further writes
 *   instead of crashing the React tree.
 */
export default function useLocalStorageState<T>(
    key: string,
    initialValue: T,
    options?: LocalStorageOptions<T>,
): [T, Dispatch<SetStateAction<T>>] {
    const deserializeRef = useRef(options?.deserialize);
    deserializeRef.current = options?.deserialize;
    const throttleMs = options?.throttleMs ?? 500;

    const [state, setState] = useState<T>(initialValue);
    const [loaded, setLoaded] = useState(false);
    const stateRef = useRef(state);
    stateRef.current = state;
    const loadedRef = useRef(false);
    const failedRef = useRef(false);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const writeNow = useCallback(() => {
        if (!loadedRef.current || failedRef.current) return;
        try {
            localStorage.setItem(key, JSON.stringify(stateRef.current));
        } catch (e) {
            failedRef.current = true;
            console.error(`Failed to persist localStorage key "${key}":`, e);
        }
    }, [key]);

    const scheduleWrite = useCallback(() => {
        if (!loadedRef.current || failedRef.current) return;
        if (timerRef.current !== null) return; // throttle: one pending write at most
        timerRef.current = setTimeout(() => {
            timerRef.current = null;
            writeNow();
        }, throttleMs);
    }, [throttleMs, writeNow]);

    // Load once per key. Validation keeps old/corrupt storage from breaking render.
    useEffect(() => {
        failedRef.current = false;
        try {
            const stored = localStorage.getItem(key);
            if (stored) {
                const parsed: unknown = JSON.parse(stored);
                const next = deserializeRef.current ? deserializeRef.current(parsed) : (parsed as T);
                setState(next);
            }
        } catch (e) {
            console.error(`Failed to load localStorage key "${key}":`, e);
        }
        loadedRef.current = true;
        setLoaded(true);
    }, [key]);

    useEffect(() => {
        if (!loaded) return;
        scheduleWrite();
    }, [key, state, loaded, scheduleWrite]);

    // Flush a pending write when the window is hidden/closed or the component unmounts.
    useEffect(() => {
        const flush = () => {
            if (timerRef.current !== null) {
                clearTimeout(timerRef.current);
                timerRef.current = null;
            }
            writeNow();
        };
        const onVisibility = () => {
            if (document.visibilityState === 'hidden') flush();
        };
        window.addEventListener('pagehide', flush);
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            window.removeEventListener('pagehide', flush);
            document.removeEventListener('visibilitychange', onVisibility);
            flush();
        };
    }, [writeNow]);

    return [state, setState];
}
