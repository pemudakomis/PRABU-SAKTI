import type { ContentOrigin } from '../types/editorial';

export function normalizeSlug(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function stripHtmlTags(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

const MANAGER_PLACEHOLDER_RE = /\[ISI\s+OLEH\s+PENGELOLA\b/i;

export function isManagerPlaceholderText(value?: string | null): boolean {
  if (!value) return false;
  return MANAGER_PLACEHOLDER_RE.test(value);
}

export function stripManagerPlaceholderHtml(html: string): string {
  if (!html || !MANAGER_PLACEHOLDER_RE.test(html)) return html;
  return html
    .replace(/<(p|li|div|blockquote)\b[^>]*>[\s\S]*?<\/\1>/gi, (block) =>
      MANAGER_PLACEHOLDER_RE.test(block) ? '' : block
    )
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function estimateReadingTimeMinutes(htmlOrText: string): number {
  const plainText = stripHtmlTags(htmlOrText);
  if (!plainText) return 1;
  const wordCount = plainText.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(wordCount / 200));
}

export function isBreakingActive(
  article: { isBreaking: boolean; breakingUntil?: string | Date | null },
  now: Date = new Date()
): boolean {
  if (!article.isBreaking) return false;
  if (!article.breakingUntil) return true;
  const expiry =
    article.breakingUntil instanceof Date
      ? article.breakingUntil
      : new Date(article.breakingUntil);
  if (Number.isNaN(expiry.getTime())) return false;
  return expiry.getTime() > now.getTime();
}

export function selectTickerArticles<
  T extends { id: string; isBreaking: boolean; breakingUntil?: string | Date | null }
>(articles: T[], options?: { maxItems?: number; now?: Date }): T[] {
  const maxItems = options?.maxItems ?? 8;
  const now = options?.now ?? new Date();
  if (!articles.length || maxItems <= 0) return [];

  const breaking: T[] = [];
  const regular: T[] = [];
  const seenIds = new Set<string>();

  for (const article of articles) {
    if (seenIds.has(article.id)) continue;
    seenIds.add(article.id);
    if (isBreakingActive(article, now)) {
      breaking.push(article);
    } else {
      regular.push(article);
    }
  }

  return [...breaking, ...regular].slice(0, maxItems);
}

export function buildTickerTrackItems<T>(items: T[], minItemsPerHalf: number = 4): T[] {
  if (!items.length) return [];
  const safeMin = Math.max(1, Math.floor(minItemsPerHalf));
  if (items.length >= safeMin) return items;
  const repeated: T[] = [];
  while (repeated.length < safeMin) {
    repeated.push(...items);
  }
  return repeated;
}

export function getTickerSpeedPxPerSecond(viewportWidth: number): number {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return 52;
  if (viewportWidth < 640) return 42;
  if (viewportWidth < 1024) return 50;
  return 58;
}

export function computeTickerDurationSeconds(
  trackWidthPx: number,
  viewportWidth: number
): number {
  if (!Number.isFinite(trackWidthPx) || trackWidthPx <= 0) return 60;
  const speed = getTickerSpeedPxPerSecond(viewportWidth);
  const rawSeconds = trackWidthPx / speed;
  const clamped = Math.min(180, Math.max(18, rawSeconds));
  return Math.round(clamped * 10) / 10;
}

export function formatWibDate(
  dateInput: Date | string | null | undefined,
  options?: { includeTime?: boolean; short?: boolean }
): string {
  if (!dateInput) return '-';
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '-';

  if (options?.short) {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(date);
  }

  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: options?.includeTime ? undefined : 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...(options?.includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(date);

  return options?.includeTime ? `${formatted} WIB` : formatted;
}

export function getWibDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getContentOriginLabel(origin: ContentOrigin): string {
  switch (origin) {
    case 'ORGANIZATION':
      return 'Rilis Organisasi';
    case 'PARTNER':
      return 'Konten Mitra';
    default:
      return 'Liputan Redaksi';
  }
}

export function isSafeHttpUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/')) return !url.startsWith('//');
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidCanonicalUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.length > 500 || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeEditorImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.toLowerCase().startsWith('data:')) {
    return isValidImageReferenceClient(trimmed);
  }
  return isSafeHttpUrl(trimmed);
}

const TRAILING_STOPWORDS = new Set([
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

export function formatSeoTitle(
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
  const candidate = lastSpace >= Math.floor(maxLength * 0.5) ? slice.slice(0, lastSpace) : cleanTitle.slice(0, maxLength);
  const words = candidate.replace(/[,:;.\-–—]+$/g, '').trim().split(/\s+/);
  while (words.length > 3 && TRAILING_STOPWORDS.has(words[words.length - 1].toLowerCase())) {
    words.pop();
  }
  return words.join(' ').replace(/[,:;.\-–—]+$/g, '').trim() || cleanTitle.slice(0, maxLength).trim();
}

export function resolveArticleSeoFlags(input: {
  loading: boolean;
  hasActiveArticle: boolean;
  fetchFailed: boolean;
}): { noindex: boolean; skipHeadUpdate: boolean; skipAnalytics: boolean } {
  if (input.hasActiveArticle) {
    return { noindex: false, skipHeadUpdate: false, skipAnalytics: false };
  }
  if (input.loading || input.fetchFailed) {
    return { noindex: false, skipHeadUpdate: true, skipAnalytics: true };
  }
  return { noindex: true, skipHeadUpdate: false, skipAnalytics: false };
}

export function isExternalThirdPartyImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('/') || trimmed.toLowerCase().startsWith('data:')) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host !== 'res.cloudinary.com' &&
      host !== 'prabu-sakti.com' &&
      host !== 'www.prabu-sakti.com'
    );
  } catch {
    return false;
  }
}

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DATETIME_LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Formats an ISO timestamp into a `datetime-local` string in WIB (UTC+7),
 * independent of the browser's local timezone.
 */
