import {
  fetchPublicFirestoreCollection,
  getOptionalServiceAccountAccessToken,
  queryFirestorePublicStrict,
  type FirestoreFieldVal,
} from './firebaseRest.js';
import { escapeXml } from './httpSecurity.js';

export const SERVER_OFFICIAL_LOGO_PATH = '/assets/prabu-logo-192.png';
export const SERVER_DEFAULT_OG_IMAGE_PATH = '/assets/prabu-og-default.jpg';

export const SITEMAP_ARTICLE_FIELDS = [
  'slug',
  'status',
  'deletedAt',
  'isSample',
  'updatedAt',
  'publishedAt',
  'categorySlug',
  'tagSlugs',
  'authorSlug',
];
export const SITEMAP_CATEGORY_FIELDS = ['slug'];
export const SITEMAP_TAG_FIELDS = ['slug'];
export const SITEMAP_AUTHOR_FIELDS = ['slug', 'active'];
export const SITEMAP_SOCIAL_FIELDS = [
  'slug',
  'status',
  'publicationConsentConfirmed',
  'deletedAt',
  'isSample',
  'updatedAt',
];
export const NEWS_SITEMAP_ARTICLE_FIELDS = [
  'slug',
  'title',
  'status',
  'deletedAt',
  'isSample',
  'publishedAt',
];
export const RSS_FEED_ARTICLE_FIELDS = [
  'slug',
  'title',
  'excerpt',
  'status',
  'deletedAt',
  'isSample',
  'publishedAt',
  'createdAt',
];

function extractStringArrayField(field: FirestoreFieldVal | undefined): string[] {
  return (field?.arrayValue?.values ?? [])
    .map((item) => item.stringValue?.trim() ?? '')
    .filter(Boolean);
}

export function sortArticlesNewestFirst<
  T extends { publishedAt?: string; createdAt?: string }
>(articles: T[]): T[] {
  return [...articles].sort((a, b) => {
    const msA = Date.parse(a.publishedAt || a.createdAt || '') || 0;
    const msB = Date.parse(b.publishedAt || b.createdAt || '') || 0;
    return msB - msA;
  });
}

export function buildRobotsTxt(origin: string): string {
  const cleanOrigin = origin.replace(/\/$/, '');
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api',
    'Disallow: /pencarian',
    `Sitemap: ${cleanOrigin}/sitemap.xml`,
    `Sitemap: ${cleanOrigin}/news-sitemap.xml`,
  ].join('\n');
}

