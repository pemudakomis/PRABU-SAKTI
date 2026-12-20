import type {
  Article,
  Category,
  SiteSetting,
  SocialActivity,
} from '../types/editorial';

export interface PublicBootstrapPayload {
  ok: boolean;
  siteSettings: SiteSetting;
  categories: Category[];
  articles: Article[];
  socialActivities: SocialActivity[];
  viewTotals?: Record<string, number>;
  isSampleData: boolean;
  truncated?: boolean;
}

declare global {
  interface Window {
    __PRABU_BOOT__?: Promise<PublicBootstrapPayload | null>;
  }
}

let inflightPublicBootstrap: Promise<PublicBootstrapPayload> | null = null;

function readInlineBootstrapFromDom(): PublicBootstrapPayload | null {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById('__PRABU_BOOTSTRAP__');
  if (!el?.textContent) return null;
  try {
    const parsed = JSON.parse(el.textContent) as PublicBootstrapPayload;
    if (parsed && parsed.ok && Array.isArray(parsed.articles)) {
      return parsed;
    }
  } catch {
    // Ignore malformed inline payload and fall back to network
  }
  return null;
}

export async function fetchFullPublicBootstrapFromEndpoint(): Promise<PublicBootstrapPayload | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch('/api/seo?type=bootstrap', { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const payload = (await res.json()) as PublicBootstrapPayload;
      if (payload && payload.ok && Array.isArray(payload.articles)) {
        return payload;
      }
    }
  } catch {
    // Non-blocking
  }
  return null;
}

export async function fetchPublicBootstrap(options?: {
  bypassBootstrap?: boolean;
}): Promise<PublicBootstrapPayload> {
  if (!options?.bypassBootstrap && inflightPublicBootstrap) {
    return inflightPublicBootstrap;
  }

  const work = (async (): Promise<PublicBootstrapPayload> => {
    if (!options?.bypassBootstrap && typeof window !== 'undefined') {
      const preflight = window.__PRABU_BOOT__;
      if (preflight) {
        window.__PRABU_BOOT__ = undefined;
        try {
          const booted = await preflight;
          if (booted && booted.ok && Array.isArray(booted.articles)) {
            return booted;
          }
        } catch {
          // Fall through to inline JSON or endpoint
        }
      }

      const inlinePayload = readInlineBootstrapFromDom();
      if (inlinePayload) {
        return inlinePayload;
      }

      const endpointPayload = await fetchFullPublicBootstrapFromEndpoint();
      if (endpointPayload) {
        return endpointPayload;
      }
    }

    // Lazy-load Firestore REST fallback only if server bootstrap is unavailable
    const fallbackApi = await import('./publicApi');
    return fallbackApi.fetchPublicBootstrap({ bypassBootstrap: true });
  })();

  if (!options?.bypassBootstrap) {
    inflightPublicBootstrap = work;
  }
  try {
    return await work;
  } finally {
    if (inflightPublicBootstrap === work) {
      inflightPublicBootstrap = null;
    }
  }
}
