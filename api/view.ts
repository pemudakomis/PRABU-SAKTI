import {
  getClientIp,
  getHeaderValue,
  readJsonBody,
  recordArticleViewServer,
  sendJson,
  type NodeHttpRequestLike,
  type NodeHttpResponseLike,
} from './_lib/serverBackend.js';

export default async function handler(req: NodeHttpRequestLike, res: NodeHttpResponseLike) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }

  const body = await readJsonBody(req);
  const result = await recordArticleViewServer(
    body,
    getClientIp(req),
    getHeaderValue(req.headers, 'user-agent')
  );
  sendJson(res, result.status, result.body);
}