export function toWibDateTimeLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const wib = new Date(ms + WIB_OFFSET_MS);
  return wib.toISOString().slice(0, 16);
}

/**
 * Parses a `datetime-local` string (`YYYY-MM-DDTHH:mm`) as WIB (UTC+7)
 * or parses an already timezone-qualified ISO string into UTC ISO format.
 */
export function parseWibDateTimeLocalInput(value?: string | null): string | null {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return null;
  const localMatch = DATETIME_LOCAL_RE.exec(raw);
  if (localMatch) {
    const [, y, m, d, hh, mm, ss = '00'] = localMatch;
    const wibIso = `${y}-${m}-${d}T${hh}:${mm}:${ss}+07:00`;
    const parsedMs = Date.parse(wibIso);
    return Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : null;
  }
  const parsedMs = Date.parse(raw);
  return Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : null;
}

export const MAX_ARTICLE_PAYLOAD_BYTES = 900_000;

export function estimateUtf8Bytes(value: string): number {
  if (!value) return 0;
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).length;
  }
  return value.length * 2;
}

export function estimateArticlePayloadBytes(input: {
  title: string;
  slug: string;
  subtitle?: string | null;
  excerpt: string;
  contentHtml: string;
  contentJson?: string | null;
  featuredImageUrl?: string | null;
  featuredImageAlt?: string | null;
  featuredImageCaption?: string | null;
  sourceAttribution?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  focusKeyword?: string | null;
  canonicalUrl?: string | null;
  ogImageUrl?: string | null;
  tagSlugs?: string[];
  tagNames?: string[];
}): number {
  const combined = [
    input.title,
    input.slug,
    input.subtitle ?? '',
    input.excerpt,
    input.contentHtml,
    input.contentJson ?? '',
    input.featuredImageUrl ?? '',
    input.featuredImageAlt ?? '',
    input.featuredImageCaption ?? '',
    input.sourceAttribution ?? '',
    input.seoTitle ?? '',
    input.seoDescription ?? '',
    input.focusKeyword ?? '',
    input.canonicalUrl ?? '',
    input.ogImageUrl ?? '',
    ...(input.tagSlugs ?? []),
    ...(input.tagNames ?? []),
  ].join('');
  return estimateUtf8Bytes(combined) + 2048;
}

export interface KeyValueStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

