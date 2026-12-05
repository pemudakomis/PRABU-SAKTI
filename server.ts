import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import firebaseConfig from './firebase-applet-config.json';
import { validateImageMagicBytes } from './src/lib/editorial.ts';
import { contactMessageSchema } from './src/lib/validation.ts';

const PORT = 3000;
const app = express();

app.set('trust proxy', 1);
app.use(express.json({ limit: '12mb' }));

// Security headers (iframe-compatible for AI Studio preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Simple in-memory rate limit for contact & validation routes
const rateBucket = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateBucket.get(key);
  if (!entry || entry.resetAt < now) {
    rateBucket.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

function getRequestOrigin(req: express.Request): string {
  const configured = process.env.APP_URL || process.env.VITE_SITE_URL;
  if (configured && configured.startsWith('http')) return configured.replace(/\/$/, '');
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || `localhost:${PORT}`;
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

interface FirestoreFieldVal {
  stringValue?: string;
  booleanValue?: boolean;
  timestampValue?: string;
}

async function fetchPublicFirestoreCollection(
  collectionName: string
): Promise<Array<Record<string, FirestoreFieldVal>>> {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${collectionName}?pageSize=100`;
    const response = await fetch(url);
    if (!response.ok) return [];
    const data = (await response.json()) as {
      documents?: Array<{ fields?: Record<string, FirestoreFieldVal> }>;
    };
    return (data.documents ?? []).map((d) => d.fields ?? {});
  } catch {
    return [];
  }
}

// Health endpoint
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'prabu-sakti', timestamp: new Date().toISOString() });
});

// Check whether optional server-side ADMIN_SETUP_CODE is required for initial Super Admin bootstrap
app.get('/api/auth/setup-status', (_req, res) => {
  const setupCode = process.env.ADMIN_SETUP_CODE?.trim() ?? '';
  res.json({
    ok: true,
    setupCodeRequired: setupCode.length > 0,
  });
});

// Constant-time verification of optional ADMIN_SETUP_CODE with rate limiting
app.post('/api/auth/verify-setup-code', (req, res) => {
  const clientKey = `setup-code:${req.ip || 'unknown'}`;
  if (!checkRateLimit(clientKey, 15, 15 * 60 * 1000)) {
    return res.status(429).json({
      ok: false,
      error: 'Terlalu banyak percobaan kode aktivasi. Coba lagi nanti.',
    });
  }

  const configuredCode = process.env.ADMIN_SETUP_CODE?.trim() ?? '';
  if (!configuredCode) {
    return res.json({ ok: true });
  }

  const submitted = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const a = Buffer.from(submitted, 'utf8');
  const b = Buffer.from(configuredCode, 'utf8');
  const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!valid) {
    return res.status(403).json({
      ok: false,
      error: 'Kode aktivasi Super Admin tidak cocok.',
    });
  }

  return res.json({ ok: true });
});

// Server-side media magic-bytes & size validator
app.post('/api/validate-media', (req, res) => {
  const clientKey = `media:${req.ip || 'unknown'}`;
  if (!checkRateLimit(clientKey, 30, 15 * 60 * 1000)) {
    return res.status(429).json({ valid: false, error: 'Terlalu banyak permintaan unggah.' });
  }

  const { mimeType, sizeBytes, headerBase64 } = req.body as {
    mimeType?: string;
    sizeBytes?: number;
    headerBase64?: string;
  };

  if (!mimeType || typeof sizeBytes !== 'number' || !headerBase64) {
    return res.status(400).json({ valid: false, error: 'Parameter berkas tidak lengkap.' });
  }

  if (sizeBytes <= 0 || sizeBytes > 8 * 1024 * 1024) {
    return res.status(400).json({ valid: false, error: 'Ukuran berkas melebihi batas 8 MB.' });
  }

  try {
    const bytes = Uint8Array.from(Buffer.from(headerBase64, 'base64'));
    const check = validateImageMagicBytes(bytes, mimeType);
    if (!check.valid) {
      return res.status(400).json({ valid: false, error: check.reason || 'Format berkas ditolak.' });
    }
    return res.json({ valid: true });
  } catch {
    return res.status(400).json({ valid: false, error: 'Gagal memverifikasi header berkas.' });
  }
});

// Server-side contact validation & honeypot check
app.post('/api/contact', (req, res) => {
  const clientKey = `contact:${req.ip || 'unknown'}`;
  if (!checkRateLimit(clientKey, 8, 15 * 60 * 1000)) {
    return res.status(429).json({ ok: false, error: 'Mohon tunggu beberapa menit sebelum mengirim pesan lagi.' });
  }

  const parsed = contactMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      ok: false,
      error: parsed.error.issues[0]?.message || 'Data formulir kontak tidak valid.',
    });
  }

  return res.json({ ok: true });
});

// Protected Cron endpoint for scheduled publishing
app.post('/api/cron/publish-scheduled', (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return res.status(503).json({ ok: false, error: 'CRON_SECRET belum dikonfigurasi.' });
  }
  const authHeader = req.headers.authorization;
  if (authHeader !== `Bearer ${secret}`) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }
  return res.json({
    ok: true,
    checkedAt: new Date().toISOString(),
    message: 'Endpoint penjadwalan siap dijalankan secara idempoten.',
  });
});

// robots.txt
app.get('/robots.txt', (req, res) => {
  const origin = getRequestOrigin(req);
  res.type('text/plain').send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /api',
      'Disallow: /pencarian',
      `Sitemap: ${origin}/sitemap.xml`,
      `Sitemap: ${origin}/news-sitemap.xml`,
    ].join('\n')
  );
});

// Dynamic sitemap.xml
app.get('/sitemap.xml', async (req, res) => {
  const origin = getRequestOrigin(req);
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

  const [articles, categories, tags, socialActivities] = await Promise.all([
    fetchPublicFirestoreCollection('articles'),
    fetchPublicFirestoreCollection('categories'),
    fetchPublicFirestoreCollection('tags'),
    fetchPublicFirestoreCollection('socialActivities'),
  ]);

  const urls: Array<{ loc: string; lastmod?: string }> = staticPaths.map((p) => ({
    loc: `${origin}${p}`,
  }));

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
      urls.push({
        loc: `${origin}/sosial/${act.slug.stringValue}`,
        lastmod: act.updatedAt?.timestampValue,
      });
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>` : ''}
  </url>`
  )
  .join('\n')}
</urlset>`;

  res.type('application/xml').send(xml);
});

