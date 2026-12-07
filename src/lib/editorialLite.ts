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
