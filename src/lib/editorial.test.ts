import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildResponsiveImageProps,
  buildTickerTrackItems,
  computeTickerDurationSeconds,
  getTickerSpeedPxPerSecond,
  canPerformAction,
  canToggleArticleTag,
  computeScaledImageDimensions,
  detectRedirectLoop,
  estimateArticlePayloadBytes,
  estimateDataUrlBytes,
  estimateReadingTimeMinutes,
  extractUsernameDisplay,
  findSlugConflictId,
  formatWibDate,
  getSeoLengthTone,
  hasViewedArticleToday,
  isArticleDueForPublish,
  isBreakingActive,
  isInternalUsernameEmail,
  isManagerPlaceholderText,
  isSafeEditorImageUrl,
  isSafeHttpUrl,
  isValidCanonicalUrl,
  markArticleViewedToday,
  MAX_ARTICLE_PAYLOAD_BYTES,
  MAX_ARTICLE_TAGS,
  normalizeSlug,
  optimizeCloudinaryUrl,
  parseWibDateTimeLocalInput,
  resolveLoginEmail,
  sanitizeArticleHtml,
  selectTickerArticles,
  stripManagerPlaceholderHtml,
  toWibDateTimeLocalInput,
  validateArticlePayloadForFirestore,
  validateImageMagicBytes,
  validateScheduledPublishAt,
} from './editorial';
import { sanitizeArticleHtmlClient } from './editorialLite';
import { INITIAL_AUTHORS, INITIAL_CATEGORIES, INITIAL_TAGS } from './seedData';
import { articleFormSchema, imageUrlFieldSchema } from './validation';
import {
  isValidGaMeasurementId,
  isValidGscVerificationToken,
  toAbsoluteUrl,
} from './seo';
import {
  canAttemptChunkReload,
  isChunkLoadError,
  loadWithRetry,
  markChunkReloadAttempt,
} from './lazyWithRetry';
import {
  buildArticleSsrShellHtml,
  buildHeroPreloadImageHint,
  buildHomeSsrShellHtml,
  buildInlineBootstrapPayload,
  buildNewsSitemapXml,
  buildRobotsTxt,
  buildRssFeedXml,
  buildSitemapXml,
  checkRateLimit,
  checkServerHealth,
  clearRateBucketForTests,
  executeScheduledPublishing,
  extractCloudinaryAssetInfo,
  fetchPublicFirestoreCollection,
  getRateBucketSize,
  getRequestOrigin,
  getWibDateKeyServer,
  injectSeoIntoHtml,
  isTrustedOriginHost,
  processContactSubmission,
  recordArticleViewServer,
  resolvePublicPageSeo,
  resolveXmlFeedHttpResponse,
  selectBootstrapHeroArticle,
  SERVER_DEFAULT_OG_IMAGE_PATH,
  signCloudinaryParams,
  validateMediaPayload,
  verifyAdminSetupCode,
} from '../../api/_lib/serverBackend.js';
import { decodeFirestoreFields, decodeFirestoreValue } from '../services/publicApi';

test('normalizeSlug normalizes Indonesian titles and strips unsafe characters', () => {
  assert.equal(normalizeSlug('  Ekonomi Maritim & Pelabuhan Nusantara! 2026  '), 'ekonomi-maritim-pelabuhan-nusantara-2026');
  assert.equal(normalizeSlug('Café & Pendidikan Daerah---Baru'), 'cafe-pendidikan-daerah-baru');
});

test('estimateReadingTimeMinutes calculates reading minutes from HTML', () => {
  const words = Array.from({ length: 420 }, () => 'berita').join(' ');
  assert.equal(estimateReadingTimeMinutes(`<p>${words}</p>`), 3);
  assert.equal(estimateReadingTimeMinutes(''), 1);
});

test('sanitizeArticleHtml strips XSS payloads and enforces safe external links', () => {
  const dirty =
    '<h1>Heading Satu</h1><p>Teks aman <script>alert(1)</script><img src="https://example.com/a.jpg" onerror="alert(2)" alt="Foto" /></p><p><a href="javascript:alert(3)">Klik</a> <a href="https://dewanpers.or.id">Dewan Pers</a></p>';
  const clean = sanitizeArticleHtml(dirty);
  assert.equal(clean.includes('<script>'), false);
  assert.equal(clean.includes('onerror'), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.equal(clean.includes('<h1>'), false);
  assert.equal(clean.includes('<h2>Heading Satu</h2>'), true);
  assert.equal(clean.includes('rel="noopener noreferrer"'), true);
});

test('canPerformAction enforces RBAC hierarchy including PEMIMPIN_REDAKSI and Author ownership', () => {
  assert.equal(canPerformAction('AUTHOR', 'publish_article'), false);
  assert.equal(canPerformAction('EDITOR', 'publish_article'), true);
  assert.equal(canPerformAction('EDITOR', 'manage_users'), false);
  assert.equal(canPerformAction('EDITOR', 'view_audit_logs'), false);
  assert.equal(canPerformAction('PEMIMPIN_REDAKSI', 'publish_article'), true);
  assert.equal(canPerformAction('PEMIMPIN_REDAKSI', 'view_audit_logs'), true);
  assert.equal(canPerformAction('PEMIMPIN_REDAKSI', 'manage_users'), false);
  assert.equal(canPerformAction('PEMIMPIN_REDAKSI', 'manage_settings'), false);
  assert.equal(
    canPerformAction('ADMINISTRATOR', 'manage_users', { targetRole: 'SUPER_ADMIN' }),
    false
  );
  assert.equal(
    canPerformAction('ADMINISTRATOR', 'manage_users', { targetRole: 'PEMIMPIN_REDAKSI' }),
    true
  );
  assert.equal(
    canPerformAction('ADMINISTRATOR', 'manage_users', { targetRole: 'EDITOR' }),
    true
  );
  assert.equal(
    canPerformAction('SUPER_ADMIN', 'manage_users', { targetRole: 'ADMINISTRATOR' }),
    true
  );
  assert.equal(
    canPerformAction('AUTHOR', 'create_edit_own_article', {
      resourceOwnerUid: 'uid-1',
      actorUid: 'uid-2',
    }),
    false
  );
  assert.equal(
    canPerformAction('AUTHOR', 'create_edit_own_article', {
      resourceOwnerUid: 'uid-1',
      actorUid: 'uid-1',
    }),
    true
  );
});

test('isBreakingActive respects expiry timestamp', () => {
  const now = new Date('2026-12-05T10:00:00Z');
  assert.equal(
    isBreakingActive({ isBreaking: true, breakingUntil: '2026-12-05T12:00:00Z' }, now),
    true
  );
  assert.equal(
    isBreakingActive({ isBreaking: true, breakingUntil: '2026-12-05T08:00:00Z' }, now),
    false
  );
  assert.equal(isBreakingActive({ isBreaking: false, breakingUntil: null }, now), false);
});

test('selectTickerArticles automatically includes latest articles and prioritizes active breaking items', () => {
  const now = new Date('2026-12-06T12:00:00Z');
  assert.deepEqual(selectTickerArticles([], { now }), []);

  const items = [
    { id: 'a1', isBreaking: false, breakingUntil: null },
    { id: 'a2', isBreaking: true, breakingUntil: '2026-12-06T11:00:00Z' },
    { id: 'a3', isBreaking: true, breakingUntil: '2026-12-06T15:00:00Z' },
    { id: 'a4', isBreaking: false, breakingUntil: null },
    { id: 'a3', isBreaking: true, breakingUntil: '2026-12-06T15:00:00Z' },
  ];

  const selected = selectTickerArticles(items, { maxItems: 3, now });
  assert.deepEqual(
    selected.map((x) => x.id),
    ['a3', 'a1', 'a2']
  );

  assert.deepEqual(buildTickerTrackItems([]), []);
  assert.deepEqual(
    buildTickerTrackItems([{ id: 'only' }], 4).map((x) => x.id),
    ['only', 'only', 'only', 'only']
  );
  assert.deepEqual(
    buildTickerTrackItems([{ id: 'a' }, { id: 'b' }], 4).map((x) => x.id),
    ['a', 'b', 'a', 'b']
  );
  assert.deepEqual(
    buildTickerTrackItems([{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }, { id: '5' }], 4).map(
      (x) => x.id
    ),
    ['1', '2', '3', '4', '5']
  );
});

test('isArticleDueForPublish matches only non-deleted SCHEDULED articles at or past scheduledAt', () => {
  const nowMs = Date.parse('2026-12-06T12:00:00Z');
  assert.equal(
    isArticleDueForPublish({ status: 'SCHEDULED', scheduledAt: '2026-12-06T11:59:00Z', deletedAt: null }, nowMs),
    true
  );
  assert.equal(
    isArticleDueForPublish({ status: 'SCHEDULED', scheduledAt: '2026-12-06T12:00:00Z', deletedAt: null }, nowMs),
    true
  );
  assert.equal(
    isArticleDueForPublish({ status: 'SCHEDULED', scheduledAt: '2026-12-06T12:05:00Z', deletedAt: null }, nowMs),
    false
  );
  assert.equal(
    isArticleDueForPublish({ status: 'SCHEDULED', scheduledAt: '2026-12-06T11:00:00Z', deletedAt: '2026-12-06T11:30:00Z' }, nowMs),
    false
  );
  assert.equal(
    isArticleDueForPublish({ status: 'DRAFT', scheduledAt: '2026-12-06T11:00:00Z', deletedAt: null }, nowMs),
    false
  );
});

test('detectRedirectLoop prevents direct self-loops and multi-hop cycles', () => {
  const existing = [
    { fromSlug: 'berita-lama', toSlug: 'berita-baru', active: true },
    { fromSlug: 'berita-baru', toSlug: 'berita-terbaru', active: true },
  ];
  assert.equal(detectRedirectLoop(existing, 'sama', 'sama'), true);
  assert.equal(detectRedirectLoop(existing, 'berita-terbaru', 'berita-lama'), true);
  assert.equal(detectRedirectLoop(existing, 'berita-arsip', 'berita-terbaru'), false);
});

test('validateImageMagicBytes accepts genuine headers and rejects spoofed executables', () => {
  const fakeExeAsJpg = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00]);
  assert.equal(validateImageMagicBytes(fakeExeAsJpg, 'image/jpeg').valid, false);

  const validJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  assert.equal(validateImageMagicBytes(validJpeg, 'image/jpeg').valid, true);

  const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  assert.equal(validateImageMagicBytes(validPng, 'image/png').valid, true);
});