const VIEW_DEDUP_STORAGE_KEY = 'prabusakti_viewed_articles';

export function hasViewedArticleToday(
  articleId: string,
  dateKey: string = getWibDateKey(),
  storage?: KeyValueStorageLike | null
): boolean {
  if (!articleId || !dateKey) return false;
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return false;
    const raw = store.getItem(VIEW_DEDUP_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Record<string, string[]>;
    const ids = Array.isArray(parsed[dateKey]) ? parsed[dateKey] : [];
    return ids.includes(articleId);
  } catch {
    return false;
  }
}

export function markArticleViewedToday(
  articleId: string,
  dateKey: string = getWibDateKey(),
  storage?: KeyValueStorageLike | null
): void {
  if (!articleId || !dateKey) return;
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return;
    const raw = store.getItem(VIEW_DEDUP_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
    const existing = Array.isArray(parsed[dateKey]) ? parsed[dateKey] : [];
    if (existing.includes(articleId)) return;
    // Retain only today's dateKey (and at most 150 entries) to keep storage compact
    const nextIds = [...existing, articleId].slice(-150);
    store.setItem(VIEW_DEDUP_STORAGE_KEY, JSON.stringify({ [dateKey]: nextIds }));
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

export function computeScaledImageDimensions(
  width: number,
  height: number,
  maxLongEdge: number
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const safeMax = Math.max(1, Math.round(maxLongEdge));
  const longest = Math.max(safeW, safeH);
  if (longest <= safeMax) {
    return { width: safeW, height: safeH };
  }
  const scale = safeMax / longest;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64 = dataUrl.slice(commaIdx + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(1, Math.floor((b64.length * 3) / 4) - padding);
}

const CLOUDINARY_UPLOAD_RE = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.*)$/i;
const CLOUDINARY_EXISTING_TRANSFORM_RE =
  /^(?:[^/]*,[^/]*\/|(?:w|h|c|f|q|g|ar|dpr|e|t|fl|bo|b|co|l|u|o|r|x|y|z|a)_[^/]+\/)/i;

export function optimizeCloudinaryUrl(url: string, width: number): string {
  const trimmed = url.trim();
  const safeWidth = Math.max(160, Math.min(2400, Math.round(width)));
  const match = CLOUDINARY_UPLOAD_RE.exec(trimmed);
  if (!match) return trimmed;
  const [, prefix, rest] = match;
  if (!rest || CLOUDINARY_EXISTING_TRANSFORM_RE.test(rest)) {
    return trimmed;
  }
  return `${prefix}f_auto,q_auto,c_limit,w_${safeWidth}/${rest}`;
}

export const CLOUDINARY_OG_TRANSFORM = 'c_fill,w_1200,h_630,g_auto,q_auto:good,f_jpg';

export function optimizeCloudinaryOgUrl(url: string): string {
  const trimmed = url.trim();
  const match = CLOUDINARY_UPLOAD_RE.exec(trimmed);
  if (!match) return trimmed;
  const [, prefix, rest] = match;
  if (!rest || CLOUDINARY_EXISTING_TRANSFORM_RE.test(rest)) {
    return trimmed;
  }
  return `${prefix}${CLOUDINARY_OG_TRANSFORM}/${rest}`;
}

export function buildResponsiveImageProps(
  src: string,
  options?: { widths?: number[]; defaultWidth?: number; sizes?: string }
): { src: string; srcSet?: string; sizes?: string } {
  const trimmed = src.trim();
  const match = CLOUDINARY_UPLOAD_RE.exec(trimmed);
  if (!match || !match[2] || CLOUDINARY_EXISTING_TRANSFORM_RE.test(match[2])) {
    return { src: trimmed };
  }
  const widths = options?.widths?.length ? options.widths : [480, 720, 960, 1200];
  const defaultWidth = options?.defaultWidth ?? 768;
  const optimizedDefault = optimizeCloudinaryUrl(trimmed, defaultWidth);
  const srcSet = widths
    .map((w) => `${optimizeCloudinaryUrl(trimmed, w)} ${w}w`)
    .join(', ');
  return {
    src: optimizedDefault,
    srcSet,
    sizes: options?.sizes,
  };
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;
const VALID_SLUG_RE = /^[a-z0-9-]+$/;
const VALID_LOCAL_IMAGE_RE = /^\/[a-zA-Z0-9._\-/]+$/;
const VALID_HTTPS_IMAGE_RE = /^https:\/\/[^\s]+$/;
const COMPACT_DATA_IMAGE_PREFIXES = [
  'data:image/jpeg;base64,',
  'data:image/png;base64,',
  'data:image/webp;base64,',
  'data:image/avif;base64,',
];

export function isValidImageReferenceClient(url: string): boolean {
  if (!url) return false;
  if (url.length >= 1 && url.length <= 600 && VALID_LOCAL_IMAGE_RE.test(url)) {
    return true;
  }
  if (url.length >= 10 && url.length <= 1000 && VALID_HTTPS_IMAGE_RE.test(url)) {
    return true;
  }
  if (url.length >= 30 && url.length <= 200000) {
    return COMPACT_DATA_IMAGE_PREFIXES.some((prefix) => url.startsWith(prefix));
  }
  return false;
}

export function validateArticlePayloadForFirestore(input: {
  id: string;
  title: string;
  slug: string;
  subtitle?: string | null;
  excerpt: string;
  contentHtml: string;
  contentJson?: string | null;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  tagSlugs: string[];
  tagNames: string[];
  authorId: string;
  authorUid: string;
  authorName: string;
  authorSlug: string;
  featuredImageUrl?: string | null;
  featuredImageAlt?: string | null;
  featuredImageCaption?: string | null;
  sourceAttribution?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  focusKeyword?: string | null;
  canonicalUrl?: string | null;
  ogImageUrl?: string | null;
  readingTimeMinutes: number;
}): string | null {
  if (!input.id || input.id.length > 128 || !VALID_ID_RE.test(input.id)) {
    return 'ID artikel tidak valid.';
  }
  if (input.title.length < 5 || input.title.length > 200) {
    return 'Judul berita harus antara 5 hingga 200 karakter.';
  }
  if (input.slug.length < 2 || input.slug.length > 180 || !VALID_SLUG_RE.test(input.slug)) {
    return 'Slug URL harus 2–180 karakter dan hanya berisi huruf kecil, angka, serta tanda hubung.';
  }
  if (input.subtitle && input.subtitle.length > 300) {
    return 'Subjudul maksimal 300 karakter.';
  }
  if (input.excerpt.length < 10 || input.excerpt.length > 500) {
    return 'Ringkasan berita (excerpt) harus antara 10 hingga 500 karakter.';
  }
  if (input.contentHtml.length < 20 || input.contentHtml.length > 200000) {
    return 'Isi berita harus antara 20 hingga 200.000 karakter.';
  }
  if (input.contentJson && input.contentJson.length > 250000) {
    return 'Data editor melebihi batas maksimal 250.000 karakter.';
  }
  if (!input.categoryId || input.categoryId.length > 128 || !VALID_ID_RE.test(input.categoryId)) {
    return 'ID kategori tidak valid.';
  }
  if (
    input.categorySlug.length < 2 ||
    input.categorySlug.length > 180 ||
    !VALID_SLUG_RE.test(input.categorySlug)
  ) {
    return 'Slug kategori tidak valid.';
  }
  if (!input.categoryName || input.categoryName.length > 80) {
    return 'Nama kategori harus 1–80 karakter.';
  }
  if (input.tagSlugs.length > 15 || input.tagNames.length > 15) {
    return 'Maksimal 15 tag topik per artikel.';
  }
  if (input.tagSlugs.some((slug) => typeof slug !== 'string' || !slug || slug.length > 80)) {
    return 'Setiap slug tag wajib valid dan maksimal 80 karakter.';
  }
  if (input.tagNames.some((name) => typeof name !== 'string' || !name || name.length > 80)) {
    return 'Setiap nama tag wajib valid dan maksimal 80 karakter.';
  }
  if (!input.authorId || input.authorId.length > 128 || !VALID_ID_RE.test(input.authorId)) {
    return 'ID penulis tidak valid.';
  }
  if (!input.authorUid || input.authorUid.length > 128 || !VALID_ID_RE.test(input.authorUid)) {
    return 'UID penulis tidak valid.';
  }
  if (!input.authorName || input.authorName.length > 120) {
    return 'Nama penulis harus 1–120 karakter.';
  }
  if (
    input.authorSlug.length < 2 ||
    input.authorSlug.length > 180 ||
    !VALID_SLUG_RE.test(input.authorSlug)
  ) {
    return 'Slug penulis tidak valid (periksa profil penulis di menu Penulis).';
  }
  if (input.featuredImageUrl && !isValidImageReferenceClient(input.featuredImageUrl)) {
    return 'URL gambar utama tidak valid. Gunakan https://..., path lokal (/...), atau gambar dari Media Library.';
  }
  if (input.featuredImageAlt && input.featuredImageAlt.length > 250) {
    return 'Alt text gambar utama maksimal 250 karakter.';
  }
  if (input.featuredImageCaption && input.featuredImageCaption.length > 500) {
    return 'Keterangan foto maksimal 500 karakter.';
  }
  if (input.sourceAttribution && input.sourceAttribution.length > 200) {
    return 'Sumber / atribusi berita maksimal 200 karakter.';
  }
  if (input.seoTitle && input.seoTitle.length > 120) {
    return 'SEO Title maksimal 120 karakter.';
  }
  if (input.seoDescription && input.seoDescription.length > 320) {
    return 'Meta Description maksimal 320 karakter.';
  }
  if (input.focusKeyword && input.focusKeyword.length > 100) {
    return 'Focus keyword maksimal 100 karakter.';
  }
  if (input.canonicalUrl && !isValidCanonicalUrl(input.canonicalUrl)) {
    return 'Canonical URL harus diawali https:// atau http:// dan maksimal 500 karakter.';
  }
  if (input.ogImageUrl && !isValidImageReferenceClient(input.ogImageUrl)) {
    return 'URL OG Image tidak valid.';
  }
  if (input.readingTimeMinutes < 1 || input.readingTimeMinutes > 180) {
    return 'Estimasi waktu baca harus antara 1 hingga 180 menit.';
  }
  if (estimateArticlePayloadBytes(input) > MAX_ARTICLE_PAYLOAD_BYTES) {
    return 'Ukuran total dokumen artikel mendekati batas 1 MB Firestore. Gunakan URL gambar eksternal/Cloudinary atau kurangi gambar tertanam langsung di isi berita.';
  }
  return null;
}

const CLIENT_ALLOWED_TAGS = new Set([
  'h2',
  'h3',
  'h4',
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  'ul',
  'ol',
  'li',
  'blockquote',
  'a',
  'figure',
  'figcaption',
  'img',
  'hr',
]);

const CLIENT_DROP_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'form',
  'input',
  'textarea',
  'select',
  'button',
  'noscript',
  'template',
  'link',
  'meta',
]);

function sanitizeHrefClient(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^mailto:/i.test(trimmed)) return trimmed;
  return isSafeHttpUrl(trimmed) ? trimmed : '';
}

