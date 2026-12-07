import {
  getClientIp,
  processContactSubmission,
  readJsonBody,
  sendJson,
  type NodeHttpRequestLike,
  type NodeHttpResponseLike,
} from '../src/lib/serverBackend';

export default async function handler(req: NodeHttpRequestLike, res: NodeHttpResponseLike) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  const body = await readJsonBody(req);
  const result = await processContactSubmission(body, getClientIp(req));
  sendJson(res, result.status, result.body);
}
