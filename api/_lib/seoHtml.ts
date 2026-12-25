import fs from 'fs';
import path from 'path';
import { escapeHtmlAttr } from './httpSecurity.js';
import {
  FirestoreDocRecord,
  getOptionalServiceAccountAccessToken,
  loadFirebaseTarget,
  queryFirestorePublicStrict,
} from './firebaseRest.js';
import {
  BOOTSTRAP_DEFAULT_SITE_SETTING,
  buildInlineBootstrapPayload,
  generatePublicBootstrapData,
  selectBootstrapHeroArticle,
  type BootstrapArticleLike,
} from './publicBootstrap.js';
import { SERVER_DEFAULT_OG_IMAGE_PATH } from './seoXml.js';

export interface SeoPageMetadata {
  title: string;
  description: string;
  canonicalUrl: string;
  ogType: 'website' | 'article';
  ogImage: string;
  ogImageWidth?: number;
  ogImageHeight?: number;
  ogImageType?: string;
  noindex: boolean;
  jsonLd: Array<Record<string, unknown>>;
}

export interface HtmlPreloadImageHint {
  href: string;
  imageSrcSet?: string;
  imageSizes?: string;
  preconnectOrigin?: string;
  referrerPolicy?: 'no-referrer';
}

export interface HtmlPerformanceHints {
  preloadImage?: HtmlPreloadImageHint | null;
  inlineBootstrap?: Record<string, unknown> | null;
  ssrShellHtml?: string | null;
}

export type SeoPageResolution =
  | { kind: 'redirect'; status: 301; location: string }
  | { kind: 'html'; status: 200 | 404; cacheControl: string; meta: SeoPageMetadata };

export const STATIC_PAGE_DEFAULTS: Record<string, { title: string; description: string }> = {
  'tentang-kami': {
    title: 'Tentang Kami',
    description:
      'Profil PRABU SAKTI sebagai portal berita independen serta ruang publikasi terpisah program sosial PRABU SAKTI PEDULI.',
  },
  redaksi: {
    title: 'Susunan Redaksi',
    description:
      'Susunan penanggung jawab, pemimpin redaksi, editor, dan tim jurnalis PRABU SAKTI.',
  },
  'pedoman-pemberitaan': {
    title: 'Pedoman Pemberitaan & Kode Etik',
    description:
      'Standar verifikasi, prinsip independensi ruang redaksi, serta pemisahan konten berita dan kegiatan organisasi.',
  },
  'kebijakan-koreksi': {
    title: 'Kebijakan Koreksi & Hak Jawab',
    description:
      'Mekanisme ralat berita, permohonan klarifikasi, dan pemenuhan hak jawab pembaca sesuai Kode Etik Jurnalistik.',
  },
  'kebijakan-privasi': {
    title: 'Kebijakan Privasi',
    description:
      'Kebijakan perlindungan data pembaca, pengiriman formulir kontak, serta privasi penerima manfaat kegiatan sosial.',
  },
  disclaimer: {
    title: 'Disclaimer & Sanggahan',
    description:
      'Ketentuan tanggung jawab redaksional, akurasi tautan eksternal, dan batasan informasi publik pada portal PRABU SAKTI.',
  },
};