export function sanitizeArticleHtmlClient(dirtyHtml: string): string {
  if (!dirtyHtml) return '';
  if (typeof DOMParser === 'undefined') {
    return dirtyHtml
      .replace(/<(script|style|iframe|object|embed|svg|form)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript:/gi, '');
  }

  const doc = new DOMParser().parseFromString(dirtyHtml, 'text/html');
  const outDoc = doc.implementation.createHTMLDocument('');

  const cloneSafeNode = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) {
      return outDoc.createTextNode(node.textContent ?? '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }

    const el = node as Element;
    let tag = el.tagName.toLowerCase();
    if (tag === 'h1') tag = 'h2';
    if (CLIENT_DROP_TAGS.has(tag)) return null;

    if (!CLIENT_ALLOWED_TAGS.has(tag)) {
      const frag = outDoc.createDocumentFragment();
      el.childNodes.forEach((child) => {
        const safeChild = cloneSafeNode(child);
        if (safeChild) frag.appendChild(safeChild);
      });
      return frag;
    }

    if (tag === 'img') {
      const src = (el.getAttribute('src') || '').trim();
      if (!src || !isSafeEditorImageUrl(src)) return null;
      const safeImg = outDoc.createElement('img');
      safeImg.setAttribute('src', src);
      const alt = el.getAttribute('alt');
      if (alt !== null) safeImg.setAttribute('alt', alt);
      const title = el.getAttribute('title');
      if (title) safeImg.setAttribute('title', title);
      const w = el.getAttribute('width');
      if (w && /^\d+$/.test(w)) safeImg.setAttribute('width', w);
      const h = el.getAttribute('height');
      if (h && /^\d+$/.test(h)) safeImg.setAttribute('height', h);
      safeImg.setAttribute('loading', 'lazy');
      return safeImg;
    }

    const safeEl = outDoc.createElement(tag);
    if (tag === 'a') {
      const href = sanitizeHrefClient(el.getAttribute('href') || '');
      if (href) {
        safeEl.setAttribute('href', href);
        if (/^https?:\/\//i.test(href)) {
          safeEl.setAttribute('target', '_blank');
          safeEl.setAttribute('rel', 'noopener noreferrer');
        }
      }
      const title = el.getAttribute('title');
      if (title) safeEl.setAttribute('title', title);
    } else if (tag === 'figure' || tag === 'figcaption') {
      const cls = el.getAttribute('class');
      if (cls) safeEl.setAttribute('class', cls);
    }

    el.childNodes.forEach((child) => {
      const safeChild = cloneSafeNode(child);
      if (safeChild) safeEl.appendChild(safeChild);
    });
    return safeEl;
  };

  const container = outDoc.createElement('div');
  doc.body.childNodes.forEach((child) => {
    const safeChild = cloneSafeNode(child);
    if (safeChild) container.appendChild(safeChild);
  });
  return container.innerHTML;
}

