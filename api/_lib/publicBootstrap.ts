import {
  getOptionalServiceAccountAccessToken,
  runServerPublicQuery,
} from './firebaseRest.js';

const BOOTSTRAP_ARTICLE_FIELDS = [
  'title',
  'slug',
  'subtitle',
  'excerpt',
  'categoryId',
  'categorySlug',
  'categoryName',
  'tagSlugs',
  'tagNames',
  'authorId',
  'authorUid',
  'authorName',
  'authorSlug',
  'featuredImageUrl',
  'featuredImageAlt',
  'featuredImageCaption',
  'contentOrigin',
  'status',
  'isBreaking',
  'breakingUntil',
  'isFeatured',
  'isHeadline',
  'isSample',
  'readingTimeMinutes',
  'publishedAt',
  'scheduledAt',
  'deletedAt',
  'createdAt',
  'updatedAt',
].map((fieldPath) => ({ fieldPath }));

const BOOTSTRAP_SOCIAL_FIELDS = [
  'programId',
  'programTitle',
  'title',
  'slug',
  'assistanceType',
  'activityDate',
  'region',
  'reportSummary',
  'reportPdfUrl',
  'beneficiaryCount',
  'beneficiaryVerified',
  'publicationConsentConfirmed',
  'coverImageUrl',
  'coverImageAlt',
  'status',
  'isSample',
  'deletedAt',
  'createdAt',
  'updatedAt',
].map((fieldPath) => ({ fieldPath }));

export const BOOTSTRAP_DEFAULT_SITE_SETTING = {
  id: 'global',
  siteName: 'PRABU SAKTI',
  tagline: 'Portal Berita Independen & Aksi Sosial Berkelanjutan',
  description:
    'Media berita digital dengan standar jurnalistik Dewan Pers serta publikasi terverifikasi kegiatan sosial PRABU SAKTI PEDULI.',
  organizationName: '[ISI OLEH PENGELOLA: Nama Badan Hukum / Organisasi]',
  contactAddress: '[ISI OLEH PENGELOLA: Alamat Redaksi Lengkap]',
  contactPhone: '[ISI OLEH PENGELOLA: Nomor Telepon / Kontak Resmi]',
  copyrightText: '© 2026 PRABU SAKTI. Seluruh hak cipta dilindungi.',
  breakingBannerEnabled: true,
  updatedAt: '2026-12-05T02:00:00.000Z',
};

export const BOOTSTRAP_DEFAULT_CATEGORIES = [
  { id: 'cat-nasional', name: 'Nasional', slug: 'nasional', menuOrder: 1, inMoreMenu: false },
  { id: 'cat-daerah', name: 'Daerah', slug: 'daerah', menuOrder: 2, inMoreMenu: false },
  { id: 'cat-politik', name: 'Politik', slug: 'politik', menuOrder: 3, inMoreMenu: false },
  { id: 'cat-hukum', name: 'Hukum', slug: 'hukum', menuOrder: 4, inMoreMenu: false },
  { id: 'cat-ekonomi', name: 'Ekonomi', slug: 'ekonomi', menuOrder: 5, inMoreMenu: false },
  { id: 'cat-pendidikan', name: 'Pendidikan', slug: 'pendidikan', menuOrder: 6, inMoreMenu: false },
  { id: 'cat-sosial', name: 'Sosial', slug: 'sosial', menuOrder: 7, inMoreMenu: false },
  { id: 'cat-lingkungan', name: 'Lingkungan', slug: 'lingkungan', menuOrder: 8, inMoreMenu: false },
  { id: 'cat-kesehatan', name: 'Kesehatan', slug: 'kesehatan', menuOrder: 9, inMoreMenu: true },
  { id: 'cat-teknologi', name: 'Teknologi', slug: 'teknologi', menuOrder: 10, inMoreMenu: true },
].map((c) => ({
  ...c,
  createdAt: '2026-12-05T02:00:00.000Z',
  updatedAt: '2026-12-05T02:00:00.000Z',
}));

const BOOTSTRAP_CACHE_TTL_MS = 300_000;
const VIEW_TOTALS_CACHE_TTL_MS = 900_000;
const ARTICLE_VIEW_DAILY_SCAN_LIMIT = 120;
let cachedBootstrap: { expiresAt: number; payload: Record<string, unknown> } | null = null;
let cachedViewTotals: { expiresAt: number; totals: Record<string, number> } | null = null;
let inflightBootstrap: Promise<Record<string, unknown>> | null = null;

export function invalidatePublicBootstrapCache(): void {
  cachedBootstrap = null;
  cachedViewTotals = null;
}

