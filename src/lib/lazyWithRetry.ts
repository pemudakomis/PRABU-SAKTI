import React from 'react';

const CHUNK_RELOAD_STORAGE_KEY = 'prabusakti_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

export interface SessionStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

const CHUNK_ERROR_PATTERNS = [
  'chunkloaderror',
  'loading chunk',
  'loading css chunk',
  'failed to fetch dynamically imported module',
  'importing a module script failed',
  'error loading dynamically imported module',
  'unable to preload css',
];

export function isChunkLoadError(error: unknown): boolean {
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name?: unknown }).name ?? '').toLowerCase()
      : '';
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof error === 'string'
        ? error.toLowerCase()
        : '';
  const combined = `${name} ${msg}`;
  return CHUNK_ERROR_PATTERNS.some((pattern) => combined.includes(pattern));
}

export function canAttemptChunkReload(
  storage?: SessionStorageLike | null,
  nowMs: number = Date.now(),
  cooldownMs: number = CHUNK_RELOAD_COOLDOWN_MS
): boolean {
  try {
    const store =
      storage ?? (typeof window !== 'undefined' ? window.sessionStorage : null);
    if (!store) return false;
    const raw = store.getItem(CHUNK_RELOAD_STORAGE_KEY);
    if (!raw) return true;
    const prevMs = Number(raw);
    if (!Number.isFinite(prevMs)) return true;
    return nowMs - prevMs >= cooldownMs;
  } catch {
    return false;
  }
}

export function markChunkReloadAttempt(
  storage?: SessionStorageLike | null,
  nowMs: number = Date.now()
): void {
  try {
    const store =
      storage ?? (typeof window !== 'undefined' ? window.sessionStorage : null);
    if (!store) return;
    store.setItem(CHUNK_RELOAD_STORAGE_KEY, String(nowMs));
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

export async function loadWithRetry<T>(
  factory: () => Promise<T>,
  options?: {
    retryDelayMs?: number;
    onChunkReload?: () => void;
    storage?: SessionStorageLike | null;
    nowMs?: () => number;
  }
): Promise<T> {
  const retryDelayMs = options?.retryDelayMs ?? 250;
  try {
    return await factory();
  } catch (firstErr) {
    if (retryDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
    try {
      return await factory();
    } catch (secondErr) {
      const now = options?.nowMs ? options.nowMs() : Date.now();
      if (isChunkLoadError(secondErr) && canAttemptChunkReload(options?.storage, now)) {
        markChunkReloadAttempt(options?.storage, now);
        if (options?.onChunkReload) {
          options.onChunkReload();
        } else if (typeof window !== 'undefined') {
          window.location.reload();
          // Hold suspense briefly while browser reloads to avoid flashing ErrorBoundary
          return await new Promise<T>(() => undefined);
        }
      }
      throw secondErr ?? firstErr;
    }
  }
}

export function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return React.lazy(() => loadWithRetry(factory));
}
