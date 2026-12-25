import { useEffect } from 'react';
import { CLOUDINARY_OG_TRANSFORM, optimizeCloudinaryOgUrl } from './editorialLite';
import { DEFAULT_OG_IMAGE_PATH } from './publicDefaults';

export interface SeoHeadProps {
  title: string;
  description: string;
  canonicalPath?: string;
  ogImage?: string;
  ogType?: 'website' | 'article';
  noindex?: boolean;
  jsonLd?: Array<Record<string, unknown>>;
  skipAnalytics?: boolean;
  skipHeadUpdate?: boolean;
}

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __PRABU_GA_INITIALIZED__?: string;
    __PRABU_LAST_TRACKED_VIEW__?: string;
  }
}

export function isValidGaMeasurementId(id: string | null | undefined): boolean {
  const trimmed = (id ?? '').trim();
  return /^(G|GT|AW|DC)-[A-Z0-9_-]{4,24}$/i.test(trimmed);
}

export function isValidGscVerificationToken(token: string | null | undefined): boolean {
  const trimmed = (token ?? '').trim();
  return /^[a-zA-Z0-9_-]{10,120}$/.test(trimmed);
}

export function toAbsoluteUrl(url: string | null | undefined, origin: string): string {
  const trimmed = (url ?? '').trim();
  if (!trimmed || /^data:/i.test(trimmed)) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const cleanOrigin = origin.replace(/\/$/, '');
  return `${cleanOrigin}${trimmed.startsWith('/') ? trimmed : `/${trimmed}`}`;
}

export function getSiteOrigin(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host === 'prabu-sakti.com' || host === 'www.prabu-sakti.com') {
      return 'https://www.prabu-sakti.com';
    }
    const envUrl = (import.meta.env.VITE_SITE_URL as string | undefined)?.trim();
    if (envUrl) {
      try {
        const parsed = new URL(envUrl);
        const envHost = parsed.hostname.toLowerCase();
        const isCurrentCustom =
          host !== 'localhost' &&
          host !== '127.0.0.1' &&
          !host.endsWith('.vercel.app') &&
          !host.endsWith('.run.app');
        const isEnvEphemeral =
          envHost === 'localhost' ||
          envHost === '127.0.0.1' ||
          envHost.endsWith('.vercel.app') ||
          envHost.endsWith('.run.app');
        if (envHost === 'prabu-sakti.com' || envHost === 'www.prabu-sakti.com') {
          return 'https://www.prabu-sakti.com';
        }
        if (!(isCurrentCustom && isEnvEphemeral)) {
          return `${parsed.protocol}//${parsed.host}`;
        }
      } catch {
        // Fallback to window.location.origin
      }
    }
    return window.location.origin;
  }
  return '';
}

function setMetaTag(attr: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function removeMetaTag(attr: 'name' | 'property', key: string) {
  const el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (el) el.remove();
}

function setCanonical(href: string) {
  let el = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function ensureGoogleSiteVerificationMeta() {
  if (typeof document === 'undefined') return;
  const token = (import.meta.env.VITE_GOOGLE_SITE_VERIFICATION as string | undefined)?.trim();
  if (!token || !isValidGscVerificationToken(token)) return;
  setMetaTag('name', 'google-site-verification', token);
}

function ensureGa4Initialized(): string | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  const rawGaId = (import.meta.env.VITE_GA_ID as string | undefined)?.trim();
  if (!rawGaId || !isValidGaMeasurementId(rawGaId)) return null;

  const gaSrc = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(rawGaId)}`;
  if (!document.querySelector(`script[src="${gaSrc}"]`)) {
    const script = document.createElement('script');
    script.async = true;
    script.src = gaSrc;
    document.head.appendChild(script);
  }

  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer!.push(args);
    };
  }

  if (window.__PRABU_GA_INITIALIZED__ !== rawGaId) {
    window.__PRABU_GA_INITIALIZED__ = rawGaId;
    window.gtag('js', new Date());
    window.gtag('config', rawGaId, { send_page_view: false });
  }

  return rawGaId;
}

function trackGaPageView(canonicalPath: string, title: string, origin: string) {
  const gaId = ensureGa4Initialized();
  if (!gaId || typeof window.gtag !== 'function') return;
  const viewKey = `${canonicalPath}::${title}`;
  if (window.__PRABU_LAST_TRACKED_VIEW__ === viewKey) return;
  window.__PRABU_LAST_TRACKED_VIEW__ = viewKey;
  window.gtag('event', 'page_view', {
    page_path: canonicalPath,
    page_location: toAbsoluteUrl(canonicalPath, origin),
    page_title: title,
  });
}

export function useDocumentSeo({
  title,
  description,
  canonicalPath = '/',
  ogImage,
  ogType = 'website',
  noindex = false,
  jsonLd,
  skipAnalytics = false,
  skipHeadUpdate = false,
}: SeoHeadProps) {
  useEffect(() => {
    if (skipHeadUpdate) return;
    const origin = getSiteOrigin();
    const canonicalUrl = toAbsoluteUrl(canonicalPath, origin);
    const rawOgImage =
      toAbsoluteUrl(ogImage, origin) || toAbsoluteUrl(DEFAULT_OG_IMAGE_PATH, origin);
    const resolvedOgImage = optimizeCloudinaryOgUrl(rawOgImage);
    const isKnownJpg1200x630 =
      resolvedOgImage.includes(`/${CLOUDINARY_OG_TRANSFORM}/`) ||
      resolvedOgImage.endsWith(DEFAULT_OG_IMAGE_PATH);

    document.title = title;
    setMetaTag('name', 'description', description);
    setMetaTag('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow');
    setMetaTag('property', 'og:title', title);
    setMetaTag('property', 'og:description', description);
    setMetaTag('property', 'og:type', ogType);
    setMetaTag('property', 'og:url', canonicalUrl);
    setMetaTag('property', 'og:image', resolvedOgImage);
    if (resolvedOgImage.startsWith('https://')) {
      setMetaTag('property', 'og:image:secure_url', resolvedOgImage);
    } else {
      removeMetaTag('property', 'og:image:secure_url');
    }
    if (isKnownJpg1200x630) {
      setMetaTag('property', 'og:image:type', 'image/jpeg');
      setMetaTag('property', 'og:image:width', '1200');
      setMetaTag('property', 'og:image:height', '630');
    } else {
      removeMetaTag('property', 'og:image:type');
      removeMetaTag('property', 'og:image:width');
      removeMetaTag('property', 'og:image:height');
    }
    setMetaTag('name', 'twitter:title', title);
    setMetaTag('name', 'twitter:description', description);
    setMetaTag('name', 'twitter:image', resolvedOgImage);
    setCanonical(canonicalUrl);
    ensureGoogleSiteVerificationMeta();

    const existingScripts = document.querySelectorAll('script[data-prabu-jsonld="true"]');
    existingScripts.forEach((s) => s.remove());

    if (jsonLd && jsonLd.length > 0 && !noindex) {
      for (const item of jsonLd) {
        const script = document.createElement('script');
        script.type = 'application/ld+json';
        script.setAttribute('data-prabu-jsonld', 'true');
        script.textContent = JSON.stringify(item).replace(/</g, '\\u003c');
        document.head.appendChild(script);
      }
    }

    if (!noindex && !skipAnalytics && !canonicalPath.startsWith('/admin')) {
      trackGaPageView(canonicalPath, title, origin);
    }
  }, [title, description, canonicalPath, ogImage, ogType, noindex, jsonLd, skipAnalytics, skipHeadUpdate]);
}
