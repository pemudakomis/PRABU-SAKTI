import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildArticleSsrShellHtml,
  buildHomeSsrShellHtml,
  checkServerHealth,
  formatSeoTitleServer,
  injectSeoIntoHtml,
  optimizeServerCloudinaryOgUrl,
  resolveAbsoluteServerImageUrl,
} from '../../api/_lib/seoHtml';
import {
  formatSeoTitle,
  isExternalThirdPartyImageUrl,
  optimizeCloudinaryOgUrl,
  resolveArticleSeoFlags,
} from './editorialLite';
import {
  buildClippingFilename,
  CLIPPING_TEMPLATE_HEIGHT,
  CLIPPING_TEMPLATE_WIDTH,
  computeClippingBannerWords,
  condenseClippingBlocks,
  formatClippingFooterDate,
  parseArticleHtmlToBlocks,
  resolveClippingPhotoUrl,
  splitSentences,
  wrapInlineRuns,
} from './articleClippingLayout';
import { classifyWebVitalRating, formatErrorReport } from './observability';

test('checkServerHealth supports shallow mode without touching Firestore and deep mode with bounded status', async () => {
  const shallow = await checkServerHealth({
    shallow: true,
    probeFn: async () => {
      throw new Error('Must not be called in shallow mode');
    },
  });
  assert.equal(shallow.status, 200);
  assert.equal(shallow.body.ok, true);
  assert.equal(shallow.body.mode, 'shallow');

  const deepOk = await checkServerHealth({ probeFn: async () => true });
  assert.equal(deepOk.status, 200);
  assert.equal(deepOk.body.ok, true);
  assert.equal(deepOk.body.mode, 'deep');
  assert.deepEqual(deepOk.body.checks, { firestore: 'ok' });
  assert.equal(typeof deepOk.body.latencyMs, 'number');

  const deepFail = await checkServerHealth({ probeFn: async () => false });
  assert.equal(deepFail.status, 503);
  assert.equal(deepFail.body.ok, false);
  assert.deepEqual(deepFail.body.checks, { firestore: 'unavailable' });

  const deepThrow = await checkServerHealth({
    probeFn: async () => {
      throw new Error('network timeout');
    },
  });
  assert.equal(deepThrow.status, 503);
  assert.equal(deepThrow.body.ok, false);
});

test('classifyWebVitalRating applies official Core Web Vitals thresholds accurately', () => {
  assert.equal(classifyWebVitalRating('LCP', 2000), 'good');
  assert.equal(classifyWebVitalRating('LCP', 2500), 'good');
  assert.equal(classifyWebVitalRating('LCP', 3200), 'needs-improvement');
  assert.equal(classifyWebVitalRating('LCP', 4200), 'poor');

  assert.equal(classifyWebVitalRating('CLS', 0.05), 'good');
  assert.equal(classifyWebVitalRating('CLS', 0.15), 'needs-improvement');
  assert.equal(classifyWebVitalRating('CLS', 0.3), 'poor');

  assert.equal(classifyWebVitalRating('INP', 120), 'good');
  assert.equal(classifyWebVitalRating('INP', 350), 'needs-improvement');
  assert.equal(classifyWebVitalRating('INP', 600), 'poor');

  assert.equal(classifyWebVitalRating('FCP', 1200), 'good');
  assert.equal(classifyWebVitalRating('FCP', 2400), 'needs-improvement');
  assert.equal(classifyWebVitalRating('FCP', 3500), 'poor');

  assert.equal(classifyWebVitalRating('TTFB', 500), 'good');
  assert.equal(classifyWebVitalRating('TTFB', 1200), 'needs-improvement');
  assert.equal(classifyWebVitalRating('TTFB', 2000), 'poor');

  assert.equal(classifyWebVitalRating('LCP', Number.NaN), 'poor');
  assert.equal(classifyWebVitalRating('CLS', -1), 'poor');
});

test('formatErrorReport sanitizes source and truncates oversized error messages', () => {
  const err = new Error(`Boom ${'x'.repeat(300)}`);
  const report = formatErrorReport(err, 'ErrorBoundary<script>', true);
  assert.equal(report.source, 'ErrorBoundaryscript');
  assert.equal(report.fatal, true);
  assert.equal(report.description.length <= 150, true);
  assert.equal(report.description.startsWith('Error: Boom '), true);

  const fallback = formatErrorReport(null, '', false);
  assert.equal(fallback.source, 'runtime');
  assert.equal(fallback.description, 'Unknown runtime error');
});