export const MAX_ARTICLE_TAGS = 15;

export function canToggleArticleTag(
  currentSlugs: string[],
  targetSlug: string,
  maxTags: number = MAX_ARTICLE_TAGS
): { nextSlugs: string[]; blocked: boolean } {
  if (currentSlugs.includes(targetSlug)) {
    return {
      nextSlugs: currentSlugs.filter((s) => s !== targetSlug),
      blocked: false,
    };
  }
  if (currentSlugs.length >= maxTags) {
    return {
      nextSlugs: currentSlugs,
      blocked: true,
    };
  }
  return {
    nextSlugs: [...currentSlugs, targetSlug],
    blocked: false,
  };
}

export function validateScheduledPublishAt(
  status: string,
  scheduledAt?: string | null,
  nowMs: number = Date.now()
): string | null {
  if (status !== 'SCHEDULED') return null;
  const raw = typeof scheduledAt === 'string' ? scheduledAt.trim() : '';
  if (!raw) {
    return 'Jadwal terbit wajib diisi untuk artikel berstatus Terjadwal (SCHEDULED).';
  }
  const iso = parseWibDateTimeLocalInput(raw);
  if (!iso) {
    return 'Format jadwal terbit tidak valid.';
  }
  const parsedMs = Date.parse(iso);
  if (!Number.isFinite(parsedMs)) {
    return 'Format jadwal terbit tidak valid.';
  }
  if (parsedMs <= nowMs) {
    return 'Jadwal terbit harus berada di waktu mendatang.';
  }
  return null;
}

export function getSeoLengthTone(
  length: number,
  recommendedMax: number,
  hardMax: number
): 'normal' | 'warn' | 'error' {
  if (length > hardMax) return 'error';
  if (length > recommendedMax) return 'warn';
  return 'normal';
}

export function findSlugConflictId(
  docs: Array<{ id: string; slug?: string | null; deletedAt?: string | Date | null }>,
  targetSlug: string,
  excludeArticleId?: string
): string | null {
  const cleanTarget = normalizeSlug(targetSlug);
  if (!cleanTarget) return null;
  for (const item of docs) {
    if (!item.id || item.id === excludeArticleId) continue;
    if (item.deletedAt) continue;
    if (normalizeSlug(String(item.slug ?? '')) === cleanTarget) {
      return item.id;
    }
  }
  return null;
}