export async function generatePublicBootstrapData(options?: {
  forceRefresh?: boolean;
}): Promise<Record<string, unknown>> {
  const now = Date.now();
  if (!options?.forceRefresh && cachedBootstrap && cachedBootstrap.expiresAt > now) {
    return cachedBootstrap.payload;
  }
  if (!options?.forceRefresh && inflightBootstrap) {
    return inflightBootstrap;
  }

  const work = (async (): Promise<Record<string, unknown>> => {
    const startedAt = Date.now();
    const isoNow = new Date().toISOString();
  const toIsoStr = (v: unknown) => (typeof v === 'string' && v.trim() ? v : isoNow);
  const toNullableIsoStr = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const saToken = await getOptionalServiceAccountAccessToken();

  const needViewTotals =
    Boolean(options?.forceRefresh) || !cachedViewTotals || cachedViewTotals.expiresAt <= Date.now();
  const [settingsDocs, catDocs, articleDocs, socialDocs, viewDocs] = await Promise.all([
    runServerPublicQuery({ from: [{ collectionId: 'siteSettings' }], limit: 5 }, 5000, saToken).catch(() => []),
    runServerPublicQuery(
      {
        from: [{ collectionId: 'categories' }],
        orderBy: [{ field: { fieldPath: 'menuOrder' }, direction: 'ASCENDING' }],
        limit: 100,
      },
      5000,
      saToken
    ).catch(() => []),
    runServerPublicQuery(
      {
        from: [{ collectionId: 'articles' }],
        select: { fields: BOOTSTRAP_ARTICLE_FIELDS },
        where: {
          fieldFilter: {
            field: { fieldPath: 'status' },
            op: 'EQUAL',
            value: { stringValue: 'PUBLISHED' },
          },
        },
        orderBy: [{ field: { fieldPath: 'publishedAt' }, direction: 'DESCENDING' }],
        limit: 200,
      },
      5000,
      saToken
    ).catch(() =>
      runServerPublicQuery(
        {
          from: [{ collectionId: 'articles' }],
          select: { fields: BOOTSTRAP_ARTICLE_FIELDS },
          where: {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'PUBLISHED' },
            },
          },
          limit: 200,
        },
        5000,
        saToken
      ).catch(() => [])
    ),
    runServerPublicQuery(
      {
        from: [{ collectionId: 'socialActivities' }],
        select: { fields: BOOTSTRAP_SOCIAL_FIELDS },
        where: {
          compositeFilter: {
            op: 'AND',
            filters: [
              { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'PUBLISHED' } } },
              {
                fieldFilter: {
                  field: { fieldPath: 'publicationConsentConfirmed' },
                  op: 'EQUAL',
                  value: { booleanValue: true },
                },
              },
            ],
          },
        },
        limit: 100,
      },
      5000,
      saToken
    ).catch(() => []),
    needViewTotals
      ? runServerPublicQuery(
          {
            from: [{ collectionId: 'articleViewDaily' }],
            select: { fields: [{ fieldPath: 'articleId' }, { fieldPath: 'count' }] },
            orderBy: [{ field: { fieldPath: 'updatedAt' }, direction: 'DESCENDING' }],
            limit: ARTICLE_VIEW_DAILY_SCAN_LIMIT,
          },
          5000,
          saToken
        ).catch(() =>
          runServerPublicQuery(
            {
              from: [{ collectionId: 'articleViewDaily' }],
              select: { fields: [{ fieldPath: 'articleId' }, { fieldPath: 'count' }] },
              limit: ARTICLE_VIEW_DAILY_SCAN_LIMIT,
            },
            5000,
            saToken
          ).catch(() => [])
        )
      : Promise.resolve(null),
  ]);

  const settingMatch = settingsDocs.find((d) => d.id === 'global') ?? settingsDocs[0];
  const sData = settingMatch?.data;
  const siteSettings = sData
    ? {
        id: settingMatch.id,
        siteName: String(sData.siteName ?? BOOTSTRAP_DEFAULT_SITE_SETTING.siteName),
        tagline: String(sData.tagline ?? BOOTSTRAP_DEFAULT_SITE_SETTING.tagline),
        description: String(sData.description ?? BOOTSTRAP_DEFAULT_SITE_SETTING.description),
        organizationName: sData.organizationName ? String(sData.organizationName) : undefined,
        contactAddress: sData.contactAddress ? String(sData.contactAddress) : undefined,
        contactPhone: sData.contactPhone ? String(sData.contactPhone) : undefined,
        copyrightText: String(sData.copyrightText ?? BOOTSTRAP_DEFAULT_SITE_SETTING.copyrightText),
        breakingBannerEnabled: Boolean(sData.breakingBannerEnabled),
        updatedAt: toIsoStr(sData.updatedAt),
      }
    : BOOTSTRAP_DEFAULT_SITE_SETTING;

  const categories =
    catDocs.length > 0
      ? catDocs.map(({ id, data }) => ({
          id,
          name: String(data.name ?? ''),
          slug: String(data.slug ?? ''),
          description: data.description ? String(data.description) : undefined,
          parentId: data.parentId ? String(data.parentId) : undefined,
          menuOrder: Number(data.menuOrder ?? 0),
          inMoreMenu: Boolean(data.inMoreMenu),
          createdAt: toIsoStr(data.createdAt),
          updatedAt: toIsoStr(data.updatedAt),
        }))
      : BOOTSTRAP_DEFAULT_CATEGORIES;

  const articles = articleDocs
    .map(({ id, data }) => ({
      id,
      title: String(data.title ?? ''),
      slug: String(data.slug ?? ''),
      subtitle: data.subtitle ? String(data.subtitle) : '',
      excerpt: String(data.excerpt ?? ''),
      contentHtml: '',
      categoryId: String(data.categoryId ?? ''),
      categorySlug: String(data.categorySlug ?? ''),
      categoryName: String(data.categoryName ?? ''),
      tagSlugs: Array.isArray(data.tagSlugs) ? data.tagSlugs.map(String) : [],
      tagNames: Array.isArray(data.tagNames) ? data.tagNames.map(String) : [],
      authorId: String(data.authorId ?? ''),
      authorUid: String(data.authorUid ?? ''),
      authorName: String(data.authorName ?? ''),
      authorSlug: String(data.authorSlug ?? ''),
      featuredImageUrl: data.featuredImageUrl ? String(data.featuredImageUrl) : undefined,
      featuredImageAlt: data.featuredImageAlt ? String(data.featuredImageAlt) : undefined,
      featuredImageCaption: data.featuredImageCaption
        ? String(data.featuredImageCaption)
        : undefined,
      contentOrigin: (data.contentOrigin as string) ?? 'NEWSROOM',
      status: (data.status as string) ?? 'PUBLISHED',
      isBreaking: Boolean(data.isBreaking),
      breakingUntil: toNullableIsoStr(data.breakingUntil),
      isFeatured: Boolean(data.isFeatured),
      isHeadline: Boolean(data.isHeadline),
      isSample: Boolean(data.isSample),
      readingTimeMinutes: Number(data.readingTimeMinutes ?? 1),
      publishedAt: toNullableIsoStr(data.publishedAt),
      scheduledAt: toNullableIsoStr(data.scheduledAt),
      deletedAt: toNullableIsoStr(data.deletedAt),
      createdAt: toIsoStr(data.createdAt),
      updatedAt: toIsoStr(data.updatedAt),
    }))
    .filter((a) => !a.deletedAt)
    .sort(
      (a, b) =>
        new Date(b.publishedAt ?? b.createdAt).getTime() -
        new Date(a.publishedAt ?? a.createdAt).getTime()
    );

  const socialActivities = socialDocs
    .map(({ id, data }) => ({
      id,
      programId: String(data.programId ?? ''),
      programTitle: String(data.programTitle ?? ''),
      title: String(data.title ?? ''),
      slug: String(data.slug ?? ''),
      assistanceType: String(data.assistanceType ?? ''),
      activityDate: String(data.activityDate ?? ''),
      region: String(data.region ?? ''),
      descriptionHtml: '',
      reportSummary: data.reportSummary ? String(data.reportSummary) : undefined,
      reportPdfUrl: data.reportPdfUrl ? String(data.reportPdfUrl) : undefined,
      beneficiaryCount: typeof data.beneficiaryCount === 'number' ? data.beneficiaryCount : null,
      beneficiaryVerified: Boolean(data.beneficiaryVerified),
      publicationConsentConfirmed: Boolean(data.publicationConsentConfirmed),
      coverImageUrl: data.coverImageUrl ? String(data.coverImageUrl) : undefined,
      coverImageAlt: data.coverImageAlt ? String(data.coverImageAlt) : undefined,
      status: (data.status as string) ?? 'PUBLISHED',
      isSample: Boolean(data.isSample),
      deletedAt: toNullableIsoStr(data.deletedAt),
      createdAt: toIsoStr(data.createdAt),
      updatedAt: toIsoStr(data.updatedAt),
    }))
    .filter((a) => !a.deletedAt)
    .sort((a, b) => b.activityDate.localeCompare(a.activityDate));

  let viewTotals: Record<string, number>;
  if (viewDocs !== null) {
    viewTotals = {};
    for (const { data } of viewDocs) {
      const articleId = String(data.articleId ?? '');
      const count = Number(data.count ?? 0);
      if (articleId && Number.isFinite(count) && count > 0) {
        viewTotals[articleId] = (viewTotals[articleId] ?? 0) + count;
      }
    }
    cachedViewTotals = { expiresAt: Date.now() + VIEW_TOTALS_CACHE_TTL_MS, totals: viewTotals };
  } else {
    viewTotals = cachedViewTotals?.totals ?? {};
  }

  const payload = {
    ok: true,
    siteSettings,
    categories,
    articles,
    socialActivities,
    viewTotals,
    isSampleData: articles.some((a) => Boolean(a.isSample)),
  };

    cachedBootstrap = { expiresAt: Date.now() + BOOTSTRAP_CACHE_TTL_MS, payload };
    return payload;
  })();

  if (!options?.forceRefresh) {
    inflightBootstrap = work;
  }
  try {
    return await work;
  } finally {
    if (inflightBootstrap === work) {
      inflightBootstrap = null;
    }
  }
}

