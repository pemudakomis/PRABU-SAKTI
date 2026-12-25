import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  applySecurityHeaders,
  buildPagePerformanceHints,
  buildRobotsTxt,
  checkServerHealth,
  destroyMediaAssetServer,
  executeScheduledPublishing,
  generatePublicBootstrapData,
  getAuthSetupStatusServer,
  getClientIp,
  getRequestOrigin,
  injectSeoIntoHtml,
  loadBuiltSpaHtmlTemplate,
  processContactSubmission,
  recordArticleViewServer,
  renderSocialMetaHtml,
  resolvePublicPageSeo,
  resolveXmlFeedHttpResponse,
  validateMediaPayload,
  verifyAdminSetupCode,
} from './api/_lib/serverBackend.js';

const PORT = 3000;
const app = express();

app.set('trust proxy', 1);
app.use(express.json({ limit: '12mb' }));

// Security headers (iframe-compatible for AI Studio preview)
app.use((_req, res, next) => {
  applySecurityHeaders(res);
  next();
});

app.get('/api/health', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const shallow =
    typeof req.query.mode === 'string' && req.query.mode.trim().toLowerCase() === 'shallow';
  const result = await checkServerHealth({ shallow });
  return res.status(result.status).json(result.body);
});

app.get('/api/auth/setup-status', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await getAuthSetupStatusServer());
});

app.post('/api/auth/verify-setup-code', (req, res) => {
  const result = verifyAdminSetupCode((req.body ?? {}) as Record<string, unknown>, getClientIp(req));
  return res.status(result.status).json(result.body);
});

app.post('/api/validate-media', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
  const result =
    body?.action === 'destroy'
      ? await destroyMediaAssetServer(body, getClientIp(req), authHeader)
      : await validateMediaPayload(body, getClientIp(req), authHeader);
  return res.status(result.status).json(result.body);
});

app.post('/api/contact', async (req, res) => {
  const result = await processContactSubmission(
    (req.body ?? {}) as Record<string, unknown>,
    getClientIp(req)
  );
  return res.status(result.status).json(result.body);
});

app.post('/api/view', async (req, res) => {
  const result = await recordArticleViewServer(
    (req.body ?? {}) as Record<string, unknown>,
    getClientIp(req),
    typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined
  );
  return res.status(result.status).json(result.body);
});

app.all('/api/cron/publish-scheduled', async (req, res) => {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }
  const result = await executeScheduledPublishing(req.headers.authorization);
  return res.status(result.status).json(result.body);
});

app.get('/api/seo', async (req, res) => {
  const type = typeof req.query.type === 'string' ? req.query.type : '';
  const origin = getRequestOrigin(req, PORT);
  if (type === 'bootstrap') {
    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=120');
    const payload = await generatePublicBootstrapData();
    return res.json(payload);
  }
  if (type === 'page') {
    const kind = typeof req.query.kind === 'string' ? req.query.kind : 'notfound';
    const slug = typeof req.query.slug === 'string' ? req.query.slug : '';
    const rawPage = Number.parseInt(
      typeof req.query.page === 'string' ? req.query.page : '1',
      10
    );
    const page = Number.isFinite(rawPage) && rawPage > 1 ? rawPage : 1;
    const [resolution, perfHints] = await Promise.all([
      resolvePublicPageSeo(origin, { kind, slug, page }),
      buildPagePerformanceHints(kind, slug, origin),
    ]);
    if (resolution.kind === 'redirect') {
      res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
      return res.redirect(301, resolution.location);
    }
    const templateHtml = await loadBuiltSpaHtmlTemplate(origin);
    res.setHeader('Cache-Control', resolution.cacheControl);
    return res
      .status(resolution.status)
      .type('text/html')
      .send(
        injectSeoIntoHtml(
          templateHtml,
          resolution.meta,
          undefined,
          resolution.status === 200 ? perfHints : undefined
        )
      );
  }
  if (type === 'robots') {
    return res.type('text/plain').send(buildRobotsTxt(origin));
  }
  if (type === 'sitemap' || type === 'news-sitemap' || type === 'feed') {
    const out = await resolveXmlFeedHttpResponse(type, origin);
    res.setHeader('Cache-Control', out.cacheControl);
    return res.status(out.status).type(out.contentType).send(out.body);
  }
  if (type === 'meta') {
    const kind = req.query.kind === 'social' ? 'social' : 'article';
    const slug = typeof req.query.slug === 'string' ? req.query.slug : '';
    return res.type('text/html').send(await renderSocialMetaHtml(origin, kind, slug));
  }
  return res.status(400).type('text/plain').send('Invalid SEO endpoint type.');
});