export function buildSitemapXml(
  origin: string,
  collections: {
    articles: Array<{
      slug: string;
      status?: string;
      deletedAt?: string;
      lastmod?: string;
      isSample?: boolean;
      categorySlug?: string;
      tagSlugs?: string[];
      authorSlug?: string;
    }>;
    categories: Array<{ slug: string }>;
    tags: Array<{ slug: string }>;
    authors?: Array<{ slug: string; active?: boolean }>;
    socialActivities: Array<{
      slug: string;
      status?: string;
      publicationConsentConfirmed?: boolean;
      deletedAt?: string;
      lastmod?: string;
      isSample?: boolean;
    }>;
  }
): string {
  const cleanOrigin = origin.replace(/\/$/, '');
  const staticPaths = [
    '/',
    '/sosial',
    '/tentang-kami',
    '/redaksi',
    '/kontak',
    '/pedoman-pemberitaan',
    '/kebijakan-koreksi',
    '/kebijakan-privasi',
    '/disclaimer',
  ];

  const publishedArticles = collections.articles.filter(
    (a) => a.status === 'PUBLISHED' && !a.deletedAt && !a.isSample && Boolean(a.slug?.trim())
  );

  const usedCategorySlugs = new Set<string>();
  const usedTagSlugs = new Set<string>();
  const usedAuthorSlugs = new Set<string>();

  for (const article of publishedArticles) {
    const catSlug = article.categorySlug?.trim();
    if (catSlug) usedCategorySlugs.add(catSlug);

    for (const tagSlug of article.tagSlugs ?? []) {
      const trimmedTag = tagSlug.trim();
      if (trimmedTag) usedTagSlugs.add(trimmedTag);
    }

    const authSlug = article.authorSlug?.trim();
    if (authSlug) usedAuthorSlugs.add(authSlug);
  }

  const urls: Array<{ loc: string; lastmod?: string }> = [];
  const seenLocs = new Set<string>();
  const pushUrl = (loc: string, lastmod?: string) => {
    if (seenLocs.has(loc)) return;
    seenLocs.add(loc);
    urls.push({ loc, lastmod });
  };

  for (const p of staticPaths) {
    pushUrl(`${cleanOrigin}${p}`);
  }

  for (const c of collections.categories) {
    const slug = c.slug?.trim();
    if (slug && usedCategorySlugs.has(slug)) {
      pushUrl(`${cleanOrigin}/kategori/${slug}`);
    }
  }

  for (const t of collections.tags) {
    const slug = t.slug?.trim();
    if (slug && usedTagSlugs.has(slug)) {
      pushUrl(`${cleanOrigin}/tag/${slug}`);
    }
  }

  for (const author of collections.authors ?? []) {
    const slug = author.slug?.trim();
    if (slug && author.active !== false && usedAuthorSlugs.has(slug)) {
      pushUrl(`${cleanOrigin}/penulis/${slug}`);
    }
  }

  for (const a of publishedArticles) {
    pushUrl(`${cleanOrigin}/berita/${a.slug.trim()}`, a.lastmod);
  }

  for (const act of collections.socialActivities) {
    const slug = act.slug?.trim();
    if (
      act.status === 'PUBLISHED' &&
      act.publicationConsentConfirmed === true &&
      !act.deletedAt &&
      !act.isSample &&
      slug
    ) {
      pushUrl(`${cleanOrigin}/sosial/${slug}`, act.lastmod);
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>` : ''}
  </url>`
  )
  .join('\n')}
</urlset>`;
}

export function buildNewsSitemapXml(
  origin: string,
  articles: Array<{
    slug: string;
    title: string;
    status?: string;
    deletedAt?: string;
    publishedAt?: string;
    isSample?: boolean;
  }>,
  nowMs: number = Date.now()
): string {
  const cleanOrigin = origin.replace(/\/$/, '');
  const cutoff = nowMs - 48 * 60 * 60 * 1000;
  const recentPublished = sortArticlesNewestFirst(
    articles.filter((a) => {
      if (a.status !== 'PUBLISHED' || a.deletedAt || a.isSample || !a.publishedAt || !a.slug) return false;
      const ms = Date.parse(a.publishedAt);
      return Number.isFinite(ms) && ms >= cutoff;
    })
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${recentPublished
  .map((a) => `  <url>
    <loc>${escapeXml(`${cleanOrigin}/berita/${a.slug}`)}</loc>
    <news:news>
      <news:publication>
        <news:name>PRABU SAKTI</news:name>
        <news:language>id</news:language>
      </news:publication>
      <news:publication_date>${escapeXml(a.publishedAt!)}</news:publication_date>
      <news:title>${escapeXml(a.title)}</news:title>
    </news:news>
  </url>`)
  .join('\n')}
</urlset>`;
}