export const INLINE_BOOTSTRAP_ARTICLE_LIMIT = 12;
export const INLINE_BOOTSTRAP_SOCIAL_LIMIT = 6;

export type BootstrapArticleLike = Record<string, unknown> & {
  id?: string;
  slug?: string;
  isHeadline?: boolean;
  contentOrigin?: string;
  featuredImageUrl?: string;
};

export function selectBootstrapHeroArticle<T extends BootstrapArticleLike>(articles: T[]): T | null {
  if (!Array.isArray(articles) || articles.length === 0) return null;
  const explicitHeadline = articles.find((a) => Boolean(a?.isHeadline));
  if (explicitHeadline) return explicitHeadline;
  return articles.find((a) => a?.contentOrigin !== 'ORGANIZATION') ?? articles[0] ?? null;
}

export function buildInlineBootstrapPayload(
  fullPayload: Record<string, unknown>,
  options?: { focusArticleSlug?: string; articleLimit?: number; socialLimit?: number }
): Record<string, unknown> {
  const articleLimit = Math.max(1, options?.articleLimit ?? INLINE_BOOTSTRAP_ARTICLE_LIMIT);
  const socialLimit = Math.max(0, options?.socialLimit ?? INLINE_BOOTSTRAP_SOCIAL_LIMIT);
  const allArticles = Array.isArray(fullPayload.articles)
    ? (fullPayload.articles as BootstrapArticleLike[])
    : [];
  const allActivities = Array.isArray(fullPayload.socialActivities)
    ? (fullPayload.socialActivities as Array<Record<string, unknown>>)
    : [];

  const reserved: BootstrapArticleLike[] = [];
  const reservedIds = new Set<string>();
  const pushReserved = (item: BootstrapArticleLike | null | undefined) => {
    if (!item) return;
    const key = String(item.id ?? item.slug ?? '');
    if (key && reservedIds.has(key)) return;
    if (key) reservedIds.add(key);
    reserved.push(item);
  };

  const hero = selectBootstrapHeroArticle(allArticles);
  pushReserved(hero);

  const focusSlug = options?.focusArticleSlug?.trim().toLowerCase();
  if (focusSlug) {
    const focused = allArticles.find((a) => String(a.slug ?? '').toLowerCase() === focusSlug);
    pushReserved(focused);
  }

  const selectedArticles: BootstrapArticleLike[] = [];
  const seenKeys = new Set<string>();
  for (const item of [...reserved, ...allArticles]) {
    if (selectedArticles.length >= articleLimit) break;
    const key = String(item.id ?? item.slug ?? '');
    if (key && seenKeys.has(key)) continue;
    if (key) seenKeys.add(key);
    selectedArticles.push(item);
  }

  const selectedActivities = allActivities.slice(0, socialLimit);
  const includedIds = new Set(selectedArticles.map((a) => String(a.id ?? '')).filter(Boolean));
  const rawViews =
    fullPayload.viewTotals && typeof fullPayload.viewTotals === 'object'
      ? (fullPayload.viewTotals as Record<string, number>)
      : {};
  const filteredViews: Record<string, number> = {};
  for (const [id, count] of Object.entries(rawViews)) {
    if (includedIds.has(id) && Number.isFinite(count) && count > 0) {
      filteredViews[id] = count;
    }
  }

  const truncated =
    allArticles.length > selectedArticles.length || allActivities.length > selectedActivities.length;

  return {
    ok: Boolean(fullPayload.ok ?? true),
    siteSettings: fullPayload.siteSettings ?? BOOTSTRAP_DEFAULT_SITE_SETTING,
    categories: Array.isArray(fullPayload.categories)
      ? fullPayload.categories
      : BOOTSTRAP_DEFAULT_CATEGORIES,
    articles: selectedArticles,
    socialActivities: selectedActivities,
    viewTotals: filteredViews,
    isSampleData: Boolean(fullPayload.isSampleData),
    ...(truncated ? { truncated: true } : {}),
  };
}

