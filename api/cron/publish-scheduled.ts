import {
  executeScheduledPublishing,
  getHeaderValue,
  sendJson,
  type NodeHttpRequestLike,
  type NodeHttpResponseLike,
} from '../../src/lib/serverBackend';

export default async function handler(req: NodeHttpRequestLike, res: NodeHttpResponseLike) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  const authHeader = getHeaderValue(req.headers, 'authorization') || undefined;
  const result = await executeScheduledPublishing(authHeader);
  sendJson(res, result.status, result.body);
}
