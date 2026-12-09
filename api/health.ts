import {
  checkServerHealth,
  sendJson,
  type NodeHttpRequestLike,
  type NodeHttpResponseLike,
} from './_lib/serverBackend.js';

function getModeParam(req: NodeHttpRequestLike): string {
  const qMode = req.query?.mode;
  if (typeof qMode === 'string') return qMode;
  if (typeof req.url === 'string' && req.url.includes('?')) {
    try {
      return new URL(req.url, 'http://localhost').searchParams.get('mode') ?? '';
    } catch {
      return '';
    }
  }
  return '';
}

export default async function handler(req: NodeHttpRequestLike, res: NodeHttpResponseLike) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }

  const shallow = getModeParam(req).trim().toLowerCase() === 'shallow';
  const result = await checkServerHealth({ shallow });
  sendJson(res, result.status, result.body);
}
