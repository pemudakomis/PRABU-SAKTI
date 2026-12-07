interface ReqLike {
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, unknown>;
}

interface ResLike {
  statusCode?: number;
  setHeader: (name: string, value: string) => void;
  end: (body?: string) => void;
}

interface FirestoreFieldVal {
  stringValue?: string;
  booleanValue?: boolean;
  timestampValue?: string;
}

const DEFAULT_PROJECT_ID = 'ai-studio-applet-webapp-db9c0';
const DEFAULT_DATABASE_ID = 'ai-studio-b51a873a-56e9-476c-a859-1a23f17fcccf';

function headerStr(headers: Record<string, string | string[] | undefined>, key: string): string {
  const raw = headers[key.toLowerCase()] ?? headers[key];
  return Array.isArray(raw) ? raw[0] ?? '' : raw ?? '';
}

function getOrigin(req: ReqLike): string {
  const configured = process.env.APP_URL || process.env.VITE_SITE_URL;
  if (configured && /^https?:\/\//i.test(configured)) return configured.replace(/\/$/, '');
  const proto = headerStr(req.headers, 'x-forwarded-proto').split(',')[0]?.trim() || 'https';
  const host = headerStr(req.headers, 'x-forwarded-host') || headerStr(req.headers, 'host') || 'prabusakti.vercel.app';
  return `${proto}://${host}`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function fetchCollection(collectionName: string): Promise<Array<Record<string, FirestoreFieldVal>>> {
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || DEFAULT_PROJECT_ID;
  const dbId = process.env.FIREBASE_DATABASE_ID?.trim() || DEFAULT_DATABASE_ID;
  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId: collectionName }],
    limit: 200,
  };
  if (collectionName === 'articles') {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: 'status' },
        op: 'EQUAL',
        value: { stringValue: 'PUBLISHED' },
      },
    };
  } else if (collectionName === 'socialActivities') {
    structuredQuery.where = {
      compositeFilter: {
        op: 'AND',
        filters: [
          {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'PUBLISHED' },
            },
          },
          {
            fieldFilter: {
              field: { fieldPath: 'publicationConsentConfirmed' },
              op: 'EQUAL',
              value: { booleanValue: true },
            },
          },
        ],
      },
    };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents:runQuery`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ structuredQuery }),
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{ document?: { fields?: Record<string, FirestoreFieldVal> } }>;
    return rows
      .map((r) => r.document?.fields)
      .filter((f): f is Record<string, FirestoreFieldVal> => Boolean(f));
  } catch {
    return [];
  }
}

export default async function handler(req: ReqLike, res: ResLike) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');

  const origin = getOrigin(req).replace(/\/$/, '');
  const rawType = req.query?.type;
  const type = Array.isArray(rawType) ? rawType[0] : rawType;

  if (type === 'robots') {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.statusCode = 200;
    res.end([
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /api',
      'Disallow: /pencarian',
      `Sitemap: ${origin}/sitemap.xml`,
      `Sitemap: ${origin}/news-sitemap.xml`,
    ].join('\n'));
    return;
  }

  if (type === 'sitemap') {
    const [articles, categories, tags, socialActivities] = await Promise.all([
      fetchCollection('articles'),
      fetchCollection('categories'),
      fetchCollection('tags'),
      fetchCollection('socialActivities'),
    ]);
    const staticPaths = [
      '/', '/sosial', '/tentang-kami', '/redaksi', '/kontak',
      '/pedoman-pemberitaan', '/kebijakan-koreksi', '/kebijakan-privasi', '/disclaimer',
    ];
    const urls: Array<{ loc: string; lastmod?: string }> = staticPaths.map((p) => ({ loc: `${origin}${p}` }));
    for (const c of categories) {
      const slug = c.slug?.stringValue;
      if (slug) urls.push({ loc: `${origin}/kategori/${slug}` });
    }
    for (const t of tags) {
      const slug = t.slug?.stringValue;
      if (slug) urls.push({ loc: `${origin}/tag/${slug}` });
    }
    for (const a of articles) {
      if (a.status?.stringValue === 'PUBLISHED' && !a.deletedAt?.timestampValue && a.slug?.stringValue) {
        urls.push({
          loc: `${origin}/berita/${a.slug.stringValue}`,
          lastmod: a.updatedAt?.timestampValue || a.publishedAt?.timestampValue,
        });
      }
    }
    for (const act of socialActivities) {
      if (
        act.status?.stringValue === 'PUBLISHED' &&
        act.publicationConsentConfirmed?.booleanValue === true &&
        !act.deletedAt?.timestampValue &&
        act.slug?.stringValue
      ) {
        urls.push({ loc: `${origin}/sosial/${act.slug.stringValue}`, lastmod: act.updatedAt?.timestampValue });
      }
    }
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url>\n    <loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>` : ''}\n  </url>`)
      .join('\n')}\n</urlset>`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.statusCode = 200;
    res.end(xml);
    return;
  }

  if (type === 'news-sitemap') {
    const articles = await fetchCollection('articles');
    const cutoff = Date.now() - 48 * 60 * 60 * 1000;
    const recent = articles.filter((a) => {
      if (a.status?.stringValue !== 'PUBLISHED' || a.deletedAt?.timestampValue || !a.publishedAt?.timestampValue || !a.slug?.stringValue) {
        return false;
      }
      const ms = Date.parse(a.publishedAt.timestampValue);
      return Number.isFinite(ms) && ms >= cutoff;
    });
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${recent
      .map((a) => `  <url>\n    <loc>${escapeXml(`${origin}/berita/${a.slug!.stringValue}`)}</loc>\n    <news:news>\n      <news:publication>\n        <news:name>PRABU SAKTI</news:name>\n        <news:language>id</news:language>\n      </news:publication>\n      <news:publication_date>${escapeXml(a.publishedAt!.timestampValue!)}</news:publication_date>\n      <news:title>${escapeXml(a.title?.stringValue || '')}</news:title>\n    </news:news>\n  </url>`)
      .join('\n')}\n</urlset>`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.statusCode = 200;
    res.end(xml);
    return;
  }

  if (type === 'feed') {
    const articles = await fetchCollection('articles');
    const published = articles
      .filter((a) => a.status?.stringValue === 'PUBLISHED' && !a.deletedAt?.timestampValue && a.slug?.stringValue)
      .slice(0, 30);
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n  <channel>\n    <title>PRABU SAKTI — Portal Berita &amp; Aksi Sosial</title>\n    <link>${escapeXml(origin)}</link>\n    <description>Liputan berita digital dan publikasi kegiatan sosial PRABU SAKTI PEDULI.</description>\n    <language>id-ID</language>\n${published
      .map((a) => {
        const pub = a.publishedAt?.timestampValue || new Date().toISOString();
        return `    <item>\n      <title>${escapeXml(a.title?.stringValue || '')}</title>\n      <link>${escapeXml(`${origin}/berita/${a.slug!.stringValue}`)}</link>\n      <guid>${escapeXml(`${origin}/berita/${a.slug!.stringValue}`)}</guid>\n      <pubDate>${new Date(pub).toUTCString()}</pubDate>\n      <description>${escapeXml(a.excerpt?.stringValue || '')}</description>\n    </item>`;
      })
      .join('\n')}\n  </channel>\n</rss>`;
    res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
    res.statusCode = 200;
    res.end(xml);
    return;
  }

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.statusCode = 400;
  res.end('Invalid SEO endpoint type.');
}