test('isExternalThirdPartyImageUrl distinguishes Cloudinary/own assets from external hotlinks', () => {
  assert.equal(isExternalThirdPartyImageUrl('https://cloud.jpnn.com/photo/abc.jpg'), true);
  assert.equal(isExternalThirdPartyImageUrl('http://cdn.example.org/img.png'), true);

  assert.equal(
    isExternalThirdPartyImageUrl('https://res.cloudinary.com/gurizvn2/image/upload/v1/sample.jpg'),
    false
  );
  assert.equal(isExternalThirdPartyImageUrl('https://www.prabu-sakti.com/assets/prabu-og-default.jpg'), false);
  assert.equal(isExternalThirdPartyImageUrl('https://prabu-sakti.com/assets/prabu-logo-192.webp'), false);
  assert.equal(isExternalThirdPartyImageUrl('/assets/prabu-og-default.jpg'), false);
  assert.equal(isExternalThirdPartyImageUrl('data:image/webp;base64,AAAA'), false);
  assert.equal(isExternalThirdPartyImageUrl(''), false);
  assert.equal(isExternalThirdPartyImageUrl('not-a-valid-url'), false);
});

test('vercel.json keeps /admin noindex headers, security headers, and XML feed rewrites', () => {
  const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8')) as {
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    rewrites: Array<{ source: string; destination: string }>;
  };

  for (const adminPath of ['/admin', '/admin/(.*)']) {
    const entry = vercel.headers.find((h) => h.source === adminPath);
    assert.ok(entry, `Expected headers entry for ${adminPath}`);
    assert.ok(
      entry.headers.some((h) => h.key === 'X-Robots-Tag' && h.value.includes('noindex')),
      `Expected X-Robots-Tag noindex on ${adminPath}`
    );
  }

  for (const [source, destination] of [
    ['/sitemap.xml', '/api/seo?type=sitemap'],
    ['/news-sitemap.xml', '/api/seo?type=news-sitemap'],
    ['/feed.xml', '/api/seo?type=feed'],
  ]) {
    assert.equal(
      vercel.rewrites.some((r) => r.source === source && r.destination === destination),
      true,
      `Expected rewrite ${source} -> ${destination}`
    );
  }
});

test('public/assets/aistudio contains no leftover debug artifacts and publicBootstrap keeps read caps', () => {
  if (fs.existsSync('public/assets/aistudio')) {
    const files = fs.readdirSync('public/assets/aistudio').filter((f) => !f.startsWith('.'));
    assert.deepEqual(files, []);
  }

  const bootstrapSrc = fs.readFileSync('api/_lib/publicBootstrap.ts', 'utf8');
  assert.equal(bootstrapSrc.includes('BOOTSTRAP_CACHE_TTL_MS = 300_000'), true);
  assert.equal(bootstrapSrc.includes('VIEW_TOTALS_CACHE_TTL_MS = 900_000'), true);
  assert.equal(bootstrapSrc.includes('ARTICLE_VIEW_DAILY_SCAN_LIMIT = 120'), true);
});

test('formatSeoTitle and formatSeoTitleServer keep all live article titles within 60 chars cleanly', () => {
  const shortTitle = 'Rakernas PKDI 2026 di Surabaya';
  const mediumTitle = 'Prabu Sakti The Team Gelar Silaturahmi Bulanan di Sampang';
  const longTitle =
    'Prabu Sakti Salurkan Bantuan Sembako dan Uang Tunai kepada Warga di Ketapang Sampang';

  assert.equal(formatSeoTitle(shortTitle, 'PRABU SAKTI'), 'Rakernas PKDI 2026 di Surabaya — PRABU SAKTI');
  assert.equal(formatSeoTitleServer(shortTitle, 'PRABU SAKTI'), 'Rakernas PKDI 2026 di Surabaya — PRABU SAKTI');

  assert.equal(formatSeoTitle(mediumTitle, 'PRABU SAKTI'), mediumTitle);
  assert.equal(formatSeoTitleServer(mediumTitle, 'PRABU SAKTI'), mediumTitle);

  const clientLong = formatSeoTitle(longTitle, 'PRABU SAKTI');
  const serverLong = formatSeoTitleServer(longTitle, 'PRABU SAKTI');
  assert.equal(clientLong, serverLong);
  assert.equal(clientLong.length <= 60, true);
  assert.equal(clientLong.endsWith('kepada'), false);
  assert.equal(clientLong, 'Prabu Sakti Salurkan Bantuan Sembako dan Uang Tunai');
});

