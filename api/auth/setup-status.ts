import {
  getAuthSetupStatusServer,
  sendJson,
  type NodeHttpRequestLike,
  type NodeHttpResponseLike,
} from '../_lib/serverBackend.js';

export default async function handler(req: NodeHttpRequestLike, res: NodeHttpResponseLike) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  const status = await getAuthSetupStatusServer();
  sendJson(res, 200, status);
}