app.get('/robots.txt', (req, res) => {
  const origin = getRequestOrigin(req, PORT);
  res.type('text/plain').send(buildRobotsTxt(origin));
});

app.get('/llms.txt', (_req, res) => {
  const filePath = path.resolve(process.cwd(), 'public', 'llms.txt');
  if (fs.existsSync(filePath)) {
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.sendFile(filePath);
    return;
  }
  res.status(404).type('text/plain').send('Not found');
});

app.get('/BingSiteAuth.xml', (_req, res) => {
  const filePath = path.resolve(process.cwd(), 'public', 'BingSiteAuth.xml');
  if (fs.existsSync(filePath)) {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.sendFile(filePath);
    return;
  }
  res.status(404).type('text/plain').send('Not found');
});

app.get('/.well-known/ard.json', (_req, res) => {
  const filePath = path.resolve(process.cwd(), 'public', '.well-known', 'ard.json');
  if (fs.existsSync(filePath)) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.sendFile(filePath);
    return;
  }
  res.status(404).json({ error: 'Not found' });
});

app.get('/sitemap.xml', async (req, res) => {
  const origin = getRequestOrigin(req, PORT);
  const out = await resolveXmlFeedHttpResponse('sitemap', origin);
  res.setHeader('Cache-Control', out.cacheControl);
  res.status(out.status).type(out.contentType).send(out.body);
});

app.get('/news-sitemap.xml', async (req, res) => {
  const origin = getRequestOrigin(req, PORT);
  const out = await resolveXmlFeedHttpResponse('news-sitemap', origin);
  res.setHeader('Cache-Control', out.cacheControl);
  res.status(out.status).type(out.contentType).send(out.body);
});

app.get('/feed.xml', async (req, res) => {
  const origin = getRequestOrigin(req, PORT);
  const out = await resolveXmlFeedHttpResponse('feed', origin);
  res.setHeader('Cache-Control', out.cacheControl);
  res.status(out.status).type(out.contentType).send(out.body);
});

const SOCIAL_BOT_UA = /(WhatsApp|facebookexternalhit|Facebot|meta-externalagent|meta-externalfetcher|Twitterbot|LinkedInBot|Slackbot|TelegramBot|Discordbot|Pinterest|Linespider|line-poker|KakaoTalk|Viber|SkypeUriPreview|Embedly|Iframely)/i;

const STATIC_PUBLIC_SLUGS = new Set([
  'tentang-kami',
  'redaksi',
  'pedoman-pemberitaan',
  'kebijakan-koreksi',
  'kebijakan-privasi',
  'disclaimer',
]);