test('SSR home and article shells avoid duplicate H1, include H2 headings, and emit rich internal links', () => {
  const articles = [
    {
      slug: 'artikel-satu',
      title: 'Judul Artikel Utama Pertama',
      excerpt: 'Ringkasan artikel pertama.',
      categoryName: 'Sosial',
      categorySlug: 'sosial',
      authorName: 'Tim Redaksi',
      authorSlug: 'prabusakti',
    },
    {
      slug: 'artikel-dua',
      title: 'Judul Artikel Kedua',
      excerpt: 'Ringkasan artikel kedua.',
      categoryName: 'Politik',
      categorySlug: 'politik',
      authorName: 'Tim Redaksi',
      authorSlug: 'prabusakti',
    },
    {
      slug: 'artikel-tiga',
      title: 'Judul Artikel Ketiga',
      excerpt: 'Ringkasan artikel ketiga.',
      categoryName: 'Daerah',
      categorySlug: 'daerah',
      authorName: 'Tim Redaksi',
      authorSlug: 'prabusakti',
    },
  ];
  const categories = [
    { slug: 'politik', name: 'Politik' },
    { slug: 'sosial', name: 'Sosial' },
    { slug: 'daerah', name: 'Daerah' },
  ];

  const homeHtml = buildHomeSsrShellHtml({
    siteName: 'PRABU SAKTI',
    tagline: 'Portal Berita Independen',
    breakingEnabled: true,
    hero: articles[0],
    articles,
    categories,
    preloadImage: null,
  });

  const homeH1s = [...homeHtml.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => m[1]);
  assert.equal(homeH1s.length, 1);
  assert.equal(homeH1s[0].includes('PRABU SAKTI'), true);
  assert.equal(homeH1s[0].includes('Judul Artikel Utama Pertama'), false);
  assert.equal((homeHtml.match(/<h2\b/gi) ?? []).length >= 3, true);
  assert.equal(homeHtml.includes('href="/berita/artikel-dua"'), true);
  assert.equal(homeHtml.includes('href="/berita/artikel-tiga"'), true);
  assert.equal(homeHtml.includes('href="/sitemap.xml"'), true);
  assert.equal(homeHtml.includes('href="/tentang-kami"'), true);

  const articleHtml = buildArticleSsrShellHtml({
    siteName: 'PRABU SAKTI',
    tagline: 'Portal Berita Independen',
    article: articles[0],
    relatedArticles: articles,
    categories,
    preloadImage: null,
  });

  const articleH1s = [...articleHtml.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => m[1]);
  assert.equal(articleH1s.length, 1);
  assert.equal(articleH1s[0], 'Judul Artikel Utama Pertama');
  assert.notEqual(homeH1s[0], articleH1s[0]);
  assert.equal((articleHtml.match(/<h2\b/gi) ?? []).length >= 3, true);
  assert.equal(articleHtml.includes('href="/berita/artikel-dua"'), true);
  assert.equal(articleHtml.includes('href="/berita/artikel-tiga"'), true);
  assert.equal(articleHtml.includes('href="/kategori/politik"'), true);
  assert.equal(articleHtml.includes('href="/tentang-kami"'), true);
});

test('resolveArticleSeoFlags prevents flipping SSR article pages to noindex on loading or transient fetch failure', () => {
  assert.deepEqual(
    resolveArticleSeoFlags({ loading: true, hasActiveArticle: false, fetchFailed: false }),
    { noindex: false, skipHeadUpdate: true, skipAnalytics: true }
  );
  assert.deepEqual(
    resolveArticleSeoFlags({ loading: false, hasActiveArticle: false, fetchFailed: true }),
    { noindex: false, skipHeadUpdate: true, skipAnalytics: true }
  );
  assert.deepEqual(
    resolveArticleSeoFlags({ loading: false, hasActiveArticle: true, fetchFailed: false }),
    { noindex: false, skipHeadUpdate: false, skipAnalytics: false }
  );
  assert.deepEqual(
    resolveArticleSeoFlags({ loading: false, hasActiveArticle: false, fetchFailed: false }),
    { noindex: true, skipHeadUpdate: false, skipAnalytics: false }
  );
});