test('formatWibDate formats Jakarta timezone and isSafeHttpUrl blocks javascript:', () => {
  const formatted = formatWibDate('2026-12-05T05:00:00Z', { includeTime: true });
  assert.equal(formatted.includes('WIB'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('https://prabusakti.id/berita/uji'), true);
  assert.equal(isSafeHttpUrl('/berita/uji'), true);
});

test('resolveLoginEmail and extractUsernameDisplay support both plain usernames and real emails', () => {
  assert.equal(resolveLoginEmail('SuperAdmin'), 'superadmin@users.prabusakti.internal');
  assert.equal(resolveLoginEmail('redaksi.tim_01'), 'redaksi.tim_01@users.prabusakti.internal');
  assert.equal(resolveLoginEmail('Admin@PrabuSakti.id'), 'admin@prabusakti.id');

  assert.equal(isInternalUsernameEmail('superadmin@users.prabusakti.internal'), true);
  assert.equal(isInternalUsernameEmail('editor@prabusakti.id'), false);

  assert.equal(extractUsernameDisplay('superadmin@users.prabusakti.internal'), 'superadmin');
  assert.equal(extractUsernameDisplay('superadmin@users.prabusakti.internal', 'bos_redaksi'), 'bos_redaksi');
  assert.equal(extractUsernameDisplay('editor@prabusakti.id'), 'editor@prabusakti.id');
});

test('toAbsoluteUrl preserves external URLs, skips data URIs, and prefixes relative paths cleanly', () => {
  assert.equal(toAbsoluteUrl('https://res.cloudinary.com/demo/image.jpg', 'https://prabusakti.id'), 'https://res.cloudinary.com/demo/image.jpg');
  assert.equal(toAbsoluteUrl('/assets/logo.png', 'https://prabusakti.id/'), 'https://prabusakti.id/assets/logo.png');
  assert.equal(toAbsoluteUrl('assets/logo.png', 'https://prabusakti.id'), 'https://prabusakti.id/assets/logo.png');
  assert.equal(toAbsoluteUrl('data:image/webp;base64,UklGRh4AAABXRUJQVlA4', 'https://prabusakti.id'), '');
  assert.equal(toAbsoluteUrl(undefined, 'https://prabusakti.id'), '');
});

test('SEO XML and robots builders escape XML, filter sample docs, sort RSS newest-first, and filter news sitemap by 48h window', () => {
  const nowMs = Date.parse('2026-12-06T12:00:00Z');
  const robots = buildRobotsTxt('https://prabusakti.id');
  assert.equal(robots.includes('Disallow: /admin'), true);
  assert.equal(robots.includes('Sitemap: https://prabusakti.id/sitemap.xml'), true);

  const docs = [
    {
      title: 'Berita Arsip Lama',
      slug: 'berita-arsip-lama',
      excerpt: 'Sudah lebih dari 48 jam.',
      status: 'PUBLISHED',
      categorySlug: 'nasional',
      tagSlugs: ['ekonomi'],
      authorSlug: 'tim-redaksi',
      publishedAt: '2026-12-01T08:00:00Z',
      lastmod: '2026-12-01T08:00:00Z',
    },
    {
      title: 'Berita & Aksi <Terbaru>',
      slug: 'berita-aksi-terbaru',
      excerpt: 'Ringkasan berita <penting> & akurat.',
      status: 'PUBLISHED',
      categorySlug: 'nasional',
      tagSlugs: ['ekonomi', 'sosial'],
      authorSlug: 'penulis-nonaktif',
      publishedAt: '2026-12-06T08:00:00Z',
      lastmod: '2026-12-06T08:00:00Z',
    },
    {
      title: 'Berita Contoh Sample',
      slug: 'berita-contoh-sample',
      excerpt: 'Tidak boleh masuk sitemap atau RSS.',
      status: 'PUBLISHED',
      categorySlug: 'kategori-khusus-sample',
      tagSlugs: ['tag-khusus-sample'],
      authorSlug: 'penulis-tanpa-berita',
      isSample: true,
      publishedAt: '2026-12-06T10:00:00Z',
      lastmod: '2026-12-06T10:00:00Z',
    },
  ];

  const sitemap = buildSitemapXml('https://prabusakti.id', {
    articles: docs,
    categories: [
      { slug: 'nasional' },
      { slug: 'kategori-kosong' },
      { slug: 'kategori-khusus-sample' },
    ],
    tags: [
      { slug: 'ekonomi' },
      { slug: 'tag-sepi' },
      { slug: 'tag-khusus-sample' },
    ],
    authors: [
      { slug: 'tim-redaksi', active: true },
      { slug: 'penulis-nonaktif', active: false },
      { slug: 'penulis-tanpa-berita', active: true },
    ],
    socialActivities: [
      {
        slug: 'aksi-sosial-1',
        status: 'PUBLISHED',
        publicationConsentConfirmed: true,
      },
      {
        slug: 'aksi-tanpa-persetujuan',
        status: 'PUBLISHED',
        publicationConsentConfirmed: false,
      },
      {
        slug: 'aksi-contoh',
        status: 'PUBLISHED',
        publicationConsentConfirmed: true,
        isSample: true,
      },
    ],
  });
  assert.equal(sitemap.includes('https://prabusakti.id/berita/berita-aksi-terbaru'), true);
  assert.equal(sitemap.includes('https://prabusakti.id/berita/berita-arsip-lama'), true);
  assert.equal(sitemap.includes('berita-contoh-sample'), false);
  assert.equal(sitemap.includes('https://prabusakti.id/kategori/nasional'), true);
  assert.equal(sitemap.includes('kategori-kosong'), false);
  assert.equal(sitemap.includes('kategori-khusus-sample'), false);
  assert.equal(sitemap.includes('https://prabusakti.id/tag/ekonomi'), true);
  assert.equal(sitemap.includes('tag-sepi'), false);
  assert.equal(sitemap.includes('tag-khusus-sample'), false);
  assert.equal(sitemap.includes('https://prabusakti.id/penulis/tim-redaksi'), true);
  assert.equal(sitemap.includes('penulis-nonaktif'), false);
  assert.equal(sitemap.includes('penulis-tanpa-berita'), false);
  assert.equal(sitemap.includes('https://prabusakti.id/sosial/aksi-sosial-1'), true);
  assert.equal(sitemap.includes('aksi-tanpa-persetujuan'), false);
  assert.equal(sitemap.includes('aksi-contoh'), false);

  const newsSitemap = buildNewsSitemapXml('https://prabusakti.id', docs, nowMs);
  assert.equal(newsSitemap.includes('Berita &amp; Aksi &lt;Terbaru&gt;'), true);
  assert.equal(newsSitemap.includes('berita-arsip-lama'), false);
  assert.equal(newsSitemap.includes('berita-contoh-sample'), false);

  const rss = buildRssFeedXml('https://prabusakti.id', docs);
  assert.equal(rss.includes('<rss version="2.0">'), true);
  assert.equal(rss.includes('Berita &amp; Aksi &lt;Terbaru&gt;'), true);
  assert.equal(rss.includes('berita-contoh-sample'), false);
  // Newest article appears before older archive article in RSS
  assert.ok(rss.indexOf('berita-aksi-terbaru') < rss.indexOf('berita-arsip-lama'));

  // Hardening checks: invalid lastmod omitted, unsafe slugs skipped, duplicates deduplicated, canonical origin preserved
  const hardenedSitemap = buildSitemapXml('https://www.prabu-sakti.com', {
    articles: [
      {
        slug: 'artikel-valid',
        status: 'PUBLISHED',
        lastmod: '2026-12-20T08:01:32.134Z',
      },
      {
        slug: 'artikel-valid',
        status: 'PUBLISHED',
        lastmod: '2026-12-20T09:00:00.000Z',
      },
      {
        slug: 'artikel-tanggal-rusak',
        status: 'PUBLISHED',
        lastmod: 'not-a-valid-date',
      },
      {
        slug: 'slug dengan spasi',
        status: 'PUBLISHED',
        lastmod: '2026-12-20T08:00:00Z',
      },
      {
        slug: 'slug/injeksi',
        status: 'PUBLISHED',
        lastmod: '2026-12-20T08:00:00Z',
      },
    ],
    categories: [],
    tags: [],
    socialActivities: [],
  });
  assert.equal(hardenedSitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), true);
  assert.equal(hardenedSitemap.includes('vercel.app'), false);
  assert.equal(
    hardenedSitemap.match(/<loc>https:\/\/www\.prabu-sakti\.com\/berita\/artikel-valid<\/loc>/g)?.length,
    1
  );
  assert.equal(hardenedSitemap.includes('not-a-valid-date'), false);
  assert.equal(hardenedSitemap.includes('artikel-tanggal-rusak'), true);
  assert.equal(hardenedSitemap.includes('slug dengan spasi'), false);
  assert.equal(hardenedSitemap.includes('slug/injeksi'), false);

  const hardenedNews = buildNewsSitemapXml(
    'https://www.prabu-sakti.com',
    [
      {
        slug: 'berita-valid-duplikat',
        title: 'Berita Valid',
        status: 'PUBLISHED',
        publishedAt: '2026-12-06T08:00:00Z',
      },
      {
        slug: 'berita-valid-duplikat',
        title: 'Berita Valid Duplikat',
        status: 'PUBLISHED',
        publishedAt: '2026-12-06T09:00:00Z',
      },
      {
        slug: 'berita-masa-depan',
        title: 'Berita Terjadwal Salah Status',
        status: 'PUBLISHED',
        publishedAt: '2026-12-10T08:00:00Z',
      },
      {
        slug: 'berita-tanggal-rusak',
        title: 'Tanggal Rusak',
        status: 'PUBLISHED',
        publishedAt: 'invalid-date',
      },
    ],
    nowMs
  );
  assert.equal(
    hardenedNews.match(/<loc>https:\/\/www\.prabu-sakti\.com\/berita\/berita-valid-duplikat<\/loc>/g)?.length,
    1
  );
  assert.equal(hardenedNews.includes('berita-masa-depan'), false);
  assert.equal(hardenedNews.includes('berita-tanggal-rusak'), false);

  const hardenedRss = buildRssFeedXml('https://www.prabu-sakti.com', [
    {
      slug: 'rss-tanggal-rusak',
      title: 'RSS Tanpa Tanggal Valid',
      status: 'PUBLISHED',
      publishedAt: 'bukan-tanggal',
    },
  ]);
  assert.equal(hardenedRss.includes('Invalid Date'), false);
  assert.equal(hardenedRss.includes('https://www.prabu-sakti.com/berita/rss-tanggal-rusak'), true);
});

