import {
  buildRobotsTxt,
  generateNewsSitemapXml,
  generateRssFeedXml,
  generateSitemapXml,
  getRequestOrigin,
  renderSocialMetaHtml,
  sendText,
  type NodeHttpRequestLike,
  type NodeHttpResponseLike,
} from '../src/lib/serverBackend';

export default async function handler(req: NodeHttpRequestLike, res: NodeHttpResponseLike) {
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');

  const origin = getRequestOrigin(req, 443);
  const rawType = req.query?.type;
  const type = Array.isArray(rawType) ? rawType[0] : typeof rawType === 'string' ? rawType : '';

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
    const rawKind = req.query?.kind;
    const kind = (Array.isArray(rawKind) ? rawKind[0] : rawKind) === 'social' ? 'social' : 'article';
    const rawSlug = req.query?.slug;
    const slug = Array.isArray(rawSlug) ? String(rawSlug[0] ?? '') : typeof rawSlug === 'string' ? rawSlug : '';
    const html = await renderSocialMetaHtml(origin, kind, slug);
    sendText(res, 200, 'text/html', html);
    return;
  }

  sendText(res, 400, 'text/plain', 'Invalid SEO endpoint type.');
}