test('optimizeServerCloudinaryOgUrl and optimizeCloudinaryOgUrl rewrite raw Cloudinary uploads to 1200x630 baseline JPEG idempotently', () => {
  const raw = 'https://res.cloudinary.com/gurizvn2/image/upload/v1798165003/bg09ys2ekdjh0lt466sw.jpg';
  const expected =
    'https://res.cloudinary.com/gurizvn2/image/upload/c_fill,w_1200,h_630,g_auto,q_80,f_jpg/v1798165003/bg09ys2ekdjh0lt466sw.jpg';

  assert.equal(optimizeServerCloudinaryOgUrl(raw), expected);
  assert.equal(optimizeCloudinaryOgUrl(raw), expected);
  assert.equal(expected.includes(':'), true); // only https://
  assert.equal(expected.replace('https://', '').includes(':'), false);

  // Idempotent when a transform already exists
  assert.equal(optimizeServerCloudinaryOgUrl(expected), expected);
  assert.equal(optimizeCloudinaryOgUrl(expected), expected);

  const preTransformed =
    'https://res.cloudinary.com/gurizvn2/image/upload/f_auto,q_auto,w_800/v1/sample.jpg';
  assert.equal(optimizeServerCloudinaryOgUrl(preTransformed), preTransformed);
  assert.equal(optimizeCloudinaryOgUrl(preTransformed), preTransformed);

  // Leaves non-Cloudinary URLs and empty strings untouched
  const external = 'https://cloud.jpnn.com/photo/abc.jpg';
  assert.equal(optimizeServerCloudinaryOgUrl(external), external);
  assert.equal(optimizeCloudinaryOgUrl(external), external);
  assert.equal(optimizeServerCloudinaryOgUrl(''), '');
  assert.equal(optimizeCloudinaryOgUrl(''), '');
});

test('resolveAbsoluteServerImageUrl returns 1200x630 JPEG metadata for Cloudinary uploads and default OG image', () => {
  const raw = 'https://res.cloudinary.com/gurizvn2/image/upload/v1798165003/bg09ys2ekdjh0lt466sw.jpg';
  const resolved = resolveAbsoluteServerImageUrl(raw, 'https://www.prabu-sakti.com');
  assert.equal(
    resolved.url,
    'https://res.cloudinary.com/gurizvn2/image/upload/c_fill,w_1200,h_630,g_auto,q_80,f_jpg/v1798165003/bg09ys2ekdjh0lt466sw.jpg'
  );
  assert.equal(resolved.isDefault, false);
  assert.equal(resolved.width, 1200);
  assert.equal(resolved.height, 630);
  assert.equal(resolved.type, 'image/jpeg');

  const fallback = resolveAbsoluteServerImageUrl('data:image/png;base64,AAAA', 'https://www.prabu-sakti.com/');
  assert.equal(fallback.isDefault, true);
  assert.equal(fallback.width, 1200);
  assert.equal(fallback.height, 630);
  assert.equal(fallback.type, 'image/jpeg');

  const external = resolveAbsoluteServerImageUrl('https://cloud.jpnn.com/photo/abc.jpg', 'https://www.prabu-sakti.com');
  assert.equal(external.url, 'https://cloud.jpnn.com/photo/abc.jpg');
  assert.equal(external.isDefault, false);
  assert.equal(external.width, undefined);
  assert.equal(external.type, undefined);
});

test('injectSeoIntoHtml emits OG tags at top of head before large inline CSS and keeps vercel.json bot regex updated', () => {
  const ogUrl =
    'https://res.cloudinary.com/gurizvn2/image/upload/c_fill,w_1200,h_630,g_auto,q_80,f_jpg/v1798165003/bg09ys2ekdjh0lt466sw.jpg';
  const largeCss = `<style>${'body{color:red}'.repeat(4000)}</style>`;
  const html = injectSeoIntoHtml(
    `<!doctype html><html><head><meta charset="UTF-8" />${largeCss}<title>Old</title></head><body><div id="root"></div></body></html>`,
    {
      title: 'Jumat Berkah di Mabes Prabu Sakti',
      description: 'Agenda santunan rutin 1.600 anak yatim piatu.',
      canonicalUrl: 'https://www.prabu-sakti.com/berita/jumat-berkah',
      ogType: 'article',
      ogImage: ogUrl,
      ogImageWidth: 1200,
      ogImageHeight: 630,
      ogImageType: 'image/jpeg',
      noindex: false,
      jsonLd: [],
    }
  );

  assert.equal(html.includes(`<meta property="og:image" content="${ogUrl}" />`), true);
  assert.equal(html.includes(`<meta property="og:image:secure_url" content="${ogUrl}" />`), true);
  assert.equal(html.includes('<meta property="og:image:type" content="image/jpeg" />'), true);
  assert.equal(html.includes('<meta property="og:image:width" content="1200" />'), true);
  assert.equal(html.includes('<meta property="og:image:height" content="630" />'), true);
  assert.equal(html.includes(`<meta name="twitter:image" content="${ogUrl}" />`), true);

  const ogIdx = html.indexOf('<meta property="og:image"');
  const styleIdx = html.indexOf('<style>');
  assert.equal(ogIdx > 0 && ogIdx < 2000, true);
  assert.equal(ogIdx < styleIdx, true);

  const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8')) as {
    rewrites: Array<{ source: string; has?: Array<{ value: string }> }>;
  };
  const articleBotRewrite = vercel.rewrites.find((r) => r.source === '/berita/:slug' && r.has?.length);
  assert.ok(articleBotRewrite?.has?.[0]?.value.includes('meta-externalagent'));
  assert.ok(articleBotRewrite?.has?.[0]?.value.includes('meta-externalfetcher'));
});