test('fetchPublicFirestoreCollection sends select projection and resolveXmlFeedHttpResponse returns 503 no-store on failure', async () => {
  let capturedBody = '';
  const mockOkFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    capturedBody = String(init?.body ?? '');
    return new Response(
      JSON.stringify([
        {
          document: {
            name: 'projects/p/databases/d/documents/articles/a1',
            fields: { slug: { stringValue: 'uji-artikel' } },
          },
        },
      ]),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const docs = await fetchPublicFirestoreCollection('articles', {
    selectFields: ['slug', 'status'],
    strict: true,
    fetchFn: mockOkFetch,
  });
  assert.equal(docs.length, 1);
  assert.equal(docs[0]?.slug?.stringValue, 'uji-artikel');
  const parsedBody = JSON.parse(capturedBody) as {
    structuredQuery?: { select?: { fields?: Array<{ fieldPath: string }> } };
  };
  assert.deepEqual(parsedBody.structuredQuery?.select?.fields, [
    { fieldPath: 'slug' },
    { fieldPath: 'status' },
  ]);

  const mockFailFetch = (async () =>
    new Response('Service Unavailable', { status: 503 })) as typeof fetch;
  await assert.rejects(
    () =>
      fetchPublicFirestoreCollection('articles', {
        selectFields: ['slug'],
        strict: true,
        fetchFn: mockFailFetch,
      }),
    /503/
  );

  const okRes = await resolveXmlFeedHttpResponse('sitemap', 'https://prabusakti.id', {
    sitemap: async () => '<urlset></urlset>',
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.contentType, 'application/xml');
  assert.equal(okRes.cacheControl, 'public, s-maxage=1800, stale-while-revalidate=3600');

  const errRes = await resolveXmlFeedHttpResponse('feed', 'https://prabusakti.id', {
    feed: async () => {
      throw new Error('Firestore timeout');
    },
  });
  assert.equal(errRes.status, 503);
  assert.equal(errRes.contentType, 'text/plain');
  assert.equal(errRes.cacheControl, 'no-store');
});

test('decodeFirestoreFields decodes Firestore REST string, boolean, number, timestamp, array, map, and null values', () => {
  assert.equal(decodeFirestoreValue({ nullValue: null }), null);
  assert.equal(decodeFirestoreValue(undefined), null);
  const decoded = decodeFirestoreFields({
    title: { stringValue: 'Berita Uji' },
    isBreaking: { booleanValue: true },
    readingTimeMinutes: { integerValue: '4' },
    score: { doubleValue: 99.5 },
    publishedAt: { timestampValue: '2026-12-06T10:00:00Z' },
    tagSlugs: { arrayValue: { values: [{ stringValue: 'nasional' }, { stringValue: 'ekonomi' }] } },
    meta: { mapValue: { fields: { verified: { booleanValue: true } } } },
    deletedAt: { nullValue: null },
  });
  assert.equal(decoded.title, 'Berita Uji');
  assert.equal(decoded.isBreaking, true);
  assert.equal(decoded.readingTimeMinutes, 4);
  assert.equal(decoded.score, 99.5);
  assert.equal(decoded.publishedAt, '2026-12-06T10:00:00Z');
  assert.deepEqual(decoded.tagSlugs, ['nasional', 'ekonomi']);
  assert.deepEqual(decoded.meta, { verified: true });
  assert.equal(decoded.deletedAt, null);
});

test('hasViewedArticleToday and markArticleViewedToday deduplicate per article per WIB day', () => {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };
  assert.equal(hasViewedArticleToday('art-1', '2026-12-07', storage), false);
  markArticleViewedToday('art-1', '2026-12-07', storage);
  assert.equal(hasViewedArticleToday('art-1', '2026-12-07', storage), true);
  assert.equal(hasViewedArticleToday('art-2', '2026-12-07', storage), false);
  assert.equal(hasViewedArticleToday('art-1', '2026-12-08', storage), false);
});

test('executeScheduledPublishing rejects unauthorized callers and returns 503 when service account is unconfigured', async () => {
  const prevSecret = process.env.CRON_SECRET;
  const prevSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  try {
    process.env.CRON_SECRET = 'test-cron-secret-123';
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

    const unauth = await executeScheduledPublishing(undefined);
    assert.equal(unauth.status, 401);
    assert.equal(unauth.body.ok, false);

    const unconfigured = await executeScheduledPublishing('Bearer test-cron-secret-123');
    assert.equal(unconfigured.status, 503);
    assert.equal(unconfigured.body.ok, false);
    assert.equal(unconfigured.body.mode, 'unconfigured-service-account');
  } finally {
    if (prevSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevSecret;
    if (prevSa === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    else process.env.FIREBASE_SERVICE_ACCOUNT_JSON = prevSa;
  }
});

test('validateMediaPayload enforces caller authentication, filename extension match, and magic bytes', async () => {
  clearRateBucketForTests();
  const jpegBase64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]).toString('base64');

  const noAuth = await validateMediaPayload(
    { filename: 'foto.jpg', mimeType: 'image/jpeg', sizeBytes: 1024, headerBase64: jpegBase64 },
    '127.0.0.1',
    undefined
  );
  assert.equal(noAuth.status, 401);

  const mockVerifier = async () => ({ ok: true as const, uid: 'staff-uid-1', role: 'EDITOR' });

  const mismatchExt = await validateMediaPayload(
    { filename: 'foto.png', mimeType: 'image/jpeg', sizeBytes: 1024, headerBase64: jpegBase64 },
    '127.0.0.1',
    'Bearer valid-mock-token',
    { tokenVerifier: mockVerifier }
  );
  assert.equal(mismatchExt.status, 400);

  const valid = await validateMediaPayload(
    { filename: 'foto.jpg', mimeType: 'image/jpeg', sizeBytes: 1024, headerBase64: jpegBase64 },
    '127.0.0.1',
    'Bearer valid-mock-token',
    { tokenVerifier: mockVerifier }
  );
  assert.equal(valid.status, 200);
  assert.equal(valid.body.valid, true);
});

test('processContactSubmission reports truthful persistence/email flags and checkRateLimit prunes expired entries', async () => {
  clearRateBucketForTests();
  const prevSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const prevResend = process.env.RESEND_API_KEY;
  try {
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.RESEND_API_KEY;

    const honeypotRes = await processContactSubmission(
      { name: 'Bot', email: 'bot@example.com', subject: 'Spam', message: 'Isi pesan spam panjang', honeypot: 'http://spam' },
      '10.0.0.1'
    );
    assert.equal(honeypotRes.status, 400);

    const okRes = await processContactSubmission(
      { name: 'Budi Santoso', email: 'budi@example.com', subject: 'Hak Jawab', message: 'Mohon verifikasi data pada berita kemarin.' },
      '10.0.0.2'
    );
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.ok, true);
    assert.equal(okRes.body.persistedByServer, false);
    assert.equal(okRes.body.emailNotified, false);
    assert.equal(okRes.body.emailConfigured, false);

    // Rate bucket pruning check
    for (let i = 0; i < 600; i++) {
      checkRateLimit(`expired-${i}`, 5, 1000, 1000);
    }
    checkRateLimit('fresh', 5, 1000, 5000);
    assert.ok(getRateBucketSize() < 10);
  } finally {
    if (prevSa === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    else process.env.FIREBASE_SERVICE_ACCOUNT_JSON = prevSa;
    if (prevResend === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResend;
  }
});

test('computeScaledImageDimensions, estimateDataUrlBytes, and imageUrlFieldSchema support compact media uploads safely', () => {
  assert.deepEqual(computeScaledImageDimensions(2400, 1600, 1200), { width: 1200, height: 800 });
  assert.deepEqual(computeScaledImageDimensions(800, 600, 1200), { width: 800, height: 600 });
  assert.equal(estimateDataUrlBytes('data:image/webp;base64,UklGRh4='), 5);

  assert.equal(imageUrlFieldSchema.safeParse('https://cdn.example.com/foto.jpg').success, true);
  assert.equal(imageUrlFieldSchema.safeParse('/assets/prabu-logo-192.png').success, true);
  assert.equal(
    imageUrlFieldSchema.safeParse('data:image/webp;base64,UklGRh4AAABXRUJQVlA4').success,
    true
  );
  assert.equal(imageUrlFieldSchema.safeParse('http://insecure.example.com/foto.jpg').success, false);
  assert.equal(imageUrlFieldSchema.safeParse('javascript:alert(1)').success, false);
  assert.equal(imageUrlFieldSchema.safeParse('data:text/html;base64,PHNjcmlwdD4=').success, false);

  const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0, 0, 0]);
  assert.equal(validateImageMagicBytes(pdfBytes, 'application/pdf').valid, true);
  assert.equal(validateImageMagicBytes(pdfBytes, 'image/jpeg').valid, false);
});

