import { useEffect } from 'react';
import { OFFICIAL_LOGO_PATH } from './publicDefaults';

export interface SeoHeadProps {
  title: string;
  description: string;
  canonicalPath?: string;
  ogImage?: string;
  ogType?: 'website' | 'article';
  noindex?: boolean;
  jsonLd?: Array<Record<string, unknown>>;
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
    const envUrl = import.meta.env.VITE_SITE_URL as string | undefined;
    return (envUrl && envUrl.trim()) || window.location.origin;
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

function setCanonical(href: string) {
  let el = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function useDocumentSeo({
  title,
  description,
  canonicalPath = '/',
  ogImage,
  ogType = 'website',
  noindex = false,
  jsonLd,
}: SeoHeadProps) {
  useEffect(() => {
    const origin = getSiteOrigin();
    const canonicalUrl = toAbsoluteUrl(canonicalPath, origin);
    const resolvedOgImage =
      toAbsoluteUrl(ogImage, origin) || toAbsoluteUrl(OFFICIAL_LOGO_PATH, origin);

    document.title = title;
    setMetaTag('name', 'description', description);
    setMetaTag('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow');
    setMetaTag('property', 'og:title', title);
    setMetaTag('property', 'og:description', description);
    setMetaTag('property', 'og:type', ogType);
    setMetaTag('property', 'og:url', canonicalUrl);
    setMetaTag('property', 'og:image', resolvedOgImage);
    setMetaTag('name', 'twitter:title', title);
    setMetaTag('name', 'twitter:description', description);
    setMetaTag('name', 'twitter:image', resolvedOgImage);
    setCanonical(canonicalUrl);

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
  }, [title, description, canonicalPath, ogImage, ogType, noindex, jsonLd]);
}