test('article clipping helpers parse rich HTML blocks, wrap inline styles cleanly, and format metadata safely', () => {
  const blocks = parseArticleHtmlToBlocks(
    '<p>SAMPANG &ndash; Bantuan <strong>Rp140 juta</strong> kepada <em>140 KK</em>.</p>' +
      '<h2>Rincian Penyaluran</h2>' +
      '<blockquote>&ldquo;Tujuannya meringankan beban masyarakat.&rdquo; &mdash; Moh. Wijdan, Owner Prabu Sakti</blockquote>' +
      '<ul><li>Uang tunai <strong>Rp300 ribu</strong></li><li>Paket sembako</li></ul>' +
      '<figure><img src="https://example.com/x.jpg" /></figure>'
  );

  assert.equal(blocks.length, 5);
  assert.equal(blocks[0].type, 'paragraph');
  if (blocks[0].type === 'paragraph') {
    assert.equal(blocks[0].runs.some((r) => r.bold && r.text.includes('Rp140 juta')), true);
    assert.equal(blocks[0].runs.some((r) => r.italic && r.text.includes('140 KK')), true);
    assert.equal(blocks[0].runs.map((r) => r.text).join('').includes('–'), true);
  }
  assert.deepEqual(blocks[1], { type: 'heading', text: 'Rincian Penyaluran' });
  assert.equal(blocks[2].type, 'blockquote');
  if (blocks[2].type === 'blockquote') {
    assert.equal(blocks[2].attribution, 'Moh. Wijdan, Owner Prabu Sakti');
    assert.equal(blocks[2].runs.map((r) => r.text).join('').includes('Tujuannya meringankan beban masyarakat.'), true);
  }
  assert.equal(blocks[3].type, 'listItem');
  assert.equal(blocks[4].type, 'listItem');

  // Fallback to excerpt when HTML is empty
  const fallback = parseArticleHtmlToBlocks('', 'Ringkasan berita singkat.');
  assert.deepEqual(fallback, [{ type: 'paragraph', runs: [{ text: 'Ringkasan berita singkat.' }] }]);

  // Rich inline wrapping respects maxWidth and reports overflow for float wrapping
  const wrapped = wrapInlineRuns(
    [{ text: 'Satu dua tiga empat lima enam tujuh' }],
    100,
    (txt) => txt.length * 10,
    { maxLines: 2 }
  );
  assert.equal(wrapped.lines.length, 2);
  assert.equal(wrapped.overflowTokens.length > 0, true);
  assert.equal(wrapped.lines.every((l) => l.width <= 100), true);

  // Banner words always stay Breaking News to match the template faithfully
  assert.deepEqual(computeClippingBannerWords({ isBreaking: true }), ['Breaking', 'News']);
  assert.deepEqual(computeClippingBannerWords({ isHeadline: true }), ['Breaking', 'News']);
  assert.deepEqual(computeClippingBannerWords({}), ['Breaking', 'News']);
  assert.equal(buildClippingFilename('Jumat Berkah!! / 2026'), 'prabu-sakti-jumat-berkah-2026.png');
  assert.equal(
    resolveClippingPhotoUrl('https://res.cloudinary.com/gurizvn2/image/upload/v123/foto.jpg'),
    'https://res.cloudinary.com/gurizvn2/image/upload/c_fill,w_900,h_600,g_auto,q_85,f_jpg/v123/foto.jpg'
  );
  assert.equal(formatClippingFooterDate('2026-12-27T02:00:00.000Z'), '27 DESEMBER 2026');
});