function classifyPublicRouteForSeo(rawPath: string): { kind: string; slug?: string } | null {
  if (
    rawPath.startsWith('/api/') ||
    rawPath.startsWith('/assets/') ||
    rawPath.startsWith('/src/') ||
    rawPath.startsWith('/@') ||
    rawPath.startsWith('/node_modules/') ||
    rawPath.startsWith('/.well-known/') ||
    rawPath === '/admin' ||
    rawPath.startsWith('/admin/') ||
    rawPath === '/boot.js' ||
    rawPath === '/robots.txt' ||
    rawPath === '/llms.txt' ||
    rawPath === '/BingSiteAuth.xml' ||
    rawPath === '/sitemap.xml' ||
    rawPath === '/news-sitemap.xml' ||
    rawPath === '/feed.xml' ||
    rawPath === '/favicon.ico' ||
    rawPath === '/index.html'
  ) {
    return null;
  }

  const lastSegment = rawPath.split('/').pop() ?? '';
  if (lastSegment.includes('.')) {
    return null;
  }

  const normalized = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath;
  if (normalized === '/') return { kind: 'home' };
  if (normalized === '/sosial') return { kind: 'social-list' };
  if (normalized === '/kontak') return { kind: 'contact' };
  if (normalized === '/pencarian') return { kind: 'search' };

  const trimmedNoLead = normalized.slice(1);
  if (STATIC_PUBLIC_SLUGS.has(trimmedNoLead)) {
    return { kind: 'static', slug: trimmedNoLead };
  }

  const parts = trimmedNoLead.split('/').filter(Boolean);
  if (parts.length === 2) {
    const [prefix, slug] = parts;
    if (prefix === 'berita') return { kind: 'article', slug };
    if (prefix === 'sosial') return { kind: 'social', slug };
    if (prefix === 'kategori') return { kind: 'category', slug };
    if (prefix === 'tag') return { kind: 'tag', slug };
    if (prefix === 'penulis') return { kind: 'author', slug };
  }

  return { kind: 'notfound' };
}

app.get(['/berita/:slug', '/sosial/:slug'], async (req, res, next) => {
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  if (!SOCIAL_BOT_UA.test(ua)) {
    next();
    return;
  }
  const kind = req.path.startsWith('/sosial/') ? 'social' : 'article';
  const slug = String(req.params.slug ?? '');
  const html = await renderSocialMetaHtml(getRequestOrigin(req, PORT), kind, slug);
  res.type('text/html').send(html);
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.use(async (req, res, next) => {
      if (req.method !== 'GET') return next();
      const route = classifyPublicRouteForSeo(req.path);
      if (!route) return next();
      try {
        const origin = getRequestOrigin(req, PORT);
        const rawPage = Number.parseInt(
          typeof req.query.page === 'string' ? req.query.page : '1',
          10
        );
        const page = Number.isFinite(rawPage) && rawPage > 1 ? rawPage : 1;
        const [resolution, perfHints] = await Promise.all([
          resolvePublicPageSeo(origin, { ...route, page }),
          buildPagePerformanceHints(route.kind, route.slug, origin),
        ]);
        if (resolution.kind === 'redirect') {
          return res.redirect(301, resolution.location);
        }
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const finalHtml = injectSeoIntoHtml(
          transformed,
          resolution.meta,
          undefined,
          resolution.status === 200 ? perfHints : undefined
        );
        res.setHeader('Cache-Control', resolution.cacheControl);
        return res.status(resolution.status).type('text/html').send(finalHtml);
      } catch (err) {
        return next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      '/src/assets',
      express.static(path.join(distDir, 'src', 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(express.static(distDir, { index: false }));
    app.get('*', async (req, res) => {
      const route = classifyPublicRouteForSeo(req.path);
      if (!route) {
        return res.sendFile(path.join(distDir, 'index.html'));
      }
      const origin = getRequestOrigin(req, PORT);
      const rawPage = Number.parseInt(
        typeof req.query.page === 'string' ? req.query.page : '1',
        10
      );
      const page = Number.isFinite(rawPage) && rawPage > 1 ? rawPage : 1;
      const [resolution, perfHints] = await Promise.all([
        resolvePublicPageSeo(origin, { ...route, page }),
        buildPagePerformanceHints(route.kind, route.slug, origin),
      ]);
      if (resolution.kind === 'redirect') {
        return res.redirect(301, resolution.location);
      }
      const templateHtml = await loadBuiltSpaHtmlTemplate(origin);
      res.setHeader('Cache-Control', resolution.cacheControl);
      return res
        .status(resolution.status)
        .type('text/html')
        .send(
          injectSeoIntoHtml(
            templateHtml,
            resolution.meta,
            undefined,
            resolution.status === 200 ? perfHints : undefined
          )
        );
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
