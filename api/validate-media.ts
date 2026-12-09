import {
  destroyMediaAssetServer,
  getClientIp,
  getHeaderValue,
  readJsonBody,
  sendJson,
  validateMediaPayload,
  type NodeHttpRequestLike,
  type NodeHttpResponseLike,
} from './_lib/serverBackend.js';

export default async function handler(req: NodeHttpRequestLike, res: NodeHttpResponseLike) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { valid: false, error: 'Method not allowed' });
    return;
  }
  const body = await readJsonBody(req);
  const authHeader = getHeaderValue(req.headers, 'authorization') || undefined;
  const result =
    body?.action === 'destroy'
      ? await destroyMediaAssetServer(body, getClientIp(req), authHeader)
      : await validateMediaPayload(body, getClientIp(req), authHeader);
  sendJson(res, result.status, result.body);
}
