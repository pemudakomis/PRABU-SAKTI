import {
  applySecurityHeaders,
  buildRobotsTxt,
  generateNewsSitemapXml,
  generatePublicBootstrapData,
  generateRssFeedXml,
  generateSitemapXml,
  getRequestOrigin,
  injectSeoIntoHtml,
  loadBuiltSpaHtmlTemplate,
  renderSocialMetaHtml,
  resolvePublicPageSeo,
  sendJson,
  sendText,
  type NodeHttpRequestLike,
  type NodeHttpResponseLike,
} from './_lib/serverBackend.js';

function getQueryParam(req: NodeHttpRequestLike, key: string): string {
  const fromQuery = req.query?.[key];
  if (Array.isArray(fromQuery)) {
    return typeof fromQuery[0] === 'string' ? fromQuery[0] : '';
  }
  if (typeof fromQuery === 'string') {
    return fromQuery;
  }
  if (typeof req.url === 'string' && req.url.includes('?')) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      return parsed.searchParams.get(key) ?? '';
    } catch {
      return '';
    }
  }
  return '';
}

export default async function handler(req: NodeHttpRequestLike, res: NodeHttpResponseLike) {
  const origin = getRequestOrigin(req, 443);
  const type = getQueryParam(req, 'type');

  if (type === 'bootstrap') {
    res.setHeader('Cache-Control', 'public, s-maxage=20, stale-while-revalidate=300');
    const payload = await generatePublicBootstrapData();
    sendJson(res, 200, payload);
    return;
  }

  if (type === 'page') {
    const kind = getQueryParam(req, 'kind') || 'notfound';
    const slug = getQueryParam(req, 'slug');
    const rawPage = Number.parseInt(getQueryParam(req, 'page') || '1', 10);
    const page = Number.isFinite(rawPage) && rawPage > 1 ? rawPage : 1;

    const resolution = await resolvePublicPageSeo(origin, { kind, slug, page });
    if (resolution.kind === 'redirect') {
      applySecurityHeaders(res);
      res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
      res.setHeader('Location', resolution.location);
      res.statusCode = 301;
      res.end?.();
      return;
    }

    const templateHtml = await loadBuiltSpaHtmlTemplate(origin);
    const finalHtml = injectSeoIntoHtml(templateHtml, resolution.meta);
    res.setHeader('Cache-Control', resolution.cacheControl);
    sendText(res, resolution.status, 'text/html', finalHtml);
    return;
  }

  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');

  if (type === 'robots') {
    sendText(res, 200, 'text/plain', buildRobotsTxt(origin));
    return;
  }

  if (type === 'sitemap') {
    const xml = await generateSitemapXml(origin);
    sendText(res, 200, 'application/xml', xml);
    return;
  }

  if (type === 'news-sitemap') {
    const xml = await generateNewsSitemapXml(origin);
    sendText(res, 200, 'application/xml', xml);
    return;
  }

  if (type === 'feed') {
    const xml = await generateRssFeedXml(origin);
    sendText(res, 200, 'application/rss+xml', xml);
    return;
  }

  if (type === 'meta') {
    const rawKind = getQueryParam(req, 'kind');
    const kind = rawKind === 'social' ? 'social' : 'article';
    const slug = getQueryParam(req, 'slug');
    const html = await renderSocialMetaHtml(origin, kind, slug);
    sendText(res, 200, 'text/html', html);
    return;
  }

  sendText(res, 400, 'text/plain', 'Invalid SEO endpoint type.');
}
