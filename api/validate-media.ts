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
      req.on!('data', (c) => { if (data.length < 131072) data += typeof c === 'string' ? c : c.toString('utf8'); });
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
    res.end(JSON.stringify({ valid: false, error: 'Method not allowed' }));
    return;
  }

  if (!checkRateLimit(`media:${getClientIp(req)}`, 30, 15 * 60 * 1000)) {
    res.statusCode = 429;
    res.end(JSON.stringify({ valid: false, error: 'Terlalu banyak permintaan unggah.' }));
    return;
  }

  const body = await readBody(req);
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType : '';
  const sizeBytes = typeof body.sizeBytes === 'number' ? body.sizeBytes : NaN;
  const headerBase64 = typeof body.headerBase64 === 'string' ? body.headerBase64 : '';

  if (!mimeType || !Number.isFinite(sizeBytes) || !headerBase64) {
    res.statusCode = 400;
    res.end(JSON.stringify({ valid: false, error: 'Parameter berkas tidak lengkap.' }));
    return;
  }
  if (sizeBytes <= 0 || sizeBytes > 8 * 1024 * 1024) {
    res.statusCode = 400;
    res.end(JSON.stringify({ valid: false, error: 'Ukuran berkas melebihi batas 8 MB.' }));
    return;
  }

  try {
    const bytes = Uint8Array.from(Buffer.from(headerBase64, 'base64'));
    if (bytes.length < 12) {
      res.statusCode = 400;
      res.end(JSON.stringify({ valid: false, error: 'File terlalu kecil atau rusak.' }));
      return;
    }
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const isPng =
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
    const isWebp =
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    const isAvif =
      bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70 &&
      ((bytes[8] === 0x61 && bytes[9] === 0x76 && bytes[10] === 0x69 && bytes[11] === 0x66) ||
        (bytes[8] === 0x61 && bytes[9] === 0x76 && bytes[10] === 0x69 && bytes[11] === 0x73));
    const isPdf =
      bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;

    const validMap: Record<string, boolean> = {
      'image/jpeg': isJpeg,
      'image/png': isPng,
      'image/webp': isWebp,
      'image/avif': isAvif,
      'application/pdf': isPdf,
    };
    const isValid = Boolean(validMap[mimeType]);
    res.statusCode = isValid ? 200 : 400;
    res.end(JSON.stringify(isValid ? { valid: true } : { valid: false, error: 'Signature berkas ditolak atau tipe tidak diizinkan.' }));
  } catch {
    res.statusCode = 400;
    res.end(JSON.stringify({ valid: false, error: 'Gagal memverifikasi header berkas.' }));
  }
}
