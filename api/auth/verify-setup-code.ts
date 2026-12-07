import crypto from 'node:crypto';
import { clientIp, rateLimit, type Req, type Res } from '../_lib.js';

export default function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Metode tidak diizinkan.' });
  }
  if (!rateLimit(`setup-code:${clientIp(req)}`, 15, 15 * 60 * 1000)) {
    return res
      .status(429)
      .json({ ok: false, error: 'Terlalu banyak percobaan kode aktivasi. Coba lagi nanti.' });
  }

  const configured = process.env.ADMIN_SETUP_CODE?.trim() ?? '';
  if (!configured) return res.status(200).json({ ok: true });

  const body = (req.body ?? {}) as { code?: unknown };
  const submitted = typeof body.code === 'string' ? body.code.trim() : '';
  const a = Buffer.from(submitted, 'utf8');
  const b = Buffer.from(configured, 'utf8');
  const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!valid) {
    return res.status(403).json({ ok: false, error: 'Kode aktivasi Super Admin tidak cocok.' });
  }
  return res.status(200).json({ ok: true });
}
