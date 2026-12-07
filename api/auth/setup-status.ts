import {
  getAuthSetupStatus,
  sendJson,
  type NodeHttpRequestLike,
  type NodeHttpResponseLike,
} from '../../src/lib/serverBackend';

export default async function handler(req: NodeHttpRequestLike, res: NodeHttpResponseLike) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  sendJson(res, 200, getAuthSetupStatus());
}
