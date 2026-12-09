import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  applySecurityHeaders,
  buildRobotsTxt,
  destroyMediaAssetServer,
  executeScheduledPublishing,
  generateNewsSitemapXml,
  generatePublicBootstrapData,
  generateRssFeedXml,
  generateSitemapXml,
  getAuthSetupStatusServer,
  getClientIp,
  getRequestOrigin,
  processContactSubmission,
  recordArticleViewServer,
  renderSocialMetaHtml,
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

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'prabu-sakti', timestamp: new Date().toISOString() });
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
  if (type === 'robots') {
    return res.type('text/plain').send(buildRobotsTxt(origin));
  }
  if (type === 'sitemap') {
    return res.type('application/xml').send(await generateSitemapXml(origin));
  }
  if (type === 'news-sitemap') {
    return res.type('application/xml').send(await generateNewsSitemapXml(origin));
  }
  if (type === 'feed') {
    return res.type('application/rss+xml').send(await generateRssFeedXml(origin));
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
  const xml = await generateSitemapXml(origin);
  res.type('application/xml').send(xml);
});

app.get('/news-sitemap.xml', async (req, res) => {
  const origin = getRequestOrigin(req, PORT);
  const xml = await generateNewsSitemapXml(origin);
  res.type('application/xml').send(xml);
});

app.get('/feed.xml', async (req, res) => {
  const origin = getRequestOrigin(req, PORT);
  const xml = await generateRssFeedXml(origin);
  res.type('application/rss+xml').send(xml);
});

const SOCIAL_BOT_UA = /(WhatsApp|facebookexternalhit|Facebot|Twitterbot|LinkedInBot|Slackbot|TelegramBot|Discordbot)/i;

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