test('validateArticlePayloadForFirestore enforces Firestore Rules constraints including compact data images', async () => {
  const { isValidImageReferenceClient, validateArticlePayloadForFirestore } = await import('./editorial');

  assert.equal(isValidImageReferenceClient('https://cdn.example.com/foto.jpg'), true);
  assert.equal(isValidImageReferenceClient('/assets/prabu-logo-192.png'), true);
  assert.equal(isValidImageReferenceClient(`data:image/webp;base64,${'A'.repeat(180000)}`), true);
  assert.equal(isValidImageReferenceClient(`data:image/jpeg;base64,${'A'.repeat(205000)}`), false);
  assert.equal(isValidImageReferenceClient('http://insecure.example.com/a.jpg'), false);

  const basePayload = {
    id: 'art-1796639634912-byer1',
    title: 'Prabu Sakti Salurkan Bantuan Sembako dan Uang Tunai kepada Warga',
    slug: 'prabu-sakti-salurkan-bantuan-sembako-dan-uang-tunai-kepada-warga',
    subtitle: null,
    excerpt: 'Ketapang, Kabupaten Sampang, kegiatan penyaluran bantuan sosial bagi masyarakat.',
    contentHtml: '<p>SAMPANG, Prabu Sakti The Team menyalurkan paket sembako untuk warga.</p>',
    contentJson: '{"type":"doc"}',
    categoryId: 'cat-sosial',
    categorySlug: 'sosial',
    categoryName: 'Sosial',
    tagSlugs: [],
    tagNames: [],
    authorId: 'author-redaksi-contoh',
    authorUid: 'ic8SfaNRYZXQ2GiFXahUe5Btged2',
    authorName: 'Tim Redaksi Prabu Sakti',
    authorSlug: 'prabusakti',
    featuredImageUrl: `data:image/webp;base64,${'A'.repeat(150000)}`,
    featuredImageAlt: 'Penyaluran bantuan sosial di Sampang',
    readingTimeMinutes: 2,
  };

  assert.equal(validateArticlePayloadForFirestore(basePayload), null);
  assert.ok(
    validateArticlePayloadForFirestore({ ...basePayload, authorSlug: 'INVALID_SLUG' }) !== null
  );
  assert.ok(
    validateArticlePayloadForFirestore({
      ...basePayload,
      featuredImageUrl: 'http://insecure.example.com/photo.jpg',
    }) !== null
  );
  assert.ok(
    validateArticlePayloadForFirestore({ ...basePayload, contentHtml: '<p>Pendek</p>' }) !== null
  );
  assert.equal(
    validateArticlePayloadForFirestore({ ...basePayload, featuredImageCaption: 'A'.repeat(420) }),
    null
  );
  assert.ok(
    validateArticlePayloadForFirestore({ ...basePayload, featuredImageCaption: 'A'.repeat(501) }) !== null
  );
});

test('isSafeEditorImageUrl and sanitizeArticleHtml allow compact raster data images while blocking SVG/XSS', () => {
  const validWebp = `data:image/webp;base64,${'A'.repeat(120)}`;
  const validJpeg = `data:image/jpeg;base64,${'B'.repeat(120)}`;
  const svgPayload = 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+';

  assert.equal(isSafeEditorImageUrl('https://res.cloudinary.com/demo/sample.jpg'), true);
  assert.equal(isSafeEditorImageUrl('/assets/prabu-logo-192.png'), true);
  assert.equal(isSafeEditorImageUrl(validWebp), true);
  assert.equal(isSafeEditorImageUrl(svgPayload), false);
  assert.equal(isSafeEditorImageUrl('javascript:alert(1)'), false);

  const sanitized = sanitizeArticleHtml(
    `<p>Dokumentasi</p><img src="${validJpeg}" alt="Foto Lapangan" /><img src="${svgPayload}" alt="SVG Berbahaya" />`
  );
  assert.equal(sanitized.includes(validJpeg), true);
  assert.equal(sanitized.includes('image/svg+xml'), false);
  assert.equal(sanitized.includes('SVG Berbahaya'), false);
});

test('optimizeCloudinaryUrl and buildResponsiveImageProps generate responsive AVIF/WebP URLs safely', () => {
  const raw = 'https://res.cloudinary.com/gurizvn2/image/upload/v1796633002/c3bht1ixllcnmvtntgc3.jpg';
  assert.equal(
    optimizeCloudinaryUrl(raw, 768),
    'https://res.cloudinary.com/gurizvn2/image/upload/f_auto,q_auto,c_limit,w_768/v1796633002/c3bht1ixllcnmvtntgc3.jpg'
  );

  const responsive = buildResponsiveImageProps(raw, {
    widths: [480, 720, 1200],
    defaultWidth: 720,
    sizes: '(min-width: 1024px) 728px, 100vw',
  });
  assert.equal(
    responsive.src,
    'https://res.cloudinary.com/gurizvn2/image/upload/f_auto,q_auto,c_limit,w_720/v1796633002/c3bht1ixllcnmvtntgc3.jpg'
  );
  assert.ok(responsive.srcSet?.includes('w_480/v1796633002/c3bht1ixllcnmvtntgc3.jpg 480w'));
  assert.ok(responsive.srcSet?.includes('w_1200/v1796633002/c3bht1ixllcnmvtntgc3.jpg 1200w'));
  assert.equal(responsive.sizes, '(min-width: 1024px) 728px, 100vw');

  // Already transformed or non-Cloudinary URLs remain untouched
  const preTransformed =
    'https://res.cloudinary.com/gurizvn2/image/upload/f_webp,w_600/v123/sample.jpg';
  assert.equal(optimizeCloudinaryUrl(preTransformed, 900), preTransformed);
  assert.deepEqual(buildResponsiveImageProps('/assets/prabu-logo-96.png'), {
    src: '/assets/prabu-logo-96.png',
  });
});

test('isManagerPlaceholderText and stripManagerPlaceholderHtml remove internal placeholders cleanly', () => {
  assert.equal(isManagerPlaceholderText('[ISI OLEH PENGELOLA: Nama Redaksi]'), true);
  assert.equal(isManagerPlaceholderText('  [isi oleh pengelola - alamat kantor] '), true);
  assert.equal(isManagerPlaceholderText('Redaksi Prabu Sakti'), false);
  assert.equal(isManagerPlaceholderText(null), false);

  const html =
    '<p>Profil resmi portal berita.</p><p>[ISI OLEH PENGELOLA: Visi Misi Redaksi]</p><ul><li>[ISI OLEH PENGELOLA: Daftar Anggota]</li><li>Alamat Redaksi Resmi</li></ul>';
  const cleaned = stripManagerPlaceholderHtml(html);
  assert.equal(cleaned.includes('[ISI OLEH PENGELOLA'), false);
  assert.equal(cleaned.includes('Profil resmi portal berita.'), true);
  assert.equal(cleaned.includes('Alamat Redaksi Resmi'), true);
});

