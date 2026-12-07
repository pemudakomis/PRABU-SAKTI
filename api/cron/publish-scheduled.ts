import {
  executeScheduledPublishing,
  getHeaderValue,
  sendJson,
  type NodeHttpRequestLike,
  type NodeHttpResponseLike,
} from '../../src/lib/serverBackend';

export default async function handler(req: NodeHttpRequestLike, res: NodeHttpResponseLike) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  }
  const authHeader = getHeaderValue(req.headers, 'authorization');
  const vercelCronHeader = getHeaderValue(req.headers, 'x-vercel-cron');
  const result = await executeScheduledPublishing(authHeader, { vercelCronHeader });
  return sendJson(res, result.status, result.body);
}
