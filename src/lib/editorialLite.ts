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