export function buildRssFeedXml(
  origin: string,
  articles: Array<{
    slug: string;
    title: string;
    excerpt?: string;
    status?: string;
    deletedAt?: string;
    publishedAt?: string;
    createdAt?: string;
    isSample?: boolean;
  }>
): string {
  const cleanOrigin = origin.replace(/\/$/, '');
  const published = sortArticlesNewestFirst(
    articles.filter((a) => a.status === 'PUBLISHED' && !a.deletedAt && !a.isSample && a.slug)
  ).slice(0, 30);

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>PRABU SAKTI — Portal Berita &amp; Aksi Sosial</title>
    <link>${escapeXml(cleanOrigin)}</link>
    <description>Liputan berita digital dan publikasi kegiatan sosial PRABU SAKTI PEDULI.</description>
    <language>id-ID</language>
${published
  .map((a) => {
    const pub = a.publishedAt || a.createdAt || new Date().toISOString();
    return `    <item>
      <title>${escapeXml(a.title)}</title>
      <link>${escapeXml(`${cleanOrigin}/berita/${a.slug}`)}</link>
      <guid>${escapeXml(`${cleanOrigin}/berita/${a.slug}`)}</guid>
      <pubDate>${new Date(pub).toUTCString()}</pubDate>
      <description>${escapeXml(a.excerpt || '')}</description>
    </item>`;
  })
  .join('\n')}
  </channel>
</rss>`;
}

export async function generateSitemapXml(origin: string): Promise<string> {
  const [articles, categories, tags, authors, socialActivities] = await Promise.all([
    fetchPublicFirestoreCollection('articles', {
      selectFields: SITEMAP_ARTICLE_FIELDS,
      strict: true,
    }),
    fetchPublicFirestoreCollection('categories', {
      selectFields: SITEMAP_CATEGORY_FIELDS,
      strict: true,
    }),
    fetchPublicFirestoreCollection('tags', {
      selectFields: SITEMAP_TAG_FIELDS,
      strict: true,
    }),
    fetchPublicFirestoreCollection('authors', {
      selectFields: SITEMAP_AUTHOR_FIELDS,
      strict: true,
    }),
    fetchPublicFirestoreCollection('socialActivities', {
      selectFields: SITEMAP_SOCIAL_FIELDS,
      strict: true,
    }),
  ]);

  return buildSitemapXml(origin, {
    articles: articles.map((a) => ({
      slug: a.slug?.stringValue || '',
      status: a.status?.stringValue,
      deletedAt: a.deletedAt?.timestampValue,
      isSample: a.isSample?.booleanValue === true,
      lastmod: a.updatedAt?.timestampValue || a.publishedAt?.timestampValue,
      categorySlug: a.categorySlug?.stringValue,
      tagSlugs: extractStringArrayField(a.tagSlugs),
      authorSlug: a.authorSlug?.stringValue,
    })),
    categories: categories.map((c) => ({ slug: c.slug?.stringValue || '' })),
    tags: tags.map((t) => ({ slug: t.slug?.stringValue || '' })),
    authors: authors.map((au) => ({
      slug: au.slug?.stringValue || '',
      active: au.active?.booleanValue !== false,
    })),
    socialActivities: socialActivities.map((act) => ({
      slug: act.slug?.stringValue || '',
      status: act.status?.stringValue,
      publicationConsentConfirmed: act.publicationConsentConfirmed?.booleanValue,
      deletedAt: act.deletedAt?.timestampValue,
      isSample: act.isSample?.booleanValue === true,
      lastmod: act.updatedAt?.timestampValue,
    })),
  });
}

const XML_FEED_CACHE_TTL_MS = 60_000;
const xmlFeedCache = new Map<string, { expiresAt: number; body: string }>();
const inflightXmlFeeds = new Map<string, Promise<string>>();

async function withXmlCache(key: string, builder: () => Promise<string>): Promise<string> {
  const now = Date.now();
  const cached = xmlFeedCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.body;
  }
  const pending = inflightXmlFeeds.get(key);
  if (pending) {
    return pending;
  }
  const work = builder().then((body) => {
    xmlFeedCache.set(key, { expiresAt: Date.now() + XML_FEED_CACHE_TTL_MS, body });
    return body;
  });
  inflightXmlFeeds.set(key, work);
  try {
    return await work;
  } finally {
    if (inflightXmlFeeds.get(key) === work) {
      inflightXmlFeeds.delete(key);
    }
  }
}

export async function generateNewsSitemapXml(origin: string): Promise<string> {
  const saToken = await getOptionalServiceAccountAccessToken();
  const indexed = await queryFirestorePublicStrict(
    {
      from: [{ collectionId: 'articles' }],
      select: {
        fields: NEWS_SITEMAP_ARTICLE_FIELDS.map((fieldPath) => ({ fieldPath })),
      },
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
  );

  if (indexed.ok) {
    return buildNewsSitemapXml(
      origin,
      indexed.docs.map(({ data }) => ({
        slug: typeof data.slug === 'string' ? data.slug : '',
        title: typeof data.title === 'string' ? data.title : '',
        status: typeof data.status === 'string' ? data.status : undefined,
        deletedAt: typeof data.deletedAt === 'string' ? data.deletedAt : undefined,
        isSample: data.isSample === true,
        publishedAt: typeof data.publishedAt === 'string' ? data.publishedAt : undefined,
      }))
    );
  }

  const articles = await fetchPublicFirestoreCollection('articles', {
    selectFields: NEWS_SITEMAP_ARTICLE_FIELDS,
    strict: true,
  });
  return buildNewsSitemapXml(
    origin,
    articles.map((a) => ({
      slug: a.slug?.stringValue || '',
      title: a.title?.stringValue || '',
      status: a.status?.stringValue,
      deletedAt: a.deletedAt?.timestampValue,
      isSample: a.isSample?.booleanValue === true,
      publishedAt: a.publishedAt?.timestampValue,
    }))
  );
}

export async function generateRssFeedXml(origin: string): Promise<string> {
  const saToken = await getOptionalServiceAccountAccessToken();
  const indexed = await queryFirestorePublicStrict(
    {
      from: [{ collectionId: 'articles' }],
      select: {
        fields: RSS_FEED_ARTICLE_FIELDS.map((fieldPath) => ({ fieldPath })),
      },
      where: {
        fieldFilter: {
          field: { fieldPath: 'status' },
          op: 'EQUAL',
          value: { stringValue: 'PUBLISHED' },
        },
      },
      orderBy: [{ field: { fieldPath: 'publishedAt' }, direction: 'DESCENDING' }],
      limit: 40,
    },
    5000,
    saToken
  );

  if (indexed.ok) {
    return buildRssFeedXml(
      origin,
      indexed.docs.map(({ data }) => ({
        slug: typeof data.slug === 'string' ? data.slug : '',
        title: typeof data.title === 'string' ? data.title : '',
        excerpt: typeof data.excerpt === 'string' ? data.excerpt : '',
        status: typeof data.status === 'string' ? data.status : undefined,
        deletedAt: typeof data.deletedAt === 'string' ? data.deletedAt : undefined,
        isSample: data.isSample === true,
        publishedAt: typeof data.publishedAt === 'string' ? data.publishedAt : undefined,
        createdAt: typeof data.createdAt === 'string' ? data.createdAt : undefined,
      }))
    );
  }

  const articles = await fetchPublicFirestoreCollection('articles', {
    selectFields: RSS_FEED_ARTICLE_FIELDS,
    strict: true,
  });
  return buildRssFeedXml(
    origin,
    articles.map((a) => ({
      slug: a.slug?.stringValue || '',
      title: a.title?.stringValue || '',
      excerpt: a.excerpt?.stringValue || '',
      status: a.status?.stringValue,
      deletedAt: a.deletedAt?.timestampValue,
      isSample: a.isSample?.booleanValue === true,
      publishedAt: a.publishedAt?.timestampValue,
      createdAt: a.createdAt?.timestampValue,
    }))
  );
}

export type XmlSeoFeedKind = 'sitemap' | 'news-sitemap' | 'feed';

export interface XmlSeoHttpResponse {
  status: 200 | 503;
  contentType: 'application/xml' | 'application/rss+xml' | 'text/plain';
  cacheControl: string;
  body: string;
}

export async function resolveXmlFeedHttpResponse(
  kind: XmlSeoFeedKind,
  origin: string,
  generators?: Partial<Record<XmlSeoFeedKind, (o: string) => Promise<string>>>
): Promise<XmlSeoHttpResponse> {
  const contentType = kind === 'feed' ? 'application/rss+xml' : 'application/xml';
  try {
    const customFn = generators?.[kind];
    const body = customFn
      ? await customFn(origin)
      : await withXmlCache(`${kind}:${origin.replace(/\/$/, '')}`, () =>
          kind === 'sitemap'
            ? generateSitemapXml(origin)
            : kind === 'news-sitemap'
              ? generateNewsSitemapXml(origin)
              : generateRssFeedXml(origin)
        );
    return {
      status: 200,
      contentType,
      cacheControl: 'public, s-maxage=600, stale-while-revalidate=1200',
      body,
    };
  } catch {
    return {
      status: 503,
      contentType: 'text/plain',
      cacheControl: 'no-store',
      body: 'Service temporarily unavailable while generating XML feed.',
    };
  }
}
