import crypto from 'node:crypto';

interface ReqLike {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  socket?: { remoteAddress?: string };
  on?: (event: string, listener: (chunk: Buffer | string) => void) => void;
}

interface ResLike {
  statusCode?: number;
  setHeader: (name: string, value: string) => void;
  end: (body?: string) => void;
}

const rateBucket = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateBucket.get(key);
  if (!entry || entry.resetAt < now) {
    rateBucket.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

function getClientIp(req: ReqLike): string {
  const raw = req.headers['x-forwarded-for'];
  const forwarded = Array.isArray(raw) ? raw[0] : raw;
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return req.socket?.remoteAddress || 'unknown';
}

async function readBody(req: ReqLike): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body) as Record<string, unknown>; } catch { return {}; }
  }
  if (Buffer.isBuffer(req.body)) {
    try { return JSON.parse(req.body.toString('utf8')) as Record<string, unknown>; } catch { return {}; }
  }
  if (typeof req.on === 'function') {
    const raw = await new Promise<string>((resolve) => {
      let data = '';
      let doneFlag = false;
      const done = (v: string) => { if (!doneFlag) { doneFlag = true; resolve(v); } };
      req.on!('data', (c) => { if (data.length < 65536) data += typeof c === 'string' ? c : c.toString('utf8'); });
      req.on!('end', () => done(data));
      req.on!('error', () => done(''));
    });
    if (raw.trim()) {
      try { return JSON.parse(raw) as Record<string, unknown>; } catch { return {}; }
    }
  }
  return {};
}

export default async function handler(req: ReqLike, res: ResLike) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
    return;
  }

  const clientIp = getClientIp(req);
  if (!checkRateLimit(`setup-code:${clientIp}`, 15, 15 * 60 * 1000)) {
    res.statusCode = 429;
    res.end(JSON.stringify({ ok: false, error: 'Terlalu banyak percobaan kode aktivasi. Coba lagi nanti.' }));
    return;
  }

  const configuredCode = process.env.ADMIN_SETUP_CODE?.trim() ?? '';
  if (!configuredCode) {
    res.statusCode = 200;
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  const body = await readBody(req);
  const submitted = typeof body.code === 'string' ? body.code.trim() : '';
  const a = Buffer.from(submitted, 'utf8');
  const b = Buffer.from(configuredCode, 'utf8');
  const matches = a.length === b.length && crypto.timingSafeEqual(a, b);

  res.statusCode = matches ? 200 : 403;
  res.end(JSON.stringify(matches ? { ok: true } : { ok: false, error: 'Kode aktivasi Super Admin tidak cocok.' }));
}
