import {
  getClientIp,
  readJsonBody,
  sendJson,
  validateMediaPayload,
  type NodeHttpRequestLike,
  type NodeHttpResponseLike,
} from '../src/lib/serverBackend';

export default async function handler(req: NodeHttpRequestLike, res: NodeHttpResponseLike) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { valid: false, error: 'Method not allowed' });
  }
  const body = await readJsonBody(req);
  const result = validateMediaPayload(body, getClientIp(req));
  return sendJson(res, result.status, result.body);
}