test('sanitizeArticleHtmlClient strips script/event/javascript payloads without sanitize-html dependency', () => {
  const dirty =
    '<p>Aman</p><script>alert(1)</script><p onclick="alert(2)"><a href="javascript:alert(3)">Klik</a></p>';
  const clean = sanitizeArticleHtmlClient(dirty);
  assert.equal(clean.includes('<script>'), false);
  assert.equal(clean.includes('onclick='), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.equal(clean.includes('Aman'), true);
});

test('getWibDateKeyServer formats Jakarta date and recordArticleViewServer validates IDs and skips bots/samples', async () => {
  clearRateBucketForTests();
  assert.equal(getWibDateKeyServer(new Date('2026-12-09T18:30:00Z')), '2026-12-10');

  const bad = await recordArticleViewServer({ articleId: 'bad/id!' }, '10.0.0.5');
  assert.equal(bad.status, 400);
  assert.equal(bad.body.ok, false);

  const sample = await recordArticleViewServer({ articleId: 'art-contoh-logistik' }, '10.0.0.5');
  assert.equal(sample.status, 200);
  assert.equal(sample.body.recorded, false);

  const bot = await recordArticleViewServer(
    { articleId: 'art-valid-123' },
    '10.0.0.5',
    'Mozilla/5.0 (compatible; Googlebot/2.1)'
  );
  assert.equal(bot.status, 200);
  assert.equal(bot.body.recorded, false);
});

test('isTrustedOriginHost and getRequestOrigin reject spoofed Host headers', () => {
  assert.equal(isTrustedOriginHost('prabusakti.vercel.app'), true);
  assert.equal(isTrustedOriginHost('localhost:3000'), true);
  assert.equal(isTrustedOriginHost('portal.prabusakti.id'), true);
  assert.equal(isTrustedOriginHost('prabu-sakti.com'), true);
  assert.equal(isTrustedOriginHost('www.prabu-sakti.com'), true);
  assert.equal(isTrustedOriginHost('evil.attacker.com'), false);
  assert.equal(isTrustedOriginHost('custom-news.id', 'custom-news.id,other.id'), true);

  const prevAppUrl = process.env.APP_URL;
  const prevSiteUrl = process.env.VITE_SITE_URL;
  const prevVercel = process.env.VERCEL;
  try {
    delete process.env.APP_URL;
    delete process.env.VITE_SITE_URL;
    delete process.env.VERCEL;

    const trusted = getRequestOrigin({
      headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'prabusakti.vercel.app' },
    });
    assert.equal(trusted, 'https://prabusakti.vercel.app');

    const customDomain = getRequestOrigin({
      headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'www.prabu-sakti.com' },
    });
    assert.equal(customDomain, 'https://www.prabu-sakti.com');

    const apexDomain = getRequestOrigin({
      headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'prabu-sakti.com' },
    });
    assert.equal(apexDomain, 'https://www.prabu-sakti.com');

    const spoofed = getRequestOrigin(
      { headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'evil.attacker.com' } },
      3000
    );
    assert.equal(spoofed, 'http://localhost:3000');

    // Stale vercel.app APP_URL / VITE_SITE_URL must NOT override real custom production domain
    process.env.APP_URL = 'https://prabusakti.vercel.app';
    process.env.VITE_SITE_URL = 'https://prabusakti.vercel.app';
    const wwwWithStaleEnv = getRequestOrigin({
      headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'www.prabu-sakti.com' },
    });
    assert.equal(wwwWithStaleEnv, 'https://www.prabu-sakti.com');

    const apexWithStaleEnv = getRequestOrigin({
      headers: { 'x-forwarded-proto': 'https', host: 'prabu-sakti.com' },
    });
    assert.equal(apexWithStaleEnv, 'https://www.prabu-sakti.com');

    // Apex APP_URL normalizes to canonical www origin even with spoofed host
    process.env.APP_URL = 'https://prabu-sakti.com/';
    const spoofedWithApexEnv = getRequestOrigin({
      headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'evil.attacker.com' },
    });
    assert.equal(spoofedWithApexEnv, 'https://www.prabu-sakti.com');
  } finally {
    if (prevAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prevAppUrl;
    if (prevSiteUrl === undefined) delete process.env.VITE_SITE_URL;
    else process.env.VITE_SITE_URL = prevSiteUrl;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  }
});

test('verifyAdminSetupCode enforces ADMIN_SETUP_CODE in production mode', () => {
  clearRateBucketForTests();
  const prevCode = process.env.ADMIN_SETUP_CODE;
  try {
    delete process.env.ADMIN_SETUP_CODE;
    const missingProd = verifyAdminSetupCode({ code: '' }, '10.0.0.9', {
      enforceSetupCodeInProd: true,
    });
    assert.equal(missingProd.status, 503);

    const devPreview = verifyAdminSetupCode({ code: '' }, '10.0.0.10', {
      enforceSetupCodeInProd: false,
    });
    assert.equal(devPreview.status, 200);

    process.env.ADMIN_SETUP_CODE = 'RedaksiAman2026!';
    const wrong = verifyAdminSetupCode({ code: 'salah' }, '10.0.0.11', {
      enforceSetupCodeInProd: true,
    });
    assert.equal(wrong.status, 403);

    const exact = verifyAdminSetupCode({ code: 'RedaksiAman2026!' }, '10.0.0.12', {
      enforceSetupCodeInProd: true,
    });
    assert.equal(exact.status, 200);
  } finally {
    if (prevCode === undefined) delete process.env.ADMIN_SETUP_CODE;
    else process.env.ADMIN_SETUP_CODE = prevCode;
  }
});

test('signCloudinaryParams, extractCloudinaryAssetInfo, and validateMediaPayload handle signed Cloudinary assets', async () => {
  clearRateBucketForTests();
  const sig = signCloudinaryParams({ folder: 'prabusakti-media', timestamp: 1700000000 }, 'secret123');
  assert.equal(sig.length, 40);
  assert.equal(
    sig,
    signCloudinaryParams({ timestamp: 1700000000, folder: 'prabusakti-media' }, 'secret123')
  );

  const imgInfo = extractCloudinaryAssetInfo(
    'https://res.cloudinary.com/demo-cloud/image/upload/f_auto,q_auto/v1700/prabusakti-media/foto_uji.webp',
    'demo-cloud'
  );
  assert.deepEqual(imgInfo, {
    cloudName: 'demo-cloud',
    resourceType: 'image',
    publicId: 'prabusakti-media/foto_uji',
  });

  const pdfInfo = extractCloudinaryAssetInfo(
    'https://res.cloudinary.com/demo-cloud/raw/upload/v1700/prabusakti-media/laporan.pdf',
    'demo-cloud'
  );
  assert.deepEqual(pdfInfo, {
    cloudName: 'demo-cloud',
    resourceType: 'raw',
    publicId: 'prabusakti-media/laporan.pdf',
  });

  assert.equal(
    extractCloudinaryAssetInfo(
      'https://res.cloudinary.com/other-cloud/image/upload/v1/foto.jpg',
      'demo-cloud'
    ),
    null
  );

  const prevCloud = process.env.CLOUDINARY_CLOUD_NAME;
  const prevKey = process.env.CLOUDINARY_API_KEY;
  const prevSecret = process.env.CLOUDINARY_API_SECRET;
  try {
    process.env.CLOUDINARY_CLOUD_NAME = 'demo-cloud';
    process.env.CLOUDINARY_API_KEY = 'key123';
    process.env.CLOUDINARY_API_SECRET = 'secret123';
    const jpegBase64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]).toString('base64');
    const signedRes = await validateMediaPayload(
      { filename: 'foto.jpg', mimeType: 'image/jpeg', sizeBytes: 1024, headerBase64: jpegBase64 },
      '10.0.0.21',
      'Bearer mock',
      { tokenVerifier: async () => ({ ok: true as const, uid: 'uid-1', role: 'EDITOR' }) }
    );
    assert.equal(signedRes.status, 200);
    const signedUpload = signedRes.body.signedUpload as Record<string, unknown>;
    assert.equal(signedUpload.cloudName, 'demo-cloud');
    assert.equal(signedUpload.folder, 'prabusakti-media');
    assert.equal(typeof signedUpload.signature, 'string');
  } finally {
    if (prevCloud === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
    else process.env.CLOUDINARY_CLOUD_NAME = prevCloud;
    if (prevKey === undefined) delete process.env.CLOUDINARY_API_KEY;
    else process.env.CLOUDINARY_API_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.CLOUDINARY_API_SECRET;
    else process.env.CLOUDINARY_API_SECRET = prevSecret;
  }
});

test('isValidGaMeasurementId and isValidGscVerificationToken validate formats strictly', () => {
  assert.equal(isValidGaMeasurementId('G-12345ABCDE'), true);
  assert.equal(isValidGaMeasurementId('GT-XYZ987'), true);
  assert.equal(isValidGaMeasurementId('<script>alert(1)</script>'), false);
  assert.equal(isValidGaMeasurementId(''), false);

  assert.equal(isValidGscVerificationToken('abcDEF_12345-xyz987654'), true);
  assert.equal(isValidGscVerificationToken('short'), false);
  assert.equal(isValidGscVerificationToken('bad token with spaces!'), false);
});

