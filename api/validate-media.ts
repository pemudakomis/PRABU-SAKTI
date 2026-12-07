import {
  getClientIp,
  getHeaderValue,
  readJsonBody,
  sendJson,
  validateMediaPayload,
  type NodeHttpRequestLike,
  type NodeHttpResponseLike,
} from '../src/lib/serverBackend';

export default async function handler(req: NodeHttpRequestLike, res: NodeHttpResponseLike) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { valid: false, error: 'Method not allowed' });
    return;
  }
  const body = await readJsonBody(req);
  const authHeader = getHeaderValue(req.headers, 'authorization') || undefined;
  const result = await validateMediaPayload(body, getClientIp(req), authHeader);
  sendJson(res, result.status, result.body);
}