// Google News Sitemap (last 48 hours published articles only)
app.get('/news-sitemap.xml', async (req, res) => {
  const origin = getRequestOrigin(req);
  const cutoff = Date.now() - 48 * 60 * 60 * 1000;
  const articles = await fetchPublicFirestoreCollection('articles');

  const recentPublished = articles.filter((a) => {
    if (a.status?.stringValue !== 'PUBLISHED' || a.deletedAt?.timestampValue) return false;
    const pubStr = a.publishedAt?.timestampValue;
    if (!pubStr) return false;
    return new Date(pubStr).getTime() >= cutoff;
  });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${recentPublished
  .map((a) => {
    const slug = a.slug?.stringValue || '';
    const title = a.title?.stringValue || '';
    const pub = a.publishedAt?.timestampValue || new Date().toISOString();
    return `  <url>
    <loc>${escapeXml(`${origin}/berita/${slug}`)}</loc>
    <news:news>
      <news:publication>
        <news:name>PRABU SAKTI</news:name>
        <news:language>id</news:language>
      </news:publication>
      <news:publication_date>${escapeXml(pub)}</news:publication_date>
      <news:title>${escapeXml(title)}</news:title>
    </news:news>
  </url>`;
  })
  .join('\n')}
</urlset>`;

  res.type('application/xml').send(xml);
});

// RSS Feed /feed.xml
app.get('/feed.xml', async (req, res) => {
  const origin = getRequestOrigin(req);
  const articles = await fetchPublicFirestoreCollection('articles');
  const published = articles
    .filter((a) => a.status?.stringValue === 'PUBLISHED' && !a.deletedAt?.timestampValue)
    .slice(0, 30);

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>PRABU SAKTI — Portal Berita &amp; Aksi Sosial</title>
    <link>${escapeXml(origin)}</link>
    <description>Liputan berita digital dan publikasi kegiatan sosial PRABU SAKTI PEDULI.</description>
    <language>id-ID</language>
${published
  .map((a) => {
    const slug = a.slug?.stringValue || '';
    const title = a.title?.stringValue || '';
    const excerpt = a.excerpt?.stringValue || '';
    const pub = a.publishedAt?.timestampValue || new Date().toISOString();
    return `    <item>
      <title>${escapeXml(title)}</title>
      <link>${escapeXml(`${origin}/berita/${slug}`)}</link>
      <guid>${escapeXml(`${origin}/berita/${slug}`)}</guid>
      <pubDate>${new Date(pub).toUTCString()}</pubDate>
      <description>${escapeXml(excerpt)}</description>
    </item>`;
  })
  .join('\n')}
  </channel>
</rss>`;

  res.type('application/rss+xml').send(xml);
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PRABU SAKTI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