test('injectSeoIntoHtml replaces baseline head tags, escapes JSON-LD, and injects GA4/GSC cleanly without inline JS', async () => {
  const sampleHtml = `<!doctype html><html lang="id"><head>
    <meta charset="UTF-8" />
    <title>Old Title</title>
    <meta name="description" content="Old description" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="https://example.com/" />
    <meta property="og:title" content="Old" />
    <meta property="og:image" content="https://example.com/old.png" />
    <meta name="twitter:image" content="https://example.com/old.png" />
  </head><body><div id="root"></div></body></html>`;

  const homeSeo = await resolvePublicPageSeo('https://prabusakti.vercel.app', {
    kind: 'home',
    skipRemoteLookup: true,
  });
  assert.equal(homeSeo.kind, 'html');
  assert.equal(homeSeo.status, 200);
  assert.equal(
    homeSeo.meta.ogImage,
    `https://prabusakti.vercel.app${SERVER_DEFAULT_OG_IMAGE_PATH}`
  );
  assert.equal(homeSeo.meta.jsonLd[0]?.['@type'], 'NewsMediaOrganization');

  const injected = injectSeoIntoHtml(
    sampleHtml,
    {
      ...homeSeo.meta,
      title: 'Berita <Penting> — PRABU SAKTI',
      jsonLd: [{ '@type': 'NewsArticle', headline: 'Uji </script><script>alert(1)' }],
    },
    { gaId: 'G-TEST123456', gscToken: 'googleSiteVerifyToken_123456' }
  );

  assert.equal((injected.match(/rel="canonical"/g) ?? []).length, 1);
  assert.equal((injected.match(/name="description"/g) ?? []).length, 1);
  assert.equal(injected.includes('Old Title'), false);
  assert.equal(injected.includes('</script><script>alert(1)'), false);
  assert.equal(injected.includes('\\u003c/script\\u003e'), true);
  assert.equal(
    injected.includes('meta name="google-site-verification" content="googleSiteVerifyToken_123456"'),
    true
  );
  assert.equal(
    injected.includes('https://www.googletagmanager.com/gtag/js?id=G-TEST123456'),
    true
  );

  const searchSeo = await resolvePublicPageSeo('https://prabusakti.vercel.app', {
    kind: 'search',
    skipRemoteLookup: true,
  });
  assert.equal(searchSeo.kind, 'html');
  assert.equal(searchSeo.status, 200);
  assert.equal(searchSeo.meta.noindex, true);

  const notFoundSeo = await resolvePublicPageSeo('https://prabusakti.vercel.app', {
    kind: 'notfound',
    skipRemoteLookup: true,
  });
  assert.equal(notFoundSeo.kind, 'html');
  assert.equal(notFoundSeo.status, 404);
  assert.equal(notFoundSeo.meta.noindex, true);

  assert.equal(homeSeo.cacheControl, 'public, s-maxage=300, stale-while-revalidate=1800');
  assert.equal(searchSeo.cacheControl, 'public, s-maxage=600, stale-while-revalidate=1800');
  assert.equal(notFoundSeo.cacheControl, 'public, s-maxage=600, stale-while-revalidate=1800');

  const notFoundHtml = injectSeoIntoHtml(sampleHtml, notFoundSeo.meta);
  assert.equal(notFoundHtml.includes('content="noindex, nofollow"'), true);
  assert.equal(notFoundHtml.includes('application/ld+json'), false);

  const staticSeo = await resolvePublicPageSeo('https://prabusakti.vercel.app', {
    kind: 'static',
    slug: 'tentang-kami',
    skipRemoteLookup: true,
  });
  assert.equal(staticSeo.kind, 'html');
  assert.equal(staticSeo.status, 200);
  assert.equal(staticSeo.cacheControl, 'public, s-maxage=1800, stale-while-revalidate=86400');
});

test('checkServerHealth supports shallow checks and reports 200 or 503 for deep Firestore probe', async () => {
  const shallow = await checkServerHealth({ shallow: true });
  assert.equal(shallow.status, 200);
  assert.equal(shallow.body.ok, true);
  assert.equal(shallow.body.mode, 'shallow');

  const deepOk = await checkServerHealth({ probeFn: async () => true });
  assert.equal(deepOk.status, 200);
  assert.equal(deepOk.body.ok, true);
  assert.equal((deepOk.body.checks as Record<string, unknown>).firestore, 'ok');

  const deepDown = await checkServerHealth({ probeFn: async () => false });
  assert.equal(deepDown.status, 503);
  assert.equal(deepDown.body.ok, false);
  assert.equal((deepDown.body.checks as Record<string, unknown>).firestore, 'unavailable');

  const deepThrows = await checkServerHealth({
    probeFn: async () => {
      throw new Error('network down');
    },
  });
  assert.equal(deepThrows.status, 503);
  assert.equal(deepThrows.body.ok, false);
});

test('article editor helpers enforce 15-tag cap, future schedule, SEO tones, and slug conflict matching', () => {
  const fifteen = Array.from({ length: MAX_ARTICLE_TAGS }, (_, idx) => `tag-${idx + 1}`);
  const blockedAdd = canToggleArticleTag(fifteen, 'tag-16');
  assert.equal(blockedAdd.blocked, true);
  assert.equal(blockedAdd.nextSlugs.length, MAX_ARTICLE_TAGS);

  const removeOne = canToggleArticleTag(fifteen, 'tag-3');
  assert.equal(removeOne.blocked, false);
  assert.equal(removeOne.nextSlugs.length, MAX_ARTICLE_TAGS - 1);

  const now = Date.parse('2026-12-12T06:00:00Z');
  assert.ok(validateScheduledPublishAt('SCHEDULED', '', now));
  assert.ok(validateScheduledPublishAt('SCHEDULED', '2026-12-12T05:59:00Z', now));
  assert.equal(validateScheduledPublishAt('SCHEDULED', '2026-12-12T07:00:00Z', now), null);
  assert.equal(validateScheduledPublishAt('DRAFT', '', now), null);

  assert.equal(getSeoLengthTone(55, 60, 120), 'normal');
  assert.equal(getSeoLengthTone(75, 60, 120), 'warn');
  assert.equal(getSeoLengthTone(125, 60, 120), 'error');
  assert.equal(getSeoLengthTone(161, 160, 320), 'warn');

  const docs = [
    { id: 'art-1', slug: 'berita-lama', deletedAt: null },
    { id: 'art-2', slug: 'berita-hapus', deletedAt: '2026-12-01T00:00:00Z' },
  ];
  assert.equal(findSlugConflictId(docs, 'berita-lama'), 'art-1');
  assert.equal(findSlugConflictId(docs, 'berita-lama', 'art-1'), null);
  assert.equal(findSlugConflictId(docs, 'berita-hapus'), null);

  const baseInput = {
    title: 'Judul Berita Uji Redaksi',
    slug: 'judul-berita-uji-redaksi',
    excerpt: 'Ringkasan berita uji yang cukup panjang untuk validasi.',
    contentHtml: '<p>Isi berita uji redaksi yang valid dan informatif.</p>',
    categoryId: 'cat-nasional',
    authorId: 'auth-1',
    ogImageUrl: 'https://cdn.example.com/og.jpg',
    contentOrigin: 'NEWSROOM' as const,
    status: 'SCHEDULED' as const,
    isBreaking: false,
    isFeatured: false,
    isHeadline: false,
    scheduledAt: null,
  };
  assert.equal(articleFormSchema.safeParse(baseInput).success, false);
  const futureIso = new Date(Date.now() + 3600_000).toISOString();
  assert.equal(
    articleFormSchema.safeParse({ ...baseInput, scheduledAt: futureIso }).success,
    true
  );
  assert.equal(
    articleFormSchema.safeParse({
      ...baseInput,
      scheduledAt: futureIso,
      ogImageUrl: 'javascript:alert(1)',
    }).success,
    false
  );
});

test('lazyWithRetry helpers detect chunk load errors, retry transient failures, and guard reload loops', async () => {
  assert.equal(
    isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://example.com/assets/AdminArticleEditor-abc.js')),
    true
  );
  assert.equal(
    isChunkLoadError(Object.assign(new Error('Loading chunk 42 failed.'), { name: 'ChunkLoadError' })),
    true
  );
  assert.equal(isChunkLoadError(new Error('Normal validation error')), false);

  let transientCalls = 0;
  const recovered = await loadWithRetry(
    async () => {
      transientCalls += 1;
      if (transientCalls === 1) {
        throw new Error('Network hiccup');
      }
      return 'ok';
    },
    { retryDelayMs: 0 }
  );
  assert.equal(recovered, 'ok');
  assert.equal(transientCalls, 2);

  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };

  assert.equal(canAttemptChunkReload(storage, 100_000), true);
  let reloadedCount = 0;
  const mod = await loadWithRetry(
    async () => {
      throw new TypeError('Failed to fetch dynamically imported module: /assets/AdminArticleEditor-old.js');
    },
    {
      retryDelayMs: 0,
      storage,
      nowMs: () => 100_000,
      onChunkReload: () => {
        reloadedCount += 1;
      },
    }
  ).catch(() => 'reloaded-fallback');
  assert.equal(mod, 'reloaded-fallback');
  assert.equal(reloadedCount, 1);
  assert.equal(canAttemptChunkReload(storage, 105_000), false);
  assert.equal(canAttemptChunkReload(storage, 120_000), true);

  markChunkReloadAttempt(storage, 200_000);
  await assert.rejects(
    loadWithRetry(
      async () => {
        throw new TypeError('Failed to fetch dynamically imported module: /assets/AdminArticleEditor-old.js');
      },
      {
        retryDelayMs: 0,
        storage,
        nowMs: () => 205_000,
        onChunkReload: () => {
          reloadedCount += 1;
        },
      }
    ),
    /Failed to fetch dynamically imported module/
  );
  assert.equal(reloadedCount, 1);
});

