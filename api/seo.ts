import {
  escapeXml,
  getOrigin,
  listPublicCollection,
  runPublicQuery,
  type FsFields,
  type Req,
  type Res,
} from './_lib.js';

const STATIC_PATHS = [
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

function publishedArticles(): Promise<FsFields[]> {
  return runPublicQuery('articles', [
    { field: 'status', value: 'PUBLISHED' },
    { field: 'deletedAt', value: null },
  ]);
}

function cache(res: Res) {
  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
}

async function sitemap(origin: string, res: Res) {
  const [articles, categories, tags, activities] = await Promise.all([
    publishedArticles(),
    listPublicCollection('categories'),
    listPublicCollection('tags'),
    runPublicQuery('socialActivities', [
      { field: 'status', value: 'PUBLISHED' },
      { field: 'publicationConsentConfirmed', value: true },
      { field: 'deletedAt', value: null },
    ]),
  ]);

  const urls: Array<{ loc: string; lastmod?: string }> = STATIC_PATHS.map((p) => ({ loc: `${origin}${p}` }));
  for (const c of categories) if (c.slug?.stringValue) urls.push({ loc: `${origin}/kategori/${c.slug.stringValue}` });
  for (const t of tags) if (t.slug?.stringValue) urls.push({ loc: `${origin}/tag/${t.slug.stringValue}` });
  for (const a of articles) {
    if (!a.slug?.stringValue) continue;
    urls.push({
      loc: `${origin}/berita/${a.slug.stringValue}`,
      lastmod: a.updatedAt?.timestampValue || a.publishedAt?.timestampValue,
    });
  }
  for (const act of activities) {
    if (!act.slug?.stringValue) continue;
    urls.push({ loc: `${origin}/sosial/${act.slug.stringValue}`, lastmod: act.updatedAt?.timestampValue });
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) =>
      `  <url>\n    <loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>` : ''}\n  </url>`
  )
  .join('\n')}
</urlset>`;
  cache(res);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.status(200).send(xml);
}

async function newsSitemap(origin: string, res: Res) {
  const cutoff = Date.now() - 48 * 60 * 60 * 1000;
  const recent = (await publishedArticles()).filter((a) => {
    const pub = a.publishedAt?.timestampValue;
    return pub ? new Date(pub).getTime() >= cutoff : false;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${recent
  .map(
    (a) => `  <url>
    <loc>${escapeXml(`${origin}/berita/${a.slug?.stringValue ?? ''}`)}</loc>
    <news:news>
      <news:publication>
        <news:name>PRABU SAKTI</news:name>
        <news:language>id</news:language>
      </news:publication>
      <news:publication_date>${escapeXml(a.publishedAt?.timestampValue ?? '')}</news:publication_date>
      <news:title>${escapeXml(a.title?.stringValue ?? '')}</news:title>
    </news:news>
  </url>`
  )
  .join('\n')}
</urlset>`;
  cache(res);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.status(200).send(xml);
}

async function feed(origin: string, res: Res) {
  const items = (await publishedArticles())
    .sort(
      (a, b) =>
        new Date(b.publishedAt?.timestampValue ?? 0).getTime() -
        new Date(a.publishedAt?.timestampValue ?? 0).getTime()
    )
    .slice(0, 30);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>PRABU SAKTI — Portal Berita &amp; Aksi Sosial</title>
    <link>${escapeXml(origin)}</link>
    <description>Liputan berita digital dan publikasi kegiatan sosial PRABU SAKTI PEDULI.</description>
    <language>id-ID</language>
${items
  .map((a) => {
    const link = `${origin}/berita/${a.slug?.stringValue ?? ''}`;
    const pub = a.publishedAt?.timestampValue || new Date().toISOString();
    return `    <item>
      <title>${escapeXml(a.title?.stringValue ?? '')}</title>
      <link>${escapeXml(link)}</link>
      <guid>${escapeXml(link)}</guid>
      <pubDate>${new Date(pub).toUTCString()}</pubDate>
      <description>${escapeXml(a.excerpt?.stringValue ?? '')}</description>
    </item>`;
  })
  .join('\n')}
  </channel>
</rss>`;
  cache(res);
  res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
  return res.status(200).send(xml);
}

function robots(origin: string, res: Res) {
  const txt = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api',
    'Disallow: /pencarian',
    `Sitemap: ${origin}/sitemap.xml`,
    `Sitemap: ${origin}/news-sitemap.xml`,
  ].join('\n');
  cache(res);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  return res.status(200).send(txt);
}

export default async function handler(req: Req, res: Res) {
  const origin = getOrigin(req);
  const t = Array.isArray(req.query.t) ? req.query.t[0] : req.query.t;
  switch (t) {
    case 'sitemap':
      return sitemap(origin, res);
    case 'news':
      return newsSitemap(origin, res);
    case 'feed':
      return feed(origin, res);
    case 'robots':
      return robots(origin, res);
    default:
      return res.status(404).send('Not found');
  }
}