test('condenseClippingBlocks locks fixed A4 template size, preserves lead and verbatim quotes, and drops boilerplate/orphan headings', () => {
  assert.equal(CLIPPING_TEMPLATE_WIDTH, 1240);
  assert.equal(CLIPPING_TEMPLATE_HEIGHT, 1754);

  const sentences = splitSentences(
    'Pembina Moh. Wijdan menyalurkan Rp140 juta kepada 1.600 anak di Kec. Ketapang. Ia berharap bantuan ini meringankan warga. Ketua M. Nasiri turut hadir!'
  );
  assert.equal(sentences.length, 3);
  assert.equal(sentences[0].includes('Moh. Wijdan'), true);
  assert.equal(sentences[0].includes('1.600'), true);
  assert.equal(sentences[2].includes('M. Nasiri'), true);

  const shortBlocks = parseArticleHtmlToBlocks(
    '<p>Lead singkat berita.</p><blockquote><p>Kutipan verbatim utama.</p></blockquote>',
    ''
  );
  const measureBlock = (b: { type: string }) => (b.type === 'heading' ? 40 : b.type === 'blockquote' ? 140 : 100);
  const measureTotal = (arr: Array<{ type: string }>) => arr.reduce((sum, b) => sum + measureBlock(b), 0);

  const untouched = condenseClippingBlocks(shortBlocks, measureTotal, 500);
  assert.equal(untouched.wasCondensed, false);
  assert.equal(untouched.blocks.length, shortBlocks.length);

  const longHtml = [
    '<p>Yayasan Ruang Sejahtera menggelar Rapat Akhir Tahun di Sampang pada 24 Desember 2026 melibatkan 180 Desa dari 14 kecamatan.</p>',
    '<h2>Heading Pertama</h2>',
    '<h2>Subheading Kedua</h2>',
    '<p>Kami mengucapkan terima kasih sebesar-besarnya atas dukungan program sosial selama satu tahun terakhir.</p>',
    '<blockquote><p>Jangan pernah lelah untuk berbuat baik kepada sesama.</p> — M. Nasiri</blockquote>',
    '<blockquote><p>Semoga setiap bantuan menjadi amal jariyah dan keberkahan.</p> — Moh. Wijdan</blockquote>',
    '<h2>Heading Tanpa Isi Penting</h2>',
    '<p>Evaluasi berkala dan pencatatan laporan penyaluran merupakan praktik penting dalam tata kelola lembaga sosial kemasyarakatan.</p>',
    '<p>Masyarakat yang ingin berpartisipasi dianjurkan memahami mekanisme penyaluran serta transparansi laporan dari lembaga yang dipilih.</p>',
  ].join('');
  const longBlocks = parseArticleHtmlToBlocks(longHtml, '');

  const condensed = condenseClippingBlocks(longBlocks, measureTotal, 460);
  assert.equal(condensed.wasCondensed, true);
  assert.equal(measureTotal(condensed.blocks) <= 460, true);

  // Lead paragraph preserved verbatim
  assert.equal(condensed.blocks[0].type, 'paragraph');
  if (condensed.blocks[0].type === 'paragraph') {
    assert.equal(condensed.blocks[0].runs.map((r) => r.text).join('').includes('180 Desa'), true);
  }

  // Both verbatim quotes preserved intact without altering words
  const quotes = condensed.blocks.filter((b) => b.type === 'blockquote');
  assert.equal(quotes.length, 2);
  const quoteTexts = quotes.map((q) => (q.type === 'blockquote' ? q.runs.map((r) => r.text).join('') : ''));
  assert.equal(quoteTexts.some((t) => t.includes('Jangan pernah lelah untuk berbuat baik')), true);
  assert.equal(quoteTexts.some((t) => t.includes('amal jariyah dan keberkahan')), true);

  // Generic advisory boilerplate dropped
  const allText = condensed.blocks
    .map((b) => (b.type === 'heading' ? b.text : b.runs.map((r) => r.text).join('')))
    .join(' ');
  assert.equal(allText.includes('merupakan praktik penting'), false);
  assert.equal(allText.includes('dianjurkan memahami'), false);

  // No orphan heading at the end
  assert.notEqual(condensed.blocks[condensed.blocks.length - 1].type, 'heading');
});