test('WIB datetime helpers round-trip explicitly as UTC+7 independent of host timezone', () => {
  assert.equal(toWibDateTimeLocalInput('2026-12-20T02:30:00.000Z'), '2026-12-20T09:30');
  assert.equal(parseWibDateTimeLocalInput('2026-12-20T09:30'), '2026-12-20T02:30:00.000Z');
  assert.equal(parseWibDateTimeLocalInput('2026-12-20T02:30:00.000Z'), '2026-12-20T02:30:00.000Z');
  assert.equal(parseWibDateTimeLocalInput('invalid-date'), null);
  assert.equal(toWibDateTimeLocalInput(''), '');

  const nowMs = Date.parse('2026-12-20T02:00:00.000Z'); // 09:00 WIB
  assert.equal(validateScheduledPublishAt('SCHEDULED', '2026-12-20T09:30', nowMs), null);
  assert.match(
    validateScheduledPublishAt('SCHEDULED', '2026-12-20T08:59', nowMs) ?? '',
    /mendatang/
  );
});

test('canonical URL validation, all-tag checks, payload byte guard, and fallback seed metadata pass posting preflight', () => {
  assert.equal(isValidCanonicalUrl(''), true);
  assert.equal(isValidCanonicalUrl('https://prabusakti.vercel.app/berita/uji-coba'), true);
  assert.equal(isValidCanonicalUrl('javascript:alert(1)'), false);
  assert.equal(isValidCanonicalUrl('bukan-url'), false);

  const validCanonical = articleFormSchema.safeParse({
    title: 'Judul Berita Uji Validasi Lengkap',
    slug: 'judul-berita-uji-validasi-lengkap',
    excerpt: 'Ringkasan berita minimal sepuluh karakter untuk uji validasi.',
    contentHtml: '<p>Paragraf isi berita lengkap yang sudah melewati panjang minimal dua puluh karakter.</p>',
    categoryId: INITIAL_CATEGORIES[0].id,
    authorId: INITIAL_AUTHORS[0].id,
    canonicalUrl: 'javascript:alert(1)',
    contentOrigin: 'NEWSROOM',
    status: 'DRAFT',
    isBreaking: false,
    isFeatured: false,
    isHeadline: false,
  });
  assert.equal(validCanonical.success, false);

  const seedPayload = {
    id: 'art-1700000000-abcde',
    title: 'Judul Berita Uji Validasi Lengkap',
    slug: 'judul-berita-uji-validasi-lengkap',
    excerpt: 'Ringkasan berita minimal sepuluh karakter untuk uji validasi.',
    contentHtml: '<p>Paragraf isi berita lengkap yang sudah melewati panjang minimal dua puluh karakter.</p>',
    categoryId: INITIAL_CATEGORIES[0].id,
    categorySlug: INITIAL_CATEGORIES[0].slug,
    categoryName: INITIAL_CATEGORIES[0].name,
    tagSlugs: [INITIAL_TAGS[0].slug],
    tagNames: [INITIAL_TAGS[0].name],
    authorId: INITIAL_AUTHORS[0].id,
    authorUid: 'editor-uid-123',
    authorName: INITIAL_AUTHORS[0].name,
    authorSlug: INITIAL_AUTHORS[0].slug,
    readingTimeMinutes: 1,
  };
  assert.equal(validateArticlePayloadForFirestore(seedPayload), null);

  assert.match(
    validateArticlePayloadForFirestore({
      ...seedPayload,
      tagSlugs: ['valid-tag', 'x'.repeat(81)],
      tagNames: ['Valid Tag', 'Invalid Tag'],
    }) ?? '',
    /slug tag/i
  );

  assert.match(
    validateArticlePayloadForFirestore({
      ...seedPayload,
      tagSlugs: ['valid-tag', 'valid-tag-2'],
      tagNames: ['Valid Tag', 'y'.repeat(81)],
    }) ?? '',
    /nama tag/i
  );

  const bigDataImg = `data:image/webp;base64,${'A'.repeat(190_000)}`;
  const hugePayload = {
    ...seedPayload,
    contentHtml: `<p>${'A'.repeat(195_000)}</p>`,
    contentJson: 'B'.repeat(245_000),
    featuredImageUrl: bigDataImg,
    ogImageUrl: bigDataImg,
  };
  assert.ok(estimateArticlePayloadBytes(hugePayload) < MAX_ARTICLE_PAYLOAD_BYTES);

  const overflowPayload = {
    ...seedPayload,
    contentHtml: `<p>${'A'.repeat(195_000)}</p>`,
    contentJson: 'B'.repeat(245_000),
    featuredImageUrl: `data:image/webp;base64,${'A'.repeat(199_900)}`,
    ogImageUrl: `data:image/webp;base64,${'A'.repeat(199_900)}`,
    subtitle: 'S'.repeat(300),
    excerpt: 'E'.repeat(500),
    seoDescription: 'D'.repeat(320),
    sourceAttribution: 'A'.repeat(200),
    featuredImageCaption: 'C'.repeat(500),
  };
  assert.ok(estimateArticlePayloadBytes(overflowPayload) < MAX_ARTICLE_PAYLOAD_BYTES);

  // Explicit over-limit byte guard test (simulating oversized payload)
  const overLimitPayload = {
    ...seedPayload,
    contentHtml: `<p>${'A'.repeat(199_000)}</p>`,
    contentJson: 'B'.repeat(250_000),
    featuredImageUrl: `data:image/webp;base64,${'C'.repeat(199_900)}`,
    ogImageUrl: `data:image/webp;base64,${'D'.repeat(199_900)}`,
    tagSlugs: Array.from({ length: 15 }, (_, i) => `t${i}-${'x'.repeat(75)}`),
    tagNames: Array.from({ length: 15 }, (_, i) => `N${i}-${'y'.repeat(75)}`),
  };
  assert.ok(estimateArticlePayloadBytes(overLimitPayload) > 840_000);
});

