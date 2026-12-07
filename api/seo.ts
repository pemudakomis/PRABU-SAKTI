import {
  buildRobotsTxt,
  generateNewsSitemapXml,
  generateRssFeedXml,
  generateSitemapXml,
  getRequestOrigin,
  sendText,
  type NodeHttpRequestLike,
  type NodeHttpResponseLike,
} from '../src/lib/serverBackend';

export default async function handler(req: NodeHttpRequestLike, res: NodeHttpResponseLike) {
  const origin = getRequestOrigin(req);
  const rawType = req.query?.type;
  const type = Array.isArray(rawType) ? rawType[0] : rawType;

  if (type === 'robots') {
    return sendText(res, 200, 'text/plain', buildRobotsTxt(origin));
  }
  if (type === 'sitemap') {
    const xml = await generateSitemapXml(origin);
    return sendText(res, 200, 'application/xml', xml);
  }
  if (type === 'news-sitemap') {
    const xml = await generateNewsSitemapXml(origin);
    return sendText(res, 200, 'application/xml', xml);
  }
  if (type === 'feed') {
    const xml = await generateRssFeedXml(origin);
    return sendText(res, 200, 'application/rss+xml', xml);
  }

  return sendText(res, 400, 'text/plain', 'Invalid SEO endpoint type.');
}
