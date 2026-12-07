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

  if (!checkRateLimit(`contact:${getClientIp(req)}`, 8, 15 * 60 * 1000)) {
    res.statusCode = 429;
    res.end(JSON.stringify({ ok: false, error: 'Mohon tunggu beberapa menit sebelum mengirim pesan lagi.' }));
    return;
  }

  const body = await readBody(req);
  const honeypot = typeof body.honeypot === 'string' ? body.honeypot : '';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';

  if (honeypot.length > 0 || name.length < 2 || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200 || subject.length < 3 || subject.length > 200 || message.length < 10 || message.length > 3000) {
    res.statusCode = 400;
    res.end(JSON.stringify({ ok: false, error: 'Data formulir kontak tidak valid.' }));
    return;
  }

  let emailNotified = false;
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const recipient = process.env.CONTACT_EMAIL_TO?.trim();

  if (resendKey && recipient && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    try {
      const cleanSubject = subject.replace(/[\r\n]+/g, ' ').slice(0, 140);
      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'PRABU SAKTI <onboarding@resend.dev>',
          to: [recipient],
          reply_to: email,
          subject: `[Kontak Redaksi] ${cleanSubject}`,
          text: [`Nama: ${name}`, `Email: ${email}`, `Subjek: ${cleanSubject}`, '', message].join('\n'),
        }),
      });
      emailNotified = emailRes.ok;
    } catch {
      emailNotified = false;
    }
  }

  res.statusCode = 200;
  res.end(JSON.stringify({ ok: true, emailNotified }));
}