test('inline bootstrap caps payload size, hero preload adds dynamic preconnect safely, and SSR shell escapes XSS', () => {
  const articles = Array.from({ length: 20 }, (_, i) => ({
    id: `art-${i + 1}`,
    slug: `berita-${i + 1}`,
    title: `Berita Nomor ${i + 1}`,
    contentOrigin: i === 15 ? 'NEWSROOM' : 'ORGANIZATION',
    isHeadline: i === 15,
    featuredImageUrl: 'https://cloud.jpnn.com/photo/sample.jpg',
    excerpt: 'Ringkasan singkat.',
    categoryName: 'Politik',
    categorySlug: 'politik',
    authorName: 'Redaksi',
    authorSlug: 'redaksi',
    publishedAt: '2026-12-20T02:00:00.000Z',
    readingTimeMinutes: 2,
  }));
  const activities = Array.from({ length: 10 }, (_, i) => ({
    id: `act-${i + 1}`,
    slug: `aksi-${i + 1}`,
  }));
  const viewTotals = Object.fromEntries(articles.map((a, i) => [a.id, i + 1]));

  const hero = selectBootstrapHeroArticle(articles);
  assert.equal(hero?.id, 'art-16');

  const compact = buildInlineBootstrapPayload(
    { ok: true, articles, socialActivities: activities, viewTotals },
    { focusArticleSlug: 'berita-19' }
  );
  assert.equal((compact.articles as unknown[]).length, 12);
  assert.equal((compact.socialActivities as unknown[]).length, 6);
  assert.equal(compact.truncated, true);
  assert.equal(
    (compact.articles as Array<{ slug: string }>).some((a) => a.slug === 'berita-19'),
    true
  );
  assert.equal(
    (compact.articles as Array<{ id: string }>).some((a) => a.id === 'art-16'),
    true
  );

  // External hero image gets preconnect + referrerPolicy; Cloudinary gets responsive srcSet
  const externalHint = buildHeroPreloadImageHint(
    'https://cloud.jpnn.com/photo/sample.jpg',
    '(min-width: 1280px) 728px, 100vw',
    'https://www.prabu-sakti.com'
  );
  assert.equal(externalHint?.preconnectOrigin, 'https://cloud.jpnn.com');
  assert.equal(externalHint?.referrerPolicy, 'no-referrer');
  assert.equal(externalHint?.imageSrcSet, undefined);

  const cldHint = buildHeroPreloadImageHint(
    'https://res.cloudinary.com/gurizvn2/image/upload/v1796633002/c3bht1ixllcnmvtntgc3.jpg',
    '(min-width: 1280px) 728px, 100vw',
    'https://www.prabu-sakti.com'
  );
  assert.equal(cldHint?.preconnectOrigin, undefined);
  assert.ok(cldHint?.href.includes('f_auto,q_auto,c_limit,w_768/'));
  assert.ok(cldHint?.imageSrcSet?.includes('w_1200/'));
  assert.equal(buildHeroPreloadImageHint('data:image/png;base64,abc', '100vw', 'https://www.prabu-sakti.com'), null);
  assert.equal(buildHeroPreloadImageHint('javascript:alert(1)', '100vw', 'https://www.prabu-sakti.com'), null);

  const xssHero = {
    ...articles[0],
    title: 'Judul <script>alert(1)</script> & Uji',
    excerpt: 'Ringkasan "</script>aman',
  };
  const ssrShell = buildHomeSsrShellHtml({
    tagline: 'Portal Berita',
    breakingEnabled: true,
    hero: xssHero,
    preloadImage: externalHint,
  });
  assert.equal(ssrShell.includes('<script>alert(1)</script>'), false);
  assert.equal(ssrShell.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), true);
  assert.equal(ssrShell.includes('fetchpriority="high"'), true);
  assert.equal(ssrShell.includes('referrerpolicy="no-referrer"'), true);

  const template = `<!doctype html><html><head><link rel="preconnect" href="https://res.cloudinary.com" /><title>Old</title></head><body><div id="root"></div></body></html>`;
  const finalHtml = injectSeoIntoHtml(
    template,
    {
      title: 'PRABU SAKTI',
      description: 'Portal',
      canonicalUrl: 'https://www.prabu-sakti.com/',
      ogType: 'website',
      ogImage: 'https://www.prabu-sakti.com/assets/prabu-og-default.jpg',
      noindex: false,
      jsonLd: [],
    },
    undefined,
    {
      preloadImage: externalHint,
      inlineBootstrap: { ok: true, poison: '</script><script>alert(1)' },
      ssrShellHtml: ssrShell,
    }
  );
  assert.equal(finalHtml.includes('<link rel="preconnect" href="https://cloud.jpnn.com" />'), true);
  assert.equal(
    finalHtml.includes(
      '<link rel="preload" as="image" fetchpriority="high" href="https://cloud.jpnn.com/photo/sample.jpg" referrerpolicy="no-referrer" />'
    ),
    true
  );
  assert.equal(finalHtml.includes('id="__PRABU_BOOTSTRAP__" type="application/json"'), true);
  assert.equal(finalHtml.includes('</script><script>alert(1)'), false);
  assert.equal(finalHtml.includes('\\u003c/script\\u003e'), true);
  assert.equal(finalHtml.includes('<div id="root"><div class="min-h-dvh'), true);
});

test('firestore.rules isValidArticle keys and featuredImageCaption limit stay synced with articlesService.ts and firebase-blueprint.json', async () => {
  const fs = await import('node:fs');
  const rules = fs.readFileSync('firestore.rules', 'utf8');
  const svc = fs.readFileSync('src/services/firestore/articlesService.ts', 'utf8');
  const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf8')) as {
    entities: { Article: { properties: Record<string, { maxLength?: number }>; required: string[] } };
  };

  const hasOnlyMatch = rules.match(/function isValidArticle[\s\S]*?hasOnly\(\[([\s\S]*?)\]\)/);
  const hasAllMatch = rules.match(/function isValidArticle[\s\S]*?hasAll\(\[([\s\S]*?)\]\)/);
  assert.ok(hasOnlyMatch && hasAllMatch);

  const parseRuleKeys = (raw: string) => [...raw.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const hasOnly = parseRuleKeys(hasOnlyMatch[1]);
  const hasAll = parseRuleKeys(hasAllMatch[1]);

  const editableMatch = svc.match(/const editableFields = \{([\s\S]*?)\n    \};/);
  assert.ok(editableMatch);
  const editableKeys = [...editableMatch[1].matchAll(/^      ([a-zA-Z0-9_]+)(?::|,)/gm)].map(
    (m) => m[1]
  );
  const createKeys = [...new Set([...editableKeys, 'id', 'authorUid', 'publishedAt', 'createdAt', 'updatedAt'])];

  assert.deepEqual(
    createKeys.filter((k) => !hasOnly.includes(k)),
    []
  );
  assert.deepEqual(
    hasAll.filter((k) => !createKeys.includes(k)),
    []
  );
  assert.deepEqual(
    blueprint.entities.Article.required.filter((k) => !hasAll.includes(k)),
    []
  );

  // Ensure caption and alt limits match across rules and blueprint
  assert.equal(rules.includes("optionalString(data, 'featuredImageCaption', 500)"), true);
  assert.equal(blueprint.entities.Article.properties.featuredImageCaption?.maxLength, 500);
  assert.equal(rules.includes("optionalString(data, 'featuredImageAlt', 250)"), true);
  assert.equal(blueprint.entities.Article.properties.featuredImageAlt?.maxLength, 250);
  assert.equal(rules.includes("optionalString(data, 'seoDescription', 320)"), true);
  assert.equal(blueprint.entities.Article.properties.seoDescription?.maxLength, 320);

  // Verify the exact failing payload lengths from art-1797870953432-bz9uf pass preflight validation
  assert.equal(
    validateArticlePayloadForFirestore({
      id: 'art-1797870953432-bz9uf',
      title: 'A'.repeat(96),
      slug: 'a'.repeat(95),
      excerpt: 'E'.repeat(137),
      contentHtml: `<p>${'B'.repeat(1289)}</p>`,
      contentJson: 'J'.repeat(1686),
      categoryId: 'cat-sosial',
      categorySlug: 'sosial',
      categoryName: 'Sosial',
      tagSlugs: ['aksi-sosial'],
      tagNames: ['Aksi Sosial'],
      authorId: 'author-redaksi-contoh',
      authorUid: 'ic8SfaNRYZXQ2GiFXahUe5Btged2',
      authorName: 'Tim Redaksi Prabu Sakti',
      authorSlug: 'prabusakti',
      featuredImageUrl: `https://res.cloudinary.com/gurizvn2/image/upload/v1797870953/${'x'.repeat(21)}.jpg`,
      featuredImageAlt: 'A'.repeat(105),
      featuredImageCaption: 'C'.repeat(138),
      sourceAttribution: null,
      seoTitle: null,
      seoDescription: 'S'.repeat(153),
      focusKeyword: 'K'.repeat(20),
      canonicalUrl: null,
      ogImageUrl: null,
      readingTimeMinutes: 2,
    }),
    null
  );
});

test('buildArticleSsrShellHtml renders semantic article markup and escapes untrusted HTML safely', () => {
  const html = buildArticleSsrShellHtml({
    tagline: 'Portal Berita Independen',
    article: {
      slug: 'uji-artikel-seo',
      title: 'Judul Berita <script>alert(1)</script>',
      excerpt: 'Ringkasan berita terverifikasi untuk pembaca.',
      categoryName: 'Sosial',
      categorySlug: 'sosial',
      authorName: 'Tim Redaksi',
      authorSlug: 'prabusakti',
      contentOrigin: 'ORGANIZATION',
      publishedAt: '2026-12-21T17:15:29.133Z',
      readingTimeMinutes: 2,
      featuredImageAlt: 'Foto ilustrasi kegiatan sosial',
      featuredImageCaption: 'Caption <img src=x onerror=alert(1)>',
    },
    preloadImage: {
      href: 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_768/sample.jpg',
      referrerPolicy: 'no-referrer',
    },
  });

  assert.equal(html.includes('<article '), true);
  assert.equal(html.includes('<h1 '), true);
  assert.equal(html.includes('datetime="2026-12-21T17:15:29.133Z"'), true);
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.equal(html.includes('<img src=x onerror=alert(1)>'), false);
  assert.equal(html.includes('Tim Redaksi'), true);
  assert.equal(html.includes('href="/kategori/sosial"'), true);
});

test('news ticker speed scales comfortably across mobile, tablet, and desktop and clamps extremes', () => {
  assert.equal(getTickerSpeedPxPerSecond(375), 42);
  assert.equal(getTickerSpeedPxPerSecond(768), 50);
  assert.equal(getTickerSpeedPxPerSecond(1440), 58);

  const mobileDuration = computeTickerDurationSeconds(3200, 390);
  const tabletDuration = computeTickerDurationSeconds(3200, 768);
  const desktopDuration = computeTickerDurationSeconds(3200, 1440);
  assert.equal(mobileDuration > tabletDuration, true);
  assert.equal(tabletDuration > desktopDuration, true);
  assert.equal(mobileDuration, 76.2);
  assert.equal(tabletDuration, 64);
  assert.equal(desktopDuration, 55.2);

  assert.equal(computeTickerDurationSeconds(200, 1280), 18);
  assert.equal(computeTickerDurationSeconds(25000, 390), 180);
  assert.equal(computeTickerDurationSeconds(0, 1280), 60);
});