export async function findActiveRedirectTargetServer(
  fromSlug: string,
  saToken?: string | null
): Promise<string | null> {
  if (!fromSlug) return null;
  const { projectId, firestoreDatabaseId } = loadFirebaseTarget();
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents:runQuery`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (saToken) headers.Authorization = `Bearer ${saToken}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'redirects' }],
          select: { fields: [{ fieldPath: 'toSlug' }] },
          where: {
            compositeFilter: {
              op: 'AND',
              filters: [
                {
                  fieldFilter: {
                    field: { fieldPath: 'fromSlug' },
                    op: 'EQUAL',
                    value: { stringValue: fromSlug },
                  },
                },
                {
                  fieldFilter: {
                    field: { fieldPath: 'active' },
                    op: 'EQUAL',
                    value: { booleanValue: true },
                  },
                },
              ],
            },
          },
          limit: 5,
        },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ document?: FirestoreDocRecord }>;
    for (const r of rows) {
      const toSlug = r.document?.fields?.toSlug?.stringValue?.trim().toLowerCase() ?? '';
      if (toSlug && /^[a-z0-9-]+$/.test(toSlug) && toSlug !== fromSlug) {
        return toSlug;
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function renderSocialMetaHtml(
  origin: string,
  kind: 'article' | 'social',
  slug: string
): Promise<string> {
  const cleanOrigin = origin.replace(/\/$/, '');
  const cleanSlug = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  const fallbackTitle = 'PRABU SAKTI — Portal Berita & Aksi Sosial';
  const fallbackDesc =
    'Portal berita digital independen dan publikasi kegiatan sosial PRABU SAKTI PEDULI dengan standar redaksi terverifikasi.';
  const fallbackImg = `${cleanOrigin}${SERVER_DEFAULT_OG_IMAGE_PATH}`;
  let canonicalUrl = `${cleanOrigin}/${kind === 'social' ? 'sosial' : 'berita'}/${cleanSlug}`;

  let title = fallbackTitle;
  let description = fallbackDesc;
  let image = fallbackImg;
  let imageWidth: number | undefined = 1200;
  let imageHeight: number | undefined = 630;
  let imageType: string | undefined = 'image/jpeg';
  const ogType = kind === 'article' ? 'article' : 'website';

  if (cleanSlug) {
    const { projectId, firestoreDatabaseId } = loadFirebaseTarget();
    const collectionId = kind === 'social' ? 'socialActivities' : 'articles';
    const querySingleDoc = async (targetSlug: string) => {
      const filters = [
        {
          fieldFilter: {
            field: { fieldPath: 'slug' },
            op: 'EQUAL',
            value: { stringValue: targetSlug },
          },
        },
        {
          fieldFilter: {
            field: { fieldPath: 'status' },
            op: 'EQUAL',
            value: { stringValue: 'PUBLISHED' },
          },
        },
      ];
      if (kind === 'social') {
        filters.push({
          fieldFilter: {
            field: { fieldPath: 'publicationConsentConfirmed' },
            op: 'EQUAL',
            value: { booleanValue: true } as unknown as { stringValue: string },
          },
        });
      }
      const saToken = await getOptionalServiceAccountAccessToken();
      const authHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (saToken) authHeaders.Authorization = `Bearer ${saToken}`;
      const selectFields = (
        kind === 'social'
          ? ['title', 'reportSummary', 'coverImageUrl', 'deletedAt']
          : ['seoTitle', 'title', 'seoDescription', 'excerpt', 'ogImageUrl', 'featuredImageUrl', 'deletedAt']
      ).map((fieldPath) => ({ fieldPath }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch(
          `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents:runQuery`,
          {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify({
              structuredQuery: {
                from: [{ collectionId }],
                select: { fields: selectFields },
                where: { compositeFilter: { op: 'AND', filters } },
                limit: 1,
              },
            }),
            signal: controller.signal,
          }
        );
        if (!res.ok) return null;
        const rows = (await res.json()) as Array<{ document?: FirestoreDocRecord }>;
        return rows.find((r) => r.document?.fields)?.document?.fields ?? null;
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      let fields = await querySingleDoc(cleanSlug);
      if ((!fields || fields.deletedAt?.timestampValue) && kind === 'article') {
        const saToken = await getOptionalServiceAccountAccessToken();
        const redirectTarget = await findActiveRedirectTargetServer(cleanSlug, saToken);
        if (redirectTarget) {
          const redirectedFields = await querySingleDoc(redirectTarget);
          if (redirectedFields && !redirectedFields.deletedAt?.timestampValue) {
            fields = redirectedFields;
            canonicalUrl = `${cleanOrigin}/berita/${redirectTarget}`;
          }
        }
      }
      if (fields && !fields.deletedAt?.timestampValue) {
        const docTitle = fields.seoTitle?.stringValue || fields.title?.stringValue;
        const docDesc =
          fields.seoDescription?.stringValue ||
          fields.excerpt?.stringValue ||
          fields.reportSummary?.stringValue;
        const docImg =
          fields.ogImageUrl?.stringValue ||
          fields.featuredImageUrl?.stringValue ||
          fields.coverImageUrl?.stringValue;

        if (docTitle) title = formatSeoTitleServer(docTitle, 'PRABU SAKTI');
        if (docDesc) description = docDesc.slice(0, 320);
        const resolvedImg = resolveAbsoluteServerImageUrl(docImg, cleanOrigin);
        image = resolvedImg.url;
        imageWidth = resolvedImg.width;
        imageHeight = resolvedImg.height;
        imageType = resolvedImg.type;
      }
    } catch {
      // Fall back to default metadata
    }
  }

  const extraOgImageMeta: string[] = [];
  if (image.startsWith('https://')) {
    extraOgImageMeta.push(
      `    <meta property="og:image:secure_url" content="${escapeHtmlAttr(image)}" />`
    );
  }
  if (imageType) {
    extraOgImageMeta.push(
      `    <meta property="og:image:type" content="${escapeHtmlAttr(imageType)}" />`
    );
  }
  if (imageWidth && imageHeight) {
    extraOgImageMeta.push(
      `    <meta property="og:image:width" content="${imageWidth}" />`,
      `    <meta property="og:image:height" content="${imageHeight}" />`
    );
  }

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtmlAttr(title)}</title>
    <meta name="description" content="${escapeHtmlAttr(description)}" />
    <link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:title" content="${escapeHtmlAttr(title)}" />
    <meta property="og:description" content="${escapeHtmlAttr(description)}" />
    <meta property="og:type" content="${ogType}" />
    <meta property="og:locale" content="id_ID" />
    <meta property="og:site_name" content="PRABU SAKTI" />
    <meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:image" content="${escapeHtmlAttr(image)}" />
${extraOgImageMeta.length > 0 ? `${extraOgImageMeta.join('\n')}\n` : ''}    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtmlAttr(title)}" />
    <meta name="twitter:description" content="${escapeHtmlAttr(description)}" />
    <meta name="twitter:image" content="${escapeHtmlAttr(image)}" />
  </head>
  <body>
    <main>
      <h1>${escapeHtmlAttr(title)}</h1>
      <p>${escapeHtmlAttr(description)}</p>
      <p><a href="${escapeHtmlAttr(canonicalUrl)}">${escapeHtmlAttr(canonicalUrl)}</a></p>
    </main>
  </body>
</html>`;
}

export const SERVER_CLOUDINARY_OG_TRANSFORM = 'c_fill,w_1200,h_630,g_auto,q_80,f_jpg';

export function resolveAbsoluteServerImageUrl(
  rawUrl: unknown,
  origin: string
): { url: string; isDefault: boolean; width?: number; height?: number; type?: string } {
  const cleanOrigin = origin.replace(/\/$/, '');
  const str = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!str || /^data:/i.test(str)) {
    return {
      url: `${cleanOrigin}${SERVER_DEFAULT_OG_IMAGE_PATH}`,
      isDefault: true,
      width: 1200,
      height: 630,
      type: 'image/jpeg',
    };
  }
  if (/^https?:\/\//i.test(str)) {
    const optimized = optimizeServerCloudinaryOgUrl(str);
    const isOgTransformed =
      optimized !== str || optimized.includes(`/${SERVER_CLOUDINARY_OG_TRANSFORM}/`);
    return isOgTransformed
      ? { url: optimized, isDefault: false, width: 1200, height: 630, type: 'image/jpeg' }
      : { url: optimized, isDefault: false };
  }
  const isDefault = str === SERVER_DEFAULT_OG_IMAGE_PATH;
  return {
    url: `${cleanOrigin}${str.startsWith('/') ? str : `/${str}`}`,
    isDefault,
    ...(isDefault ? { width: 1200, height: 630, type: 'image/jpeg' } : {}),
  };
}

function sanitizeJsonLdScriptContent(obj: Record<string, unknown>): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

const SERVER_CLOUDINARY_UPLOAD_RE =
  /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.*)$/i;
const SERVER_CLOUDINARY_TRANSFORM_RE =
  /^(?:[^/]*,[^/]*\/|(?:w|h|c|f|q|g|ar|dpr|e|t|fl|bo|b|co|l|u|o|r|x|y|z|a)_[^/]+\/)/i;
const DEFAULT_PRECONNECTED_ORIGINS = new Set([
  'https://res.cloudinary.com',
  'https://fonts.googleapis.com',
  'https://fonts.gstatic.com',
]);

export function optimizeServerCloudinaryUrl(url: string, width: number): string {
  const trimmed = url.trim();
  const safeWidth = Math.max(160, Math.min(2400, Math.round(width)));
  const match = SERVER_CLOUDINARY_UPLOAD_RE.exec(trimmed);
  if (!match) return trimmed;
  const [, prefix, rest] = match;
  if (!rest || SERVER_CLOUDINARY_TRANSFORM_RE.test(rest)) {
    return trimmed;
  }
  return `${prefix}f_auto,q_auto,c_limit,w_${safeWidth}/${rest}`;
}

export function optimizeServerCloudinaryOgUrl(url: string): string {
  const trimmed = url.trim();
  const match = SERVER_CLOUDINARY_UPLOAD_RE.exec(trimmed);
  if (!match) return trimmed;
  const [, prefix, rest] = match;
  if (!rest || SERVER_CLOUDINARY_TRANSFORM_RE.test(rest)) {
    return trimmed;
  }
  return `${prefix}${SERVER_CLOUDINARY_OG_TRANSFORM}/${rest}`;
}

export function buildHeroPreloadImageHint(
  rawImageUrl: string | null | undefined,
  sizesAttr: string,
  pageOrigin: string
): HtmlPreloadImageHint | null {
  const trimmed = typeof rawImageUrl === 'string' ? rawImageUrl.trim() : '';
  if (!trimmed || /^data:/i.test(trimmed) || /^\/\//.test(trimmed)) return null;

  if (trimmed.startsWith('/')) {
    return { href: trimmed };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;

  const cldMatch = SERVER_CLOUDINARY_UPLOAD_RE.exec(trimmed);
  if (cldMatch && cldMatch[2] && !SERVER_CLOUDINARY_TRANSFORM_RE.test(cldMatch[2])) {
    const widths = [480, 640, 768, 960, 1200];
    return {
      href: optimizeServerCloudinaryUrl(trimmed, 768),
      imageSrcSet: widths.map((w) => `${optimizeServerCloudinaryUrl(trimmed, w)} ${w}w`).join(', '),
      imageSizes: sizesAttr,
      referrerPolicy: 'no-referrer',
    };
  }

  const cleanPageOrigin = pageOrigin.replace(/\/$/, '');
  const needsPreconnect =
    parsed.origin !== cleanPageOrigin && !DEFAULT_PRECONNECTED_ORIGINS.has(parsed.origin);

  return {
    href: trimmed,
    ...(needsPreconnect ? { preconnectOrigin: parsed.origin } : {}),
    referrerPolicy: 'no-referrer',
  };
}

function formatServerWibDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
  return `${formatted} WIB`;
}

function getServerOriginLabel(origin: string | undefined): string {
  switch (origin) {
    case 'ORGANIZATION':
      return 'Rilis Organisasi';
    case 'PARTNER':
      return 'Konten Mitra';
    default:
      return 'Liputan Redaksi';
  }
}

const SERVER_TITLE_STOPWORDS = new Set([
  'dan',
  'atau',
  'di',
  'ke',
  'dari',
  'yang',
  'untuk',
  'pada',
  'dengan',
  'kepada',
  'oleh',
  'dalam',
  'saat',
  'tentang',
  'sebagai',
  'bagi',
  'serta',
]);

export function formatSeoTitleServer(
  rawTitle: string,
  siteName: string,
  maxLength: number = 60
): string {
  const cleanSite = (siteName || 'PRABU SAKTI').trim();
  const cleanTitle = (rawTitle || cleanSite).replace(/\s+/g, ' ').trim();
  if (!cleanTitle) return cleanSite;

  const hasBrand = cleanTitle.toLowerCase().includes(cleanSite.toLowerCase());
  const withSuffix = hasBrand ? cleanTitle : `${cleanTitle} — ${cleanSite}`;
  if (withSuffix.length <= maxLength) {
    return withSuffix;
  }
  if (cleanTitle.length <= maxLength) {
    return cleanTitle;
  }

  const slice = cleanTitle.slice(0, maxLength + 1);
  const lastSpace = slice.lastIndexOf(' ');
  const candidate =
    lastSpace >= Math.floor(maxLength * 0.5)
      ? slice.slice(0, lastSpace)
      : cleanTitle.slice(0, maxLength);
  const words = candidate.replace(/[,:;.\-–—]+$/g, '').trim().split(/\s+/);
  while (words.length > 3 && SERVER_TITLE_STOPWORDS.has(words[words.length - 1].toLowerCase())) {
    words.pop();
  }
  return words.join(' ').replace(/[,:;.\-–—]+$/g, '').trim() || cleanTitle.slice(0, maxLength).trim();
}

interface SsrCategoryLink {
  slug: string;
  name: string;
}

function normalizeSsrCategories(raw: unknown): SsrCategoryLink[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SsrCategoryLink[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const slug = String((item as Record<string, unknown>).slug ?? '').trim();
    const name = String((item as Record<string, unknown>).name ?? '').trim();
    if (!slug || !name || seen.has(slug)) continue;
    seen.add(slug);
    out.push({ slug, name });
    if (out.length >= 10) break;
  }
  return out;
}

function buildSsrHeaderHtml(tagline: string, categories: SsrCategoryLink[]): string {
  const navItems = categories
    .slice(0, 6)
    .map(
      (cat) =>
        `<a href="/kategori/${escapeHtmlAttr(encodeURIComponent(cat.slug))}" class="px-2.5 py-1.5 text-sm text-white/90 hover:text-white whitespace-nowrap">${escapeHtmlAttr(cat.name)}</a>`
    )
    .join('');

  return `<div class="bg-[#F4F5F7] border-b border-slate-200 text-xs text-[#475569]"><div class="max-w-7xl mx-auto prabu-safe-x py-2 flex items-center justify-between gap-4"><p class="truncate">${escapeHtmlAttr(tagline)}</p></div></div><header class="sticky top-0 z-40 bg-[#081B3A] text-white border-b border-[#C8A45D]/40"><div class="max-w-7xl mx-auto prabu-safe-x h-16 flex items-center justify-between gap-4"><a href="/" aria-label="Beranda PRABU SAKTI" class="inline-flex items-center gap-2.5 shrink-0"><span class="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#081B3A] ring-1 ring-[#C8A45D]/60 overflow-hidden shrink-0"><picture><source type="image/webp" srcset="/assets/prabu-logo-72.webp 1x, /assets/prabu-logo-72.webp 2x" /><img src="/assets/prabu-logo-72.png" alt="Logo Lencana PRABU SAKTI" class="h-9 w-9 rounded-full object-contain bg-[#081B3A]" width="36" height="36" decoding="async" /></picture></span><span class="font-editorial text-lg sm:text-xl font-bold tracking-wide text-white whitespace-nowrap">PRABU SAKTI</span></a><nav aria-label="Navigasi rubrik utama" class="hidden md:flex items-center gap-1"><a href="/" class="px-2.5 py-1.5 text-sm font-medium text-white whitespace-nowrap">Beranda</a>${navItems}<a href="/sosial" class="px-2.5 py-1.5 text-sm font-medium text-[#FEF3C7] whitespace-nowrap">Peduli</a></nav></div></header>`;
}

function buildSsrFooterHtml(siteName: string, categories: SsrCategoryLink[]): string {
  const catLinks = categories
    .slice(0, 6)
    .map(
      (cat) =>
        `<li><a href="/kategori/${escapeHtmlAttr(encodeURIComponent(cat.slug))}" class="hover:text-white">${escapeHtmlAttr(cat.name)}</a></li>`
    )
    .join('');

  return `<footer class="bg-[#081B3A] text-white/85 border-t-4 border-[#C8A45D] mt-auto"><div class="max-w-7xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-2 sm:grid-cols-4 gap-6 text-xs"><div><p class="font-editorial text-base font-bold text-white mb-2">${escapeHtmlAttr(siteName)}</p><p class="text-white/75">Media berita digital independen dan publikasi aksi sosial PRABU SAKTI PEDULI.</p></div><div><h2 class="font-semibold text-white uppercase tracking-wider mb-2">Rubrik Berita</h2><ul class="space-y-1.5">${catLinks}</ul></div><div><h2 class="font-semibold text-white uppercase tracking-wider mb-2">Redaksi</h2><ul class="space-y-1.5"><li><a href="/sosial">PRABU SAKTI PEDULI</a></li><li><a href="/tentang-kami">Tentang Kami</a></li><li><a href="/redaksi">Susunan Redaksi</a></li><li><a href="/kontak">Kontak Redaksi</a></li></ul></div><div><h2 class="font-semibold text-white uppercase tracking-wider mb-2">Kebijakan</h2><ul class="space-y-1.5"><li><a href="/pedoman-pemberitaan">Pedoman Media Siber</a></li><li><a href="/kebijakan-koreksi">Kebijakan Koreksi</a></li><li><a href="/kebijakan-privasi">Kebijakan Privasi</a></li><li><a href="/disclaimer">Disclaimer</a></li><li><a href="/sitemap.xml">Sitemap</a></li></ul></div></div></footer>`;
}

export function buildHomeSsrShellHtml(options: {
  siteName?: string;
  tagline: string;
  breakingEnabled: boolean;
  hero: BootstrapArticleLike;
  articles?: BootstrapArticleLike[];
  categories?: SsrCategoryLink[];
  preloadImage: HtmlPreloadImageHint | null;
}): string {
  const { tagline, breakingEnabled, hero, preloadImage } = options;
  const siteName = String(options.siteName ?? BOOTSTRAP_DEFAULT_SITE_SETTING.siteName).trim();
  const categories = options.categories ?? [];
  const slug = String(hero.slug ?? '').trim();
  const title = String(hero.title ?? '').trim();
  if (!slug || !title) return '';

  const excerpt = String(hero.excerpt ?? '').trim();
  const categoryName = String(hero.categoryName ?? 'Berita').trim();
  const categorySlug = String(hero.categorySlug ?? 'nasional').trim();
  const authorName = String(hero.authorName ?? 'Redaksi PRABU SAKTI').trim();
  const authorSlug = String(hero.authorSlug ?? 'redaksi').trim();
  const originLabel = getServerOriginLabel(
    typeof hero.contentOrigin === 'string' ? hero.contentOrigin : undefined
  );
  const pubDate = formatServerWibDate(String(hero.publishedAt ?? hero.createdAt ?? ''));
  const readingMinutes = Math.max(1, Number(hero.readingTimeMinutes ?? 1) || 1);
  const imageAlt = String(hero.featuredImageAlt ?? title).trim();
  const articleHref = `/berita/${encodeURIComponent(slug)}`;

  const imageBlock = preloadImage?.href
    ? `<img src="${escapeHtmlAttr(preloadImage.href)}"${preloadImage.imageSrcSet ? ` srcset="${escapeHtmlAttr(preloadImage.imageSrcSet)}"` : ''}${preloadImage.imageSizes ? ` sizes="${escapeHtmlAttr(preloadImage.imageSizes)}"` : ''} alt="${escapeHtmlAttr(imageAlt)}" width="1200" height="675" referrerpolicy="no-referrer" loading="eager" fetchpriority="high" decoding="async" class="w-full h-full object-cover" />`
    : `<div class="w-full h-full bg-gradient-to-br from-[#081B3A] via-[#0F2B57] to-[#172033]"></div>`;

  const tickerBlock = breakingEnabled
    ? `<section aria-label="Ticker berita terbaru" class="bg-[#B52335] text-white border-b border-[#081B3A]/20"><div class="max-w-7xl mx-auto px-4 sm:px-6 h-12 flex items-center gap-3"><span class="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider bg-[#081B3A] text-white px-2.5 py-1 rounded shrink-0">${hero.isBreaking ? 'Breaking' : 'Terkini'}</span><div class="flex-1 min-w-0 overflow-hidden"><a href="${escapeHtmlAttr(articleHref)}" class="inline-flex items-center gap-2 text-sm font-medium text-white whitespace-nowrap px-3 py-2 min-h-[44px]"><span class="text-[11px] font-mono-tabular uppercase tracking-wider text-[#FEF3C7] font-semibold">${escapeHtmlAttr(hero.isBreaking ? 'Breaking' : categoryName)}</span><span>${escapeHtmlAttr(title)}</span></a></div></div></section>`
    : '';

  const listArticles = (options.articles ?? [])
    .filter((a) => String(a.slug ?? '').trim() && String(a.title ?? '').trim())
    .slice(0, 12);

  const latestListHtml = listArticles
    .map((art) => {
      const aSlug = String(art.slug ?? '').trim();
      const aTitle = String(art.title ?? '').trim();
      const aExcerpt = String(art.excerpt ?? '').trim();
      const aCat = String(art.categoryName ?? 'Berita').trim();
      const aCatSlug = String(art.categorySlug ?? 'nasional').trim();
      const aAuthor = String(art.authorName ?? 'Redaksi PRABU SAKTI').trim();
      const aAuthorSlug = String(art.authorSlug ?? 'redaksi').trim();
      return `<article class="py-4 border-b border-slate-200"><div class="text-xs text-[#475569] mb-1"><a href="/kategori/${escapeHtmlAttr(encodeURIComponent(aCatSlug))}" class="font-semibold uppercase tracking-wider text-[#081B3A]">${escapeHtmlAttr(aCat)}</a></div><h3 class="font-editorial text-lg font-bold text-[#172033] mb-1"><a href="/berita/${escapeHtmlAttr(encodeURIComponent(aSlug))}">${escapeHtmlAttr(aTitle)}</a></h3>${aExcerpt ? `<p class="text-sm text-[#475569] mb-1">${escapeHtmlAttr(aExcerpt)}</p>` : ''}<div class="text-xs text-[#475569]"><a href="/penulis/${escapeHtmlAttr(encodeURIComponent(aAuthorSlug))}">${escapeHtmlAttr(aAuthor)}</a></div></article>`;
    })
    .join('');

  const categoryAsideHtml =
    categories.length > 0
      ? `<aside class="lg:col-span-4 space-y-6"><div class="border border-slate-200 rounded-md p-5 bg-white"><h2 class="font-editorial text-lg font-bold text-[#081B3A] pb-3 mb-3 border-b border-slate-200">Rubrik Kategori</h2><ul class="divide-y divide-slate-100">${categories.map((cat) => `<li><a href="/kategori/${escapeHtmlAttr(encodeURIComponent(cat.slug))}" class="py-2 block text-sm font-medium text-[#172033]">${escapeHtmlAttr(cat.name)}</a></li>`).join('')}</ul></div></aside>`
      : '';

  const latestSectionHtml =
    latestListHtml || categoryAsideHtml
      ? `<section class="max-w-7xl mx-auto px-4 sm:px-6 py-8"><div class="grid grid-cols-1 lg:grid-cols-12 gap-10"><div class="lg:col-span-8"><div class="flex items-center justify-between pb-3 mb-4 border-b border-[#081B3A]"><h2 class="font-editorial text-2xl font-bold text-[#081B3A]">Berita Terbaru</h2><a href="/pencarian" class="text-xs font-semibold text-[#081B3A]">Arsip &amp; Pencarian</a></div>${latestListHtml}</div>${categoryAsideHtml}</div></section>`
      : '';

  return `<div class="min-h-dvh flex flex-col bg-white text-[#172033]">${buildSsrHeaderHtml(tagline, categories)}<main id="main-content" class="flex-1">${tickerBlock}<section class="max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-10 border-b border-slate-200"><div class="flex flex-wrap items-baseline justify-between gap-2 pb-3 mb-6 border-b border-slate-200"><h1 class="font-editorial text-lg sm:text-xl font-bold tracking-tight text-[#081B3A]">${escapeHtmlAttr(siteName)} — Portal Berita &amp; Aksi Sosial</h1><span class="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-[#B52335]">Edisi Utama</span></div><div class="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch"><div class="lg:col-span-7"><a href="${escapeHtmlAttr(articleHref)}" class="block group"><div class="aspect-[16/9] rounded-md border border-slate-200 overflow-hidden bg-slate-100">${imageBlock}</div></a></div><div class="lg:col-span-5 flex flex-col justify-center"><div class="flex flex-wrap items-center gap-2 text-xs text-[#475569] mb-3"><span class="font-semibold uppercase tracking-wider text-[#B52335]">Berita Utama</span><span aria-hidden="true">·</span><a href="/kategori/${escapeHtmlAttr(encodeURIComponent(categorySlug))}" class="font-semibold text-[#081B3A]">${escapeHtmlAttr(categoryName)}</a><span aria-hidden="true">·</span><span>${escapeHtmlAttr(originLabel)}</span></div><h2 class="font-editorial text-2xl sm:text-3xl lg:text-[2.25rem] font-bold leading-tight text-[#081B3A] text-balance mb-4"><a href="${escapeHtmlAttr(articleHref)}">${escapeHtmlAttr(title)}</a></h2>${excerpt ? `<p class="text-base text-[#172033]/85 leading-relaxed mb-5">${escapeHtmlAttr(excerpt)}</p>` : ''}<div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#475569] pt-4 border-t border-slate-200"><a href="/penulis/${escapeHtmlAttr(encodeURIComponent(authorSlug))}" class="font-medium text-[#172033]">${escapeHtmlAttr(authorName)}</a>${pubDate ? `<span aria-hidden="true">·</span><time class="font-mono-tabular">${escapeHtmlAttr(pubDate)}</time>` : ''}<span aria-hidden="true">·</span><span>${readingMinutes} menit baca</span></div></div></div></section>${latestSectionHtml}</main>${buildSsrFooterHtml(siteName, categories)}</div>`;
}

export function buildArticleSsrShellHtml(options: {
  siteName?: string;
  tagline: string;
  article: BootstrapArticleLike;
  relatedArticles?: BootstrapArticleLike[];
  categories?: SsrCategoryLink[];
  preloadImage: HtmlPreloadImageHint | null;
}): string {
  const { tagline, article, preloadImage } = options;
  const siteName = String(options.siteName ?? BOOTSTRAP_DEFAULT_SITE_SETTING.siteName).trim();
  const categories = options.categories ?? [];
  const slug = String(article.slug ?? '').trim();
  const title = String(article.title ?? '').trim();
  if (!slug || !title) return '';

  const subtitle = String(article.subtitle ?? '').trim();
  const excerpt = String(article.excerpt ?? '').trim();
  const categoryName = String(article.categoryName ?? 'Berita').trim();
  const categorySlug = String(article.categorySlug ?? 'nasional').trim();
  const authorName = String(article.authorName ?? 'Redaksi PRABU SAKTI').trim();
  const authorSlug = String(article.authorSlug ?? 'redaksi').trim();
  const originLabel = getServerOriginLabel(
    typeof article.contentOrigin === 'string' ? article.contentOrigin : undefined
  );
  const pubRaw = String(article.publishedAt ?? article.createdAt ?? '');
  const pubDate = formatServerWibDate(pubRaw);
  const readingMinutes = Math.max(1, Number(article.readingTimeMinutes ?? 1) || 1);
  const imageAlt = String(article.featuredImageAlt ?? title).trim();
  const imageCaption = String(article.featuredImageCaption ?? '').trim();

  const figureBlock = preloadImage?.href
    ? `<figure class="mb-6"><div class="aspect-[16/9] rounded-md border border-slate-200 overflow-hidden bg-slate-100"><img src="${escapeHtmlAttr(preloadImage.href)}"${preloadImage.imageSrcSet ? ` srcset="${escapeHtmlAttr(preloadImage.imageSrcSet)}"` : ''}${preloadImage.imageSizes ? ` sizes="${escapeHtmlAttr(preloadImage.imageSizes)}"` : ''} alt="${escapeHtmlAttr(imageAlt)}" width="1200" height="675" referrerpolicy="no-referrer" loading="eager" fetchpriority="high" decoding="async" class="w-full h-full object-cover" /></div>${imageCaption ? `<figcaption class="text-xs text-[#475569] mt-2">${escapeHtmlAttr(imageCaption)}</figcaption>` : ''}</figure>`
    : '';

  const related = (options.relatedArticles ?? [])
    .filter((a) => String(a.slug ?? '').trim().toLowerCase() !== slug.toLowerCase())
    .slice(0, 6);

  const relatedAsideHtml =
    related.length > 0 || categories.length > 0
      ? `<aside class="lg:col-span-4 space-y-6">${related.length > 0 ? `<div class="bg-[#F4F5F7] border border-slate-200 rounded-md p-5"><h2 class="font-editorial text-lg font-bold text-[#081B3A] pb-3 mb-3 border-b border-slate-300">Berita Lainnya</h2><ul class="space-y-3">${related.map((item) => { const rSlug = String(item.slug ?? '').trim(); const rTitle = String(item.title ?? '').trim(); const rCat = String(item.categoryName ?? 'Berita').trim(); return `<li><a href="/berita/${escapeHtmlAttr(encodeURIComponent(rSlug))}" class="text-sm font-semibold text-[#172033] leading-snug block">${escapeHtmlAttr(rTitle)}</a><span class="text-xs text-[#475569]">${escapeHtmlAttr(rCat)}</span></li>`; }).join('')}</ul></div>` : ''}${categories.length > 0 ? `<div class="border border-slate-200 rounded-md p-5 bg-white"><h2 class="font-editorial text-lg font-bold text-[#081B3A] pb-3 mb-3 border-b border-slate-200">Rubrik Kategori</h2><ul class="divide-y divide-slate-100">${categories.map((cat) => `<li><a href="/kategori/${escapeHtmlAttr(encodeURIComponent(cat.slug))}" class="py-1.5 block text-sm text-[#172033]">${escapeHtmlAttr(cat.name)}</a></li>`).join('')}</ul></div>` : ''}</aside>`
      : '';

  return `<div class="min-h-dvh flex flex-col bg-white text-[#172033]">${buildSsrHeaderHtml(tagline, categories)}<main id="main-content" class="flex-1"><article class="max-w-7xl mx-auto px-4 sm:px-6 py-8"><nav aria-label="Breadcrumb" class="text-xs text-[#475569] mb-4"><a href="/">Beranda</a> / <a href="/kategori/${escapeHtmlAttr(encodeURIComponent(categorySlug))}">${escapeHtmlAttr(categoryName)}</a> / <span>${escapeHtmlAttr(title)}</span></nav><div class="grid grid-cols-1 lg:grid-cols-12 gap-10"><div class="lg:col-span-8"><div class="flex flex-wrap items-center gap-2 text-xs text-[#475569] mb-3"><a href="/kategori/${escapeHtmlAttr(encodeURIComponent(categorySlug))}" class="font-semibold uppercase tracking-wider text-[#B52335]">${escapeHtmlAttr(categoryName)}</a><span aria-hidden="true">·</span><span>${escapeHtmlAttr(originLabel)}</span></div><h1 class="font-editorial text-3xl sm:text-4xl font-bold leading-tight text-[#081B3A] text-balance mb-3">${escapeHtmlAttr(title)}</h1>${subtitle ? `<p class="text-lg text-[#475569] leading-relaxed mb-4">${escapeHtmlAttr(subtitle)}</p>` : ''}<div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#475569] py-3 mb-6 border-y border-slate-200"><a href="/penulis/${escapeHtmlAttr(encodeURIComponent(authorSlug))}" class="font-medium text-[#172033]">${escapeHtmlAttr(authorName)}</a>${pubDate ? `<span aria-hidden="true">·</span><time${pubRaw ? ` datetime="${escapeHtmlAttr(pubRaw)}"` : ''} class="font-mono-tabular">${escapeHtmlAttr(pubDate)}</time>` : ''}<span aria-hidden="true">·</span><span>${readingMinutes} menit baca</span></div>${figureBlock}${excerpt ? `<section><h2 class="font-editorial text-xl font-bold text-[#081B3A] mb-2">Ringkasan Berita</h2><p class="text-base text-[#172033] leading-relaxed">${escapeHtmlAttr(excerpt)}</p></section>` : ''}</div>${relatedAsideHtml}</div></article></main>${buildSsrFooterHtml(siteName, categories)}</div>`;
}

export async function buildPagePerformanceHints(
  kind: string,
  slug: string | undefined,
  origin: string
): Promise<HtmlPerformanceHints | undefined> {
  if (kind !== 'home' && kind !== 'article') return undefined;
  try {
    const fullBootstrap = await generatePublicBootstrapData();
    const allArticles = Array.isArray(fullBootstrap.articles)
      ? (fullBootstrap.articles as BootstrapArticleLike[])
      : [];
    const categories = normalizeSsrCategories(fullBootstrap.categories);
    const inlineBootstrap = buildInlineBootstrapPayload(fullBootstrap, {
      focusArticleSlug: kind === 'article' ? slug : undefined,
    });
    const siteSettings = (fullBootstrap.siteSettings ??
      BOOTSTRAP_DEFAULT_SITE_SETTING) as Record<string, unknown>;
    const siteName = String(siteSettings.siteName ?? BOOTSTRAP_DEFAULT_SITE_SETTING.siteName);
    const tagline = String(siteSettings.tagline ?? BOOTSTRAP_DEFAULT_SITE_SETTING.tagline);

    if (kind === 'home') {
      const hero = selectBootstrapHeroArticle(allArticles);
      const sizesAttr = '(min-width: 1280px) 728px, (min-width: 1024px) 58vw, calc(100vw - 2rem)';
      const preloadImage = hero
        ? buildHeroPreloadImageHint(
            typeof hero.featuredImageUrl === 'string' ? hero.featuredImageUrl : undefined,
            sizesAttr,
            origin
          )
        : null;
      const ssrShellHtml = hero
        ? buildHomeSsrShellHtml({
            siteName,
            tagline,
            breakingEnabled: Boolean(siteSettings.breakingBannerEnabled ?? true),
            hero,
            articles: allArticles,
            categories,
            preloadImage,
          })
        : null;

      return { preloadImage, inlineBootstrap, ssrShellHtml };
    }

    const cleanSlug = (slug ?? '').trim().toLowerCase();
    const matched = cleanSlug
      ? allArticles.find((a) => String(a.slug ?? '').toLowerCase() === cleanSlug)
      : undefined;
    const sizesAttr = '(min-width: 1280px) 780px, (min-width: 1024px) 64vw, calc(100vw - 2rem)';
    const preloadImage = matched
      ? buildHeroPreloadImageHint(
          typeof matched.featuredImageUrl === 'string' ? matched.featuredImageUrl : undefined,
          sizesAttr,
          origin
        )
      : null;

    const ssrShellHtml = matched
      ? buildArticleSsrShellHtml({
          siteName,
          tagline,
          article: matched,
          relatedArticles: allArticles,
          categories,
          preloadImage,
        })
      : null;

    return { preloadImage, inlineBootstrap, ssrShellHtml };
  } catch {
    return undefined;
  }
}

export function injectSeoIntoHtml(
  htmlTemplate: string,
  meta: SeoPageMetadata,
  envOverrides?: { gscToken?: string; gaId?: string },
  perfHints?: HtmlPerformanceHints
): string {
  let nextHtml = htmlTemplate
    .replace(/<title>[\s\S]*?<\/title>\s*/gi, '')
    .replace(/<meta\b[^>]*\bname=["'](?:description|robots)["'][^>]*\/?>\s*/gi, '')
    .replace(/<link\b[^>]*\brel=["']canonical["'][^>]*\/?>\s*/gi, '')
    .replace(/<meta\b[^>]*\bproperty=["']og:[^"']+["'][^>]*\/?>\s*/gi, '')
    .replace(/<meta\b[^>]*\bname=["']twitter:[^"']+["'][^>]*\/?>\s*/gi, '')
    .replace(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/gi, '')
    .replace(/<script\b[^>]*\bid=["']__PRABU_BOOTSTRAP__["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');

  const rawGsc = (
    envOverrides?.gscToken ??
    process.env.VITE_GOOGLE_SITE_VERIFICATION ??
    process.env.GOOGLE_SITE_VERIFICATION ??
    ''
  ).trim();
  const validGsc = /^[a-zA-Z0-9_-]{10,120}$/.test(rawGsc) ? rawGsc : '';

  const rawGa = (
    envOverrides?.gaId ??
    process.env.VITE_GA_ID ??
    process.env.GA_ID ??
    ''
  ).trim();
  const validGa = /^(G|GT|AW|DC)-[A-Z0-9_-]{4,24}$/i.test(rawGa) ? rawGa : '';

  if (validGsc) {
    nextHtml = nextHtml.replace(
      /<meta\b[^>]*\bname=["']google-site-verification["'][^>]*\/?>\s*/gi,
      ''
    );
  }

  const earlyHeadLines: string[] = [
    `    <title>${escapeHtmlAttr(meta.title)}</title>`,
    `    <meta name="description" content="${escapeHtmlAttr(meta.description)}" />`,
    `    <meta name="robots" content="${meta.noindex ? 'noindex, nofollow' : 'index, follow'}" />`,
    `    <link rel="canonical" href="${escapeHtmlAttr(meta.canonicalUrl)}" />`,
    `    <meta property="og:title" content="${escapeHtmlAttr(meta.title)}" />`,
    `    <meta property="og:description" content="${escapeHtmlAttr(meta.description)}" />`,
    `    <meta property="og:type" content="${meta.ogType}" />`,
    `    <meta property="og:locale" content="id_ID" />`,
    `    <meta property="og:site_name" content="PRABU SAKTI" />`,
    `    <meta property="og:url" content="${escapeHtmlAttr(meta.canonicalUrl)}" />`,
    `    <meta property="og:image" content="${escapeHtmlAttr(meta.ogImage)}" />`,
  ];

  if (meta.ogImage.startsWith('https://')) {
    earlyHeadLines.push(
      `    <meta property="og:image:secure_url" content="${escapeHtmlAttr(meta.ogImage)}" />`
    );
  }
  if (meta.ogImageType) {
    earlyHeadLines.push(
      `    <meta property="og:image:type" content="${escapeHtmlAttr(meta.ogImageType)}" />`
    );
  }
  if (meta.ogImageWidth && meta.ogImageHeight) {
    earlyHeadLines.push(
      `    <meta property="og:image:width" content="${meta.ogImageWidth}" />`,
      `    <meta property="og:image:height" content="${meta.ogImageHeight}" />`
    );
  }

  earlyHeadLines.push(
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:title" content="${escapeHtmlAttr(meta.title)}" />`,
    `    <meta name="twitter:description" content="${escapeHtmlAttr(meta.description)}" />`,
    `    <meta name="twitter:image" content="${escapeHtmlAttr(meta.ogImage)}" />`
  );

  if (validGsc) {
    earlyHeadLines.push(
      `    <meta name="google-site-verification" content="${escapeHtmlAttr(validGsc)}" />`
    );
  }

  const lateHeadLines: string[] = [];

  if (validGa && !nextHtml.includes('https://www.googletagmanager.com/gtag/js')) {
    lateHeadLines.push(
      `    <script async src="https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(validGa)}"></script>`
    );
  }

  if (perfHints?.preloadImage?.preconnectOrigin) {
    const preconnectHref = perfHints.preloadImage.preconnectOrigin;
    if (!nextHtml.includes(`href="${preconnectHref}"`)) {
      earlyHeadLines.push(
        `    <link rel="preconnect" href="${escapeHtmlAttr(preconnectHref)}" />`
      );
    }
  }

  if (perfHints?.preloadImage?.href) {
    const preload = perfHints.preloadImage;
    earlyHeadLines.push(
      `    <link rel="preload" as="image" fetchpriority="high" href="${escapeHtmlAttr(preload.href)}"${preload.imageSrcSet ? ` imagesrcset="${escapeHtmlAttr(preload.imageSrcSet)}"` : ''}${preload.imageSizes ? ` imagesizes="${escapeHtmlAttr(preload.imageSizes)}"` : ''}${preload.referrerPolicy ? ` referrerpolicy="${preload.referrerPolicy}"` : ''} />`
    );
  }

  if (!meta.noindex && meta.jsonLd.length > 0) {
    for (const item of meta.jsonLd) {
      lateHeadLines.push(
        `    <script type="application/ld+json" data-prabu-jsonld="true">${sanitizeJsonLdScriptContent(item)}</script>`
      );
    }
  }

  if (perfHints?.inlineBootstrap) {
    lateHeadLines.push(
      `    <script id="__PRABU_BOOTSTRAP__" type="application/json">${sanitizeJsonLdScriptContent(perfHints.inlineBootstrap)}</script>`
    );
  }

  let outputHtml = nextHtml;
  const earlyBlock = earlyHeadLines.join('\n');
  if (/<meta\b[^>]*charset=["'][^"']+["'][^>]*\/?>/i.test(outputHtml)) {
    outputHtml = outputHtml.replace(
      /(<meta\b[^>]*charset=["'][^"']+["'][^>]*\/?>)/i,
      (match) => `${match}\n${earlyBlock}`
    );
  } else if (/<head[^>]*>/i.test(outputHtml)) {
    outputHtml = outputHtml.replace(/(<head[^>]*>)/i, (match) => `${match}\n${earlyBlock}`);
  } else {
    outputHtml = `${earlyBlock}\n${outputHtml}`;
  }

  if (lateHeadLines.length > 0) {
    const lateBlock = `${lateHeadLines.join('\n')}\n  </head>`;
    outputHtml = /<\/head>/i.test(outputHtml)
      ? outputHtml.replace(/<\/head>/i, () => lateBlock)
      : `${outputHtml}\n${lateHeadLines.join('\n')}`;
  }

  if (perfHints?.ssrShellHtml) {
    outputHtml = outputHtml.replace(
      /<div\s+id=["']root["']\s*><\/div>/i,
      () => `<div id="root">${perfHints.ssrShellHtml}</div>`
    );
  }

  return outputHtml;
}

const SITE_META_CACHE_TTL_MS = 1_800_000;
let cachedSiteMetaSummary: {
  expiresAt: number;
  siteName: string;
  tagline: string;
  description: string;
} | null = null;
let inflightSiteMetaSummary: Promise<{
  siteName: string;
  tagline: string;
  description: string;
}> | null = null;

export async function getSiteMetaSummaryServer(saToken?: string | null): Promise<{
  siteName: string;
  tagline: string;
  description: string;
}> {
  const now = Date.now();
  if (cachedSiteMetaSummary && cachedSiteMetaSummary.expiresAt > now) {
    return cachedSiteMetaSummary;
  }
  if (inflightSiteMetaSummary) {
    return inflightSiteMetaSummary;
  }

  const work = (async () => {
    const res = await queryFirestorePublicStrict(
      {
        from: [{ collectionId: 'siteSettings' }],
        select: {
          fields: ['siteName', 'tagline', 'description'].map((fieldPath) => ({ fieldPath })),
        },
        limit: 5,
      },
      2500,
      saToken
    );
    const match = res.ok
      ? res.docs.find((d) => d.id === 'global') ?? res.docs[0]
      : undefined;
    const summary = {
      expiresAt: Date.now() + SITE_META_CACHE_TTL_MS,
      siteName: String(match?.data?.siteName ?? BOOTSTRAP_DEFAULT_SITE_SETTING.siteName),
      tagline: String(match?.data?.tagline ?? BOOTSTRAP_DEFAULT_SITE_SETTING.tagline),
      description: String(match?.data?.description ?? BOOTSTRAP_DEFAULT_SITE_SETTING.description),
    };
    cachedSiteMetaSummary = summary;
    return summary;
  })();

  inflightSiteMetaSummary = work;
  try {
    return await work;
  } finally {
    if (inflightSiteMetaSummary === work) {
      inflightSiteMetaSummary = null;
    }
  }
}

export function buildNotFoundSeoMeta(cleanOrigin: string, siteName: string): SeoPageMetadata {
  return {
    title: `Halaman Tidak Ditemukan — ${siteName}`,
    description: 'Halaman yang Anda cari tidak tersedia atau belum dipublikasikan di portal PRABU SAKTI.',
    canonicalUrl: `${cleanOrigin}/404`,
    ogType: 'website',
    ogImage: `${cleanOrigin}${SERVER_DEFAULT_OG_IMAGE_PATH}`,
    ogImageWidth: 1200,
    ogImageHeight: 630,
    noindex: true,
    jsonLd: [],
  };
}

let cachedBuiltHtmlTemplate: string | null = null;

export async function loadBuiltSpaHtmlTemplate(origin: string): Promise<string> {
  if (cachedBuiltHtmlTemplate) {
    return cachedBuiltHtmlTemplate;
  }

  const candidatePaths = [
    path.resolve(process.cwd(), 'dist', 'app.html'),
    path.resolve(process.cwd(), 'dist', 'index.html'),
    path.resolve(process.cwd(), 'index.html'),
  ];

  for (const filePath of candidatePaths) {
    try {
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf8');
        if (content.includes('</head>')) {
          if (filePath.includes(`${path.sep}dist${path.sep}`)) {
            cachedBuiltHtmlTemplate = content;
          }
          return content;
        }
      }
    } catch {
      // Try next candidate
    }
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const cleanOrigin = origin.replace(/\/$/, '');
    for (const fallbackPath of ['/app.html', '/index.html']) {
      const res = await fetch(`${cleanOrigin}${fallbackPath}`, {
        signal: controller.signal,
      });
      if (res.ok) {
        const content = await res.text();
        if (content.includes('</head>')) {
          clearTimeout(timer);
          cachedBuiltHtmlTemplate = content;
          return content;
        }
      }
    }
    clearTimeout(timer);
  } catch {
    // Minimal safe HTML fallback
  }

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>PRABU SAKTI — Portal Berita &amp; Aksi Sosial</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`;
}

export async function checkServerHealth(options?: {
  shallow?: boolean;
  probeFn?: () => Promise<boolean>;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const timestamp = new Date().toISOString();
  if (options?.shallow) {
    return {
      status: 200,
      body: {
        ok: true,
        service: 'prabu-sakti',
        mode: 'shallow',
        timestamp,
      },
    };
  }

  const start = Date.now();
  let firestoreOk = false;

  if (options?.probeFn) {
    try {
      firestoreOk = await options.probeFn();
    } catch {
      firestoreOk = false;
    }
  } else {
    try {
      const saToken = await getOptionalServiceAccountAccessToken();
      const res = await queryFirestorePublicStrict(
        {
          from: [{ collectionId: 'siteSettings' }],
          select: { fields: [{ fieldPath: 'siteName' }] },
          limit: 1,
        },
        3500,
        saToken
      );
      firestoreOk = res.ok;
    } catch {
      firestoreOk = false;
    }
  }

  const latencyMs = Math.max(0, Date.now() - start);
  return {
    status: firestoreOk ? 200 : 503,
    body: {
      ok: firestoreOk,
      service: 'prabu-sakti',
      mode: 'deep',
      checks: {
        firestore: firestoreOk ? 'ok' : 'unavailable',
      },
      latencyMs,
      timestamp,
    },
  };
}
