import { clientIp, rateLimit, type Req, type Res } from './_lib.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

export default function handler(req: Req, res: Res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Metode tidak diizinkan.' });
  }
  if (!rateLimit(`contact:${clientIp(req)}`, 8, 15 * 60 * 1000)) {
    return res
      .status(429)
      .json({ ok: false, error: 'Mohon tunggu beberapa menit sebelum mengirim pesan lagi.' });
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  if (typeof body.honeypot === 'string' && body.honeypot.length > 0) {
    return res.status(400).json({ ok: false, error: 'Data formulir kontak tidak valid.' });
  }

  const name = str(body.name);
  const email = str(body.email);
  const subject = str(body.subject);
  const message = str(body.message);

  if (name.length < 2 || name.length > 120) {
    return res.status(400).json({ ok: false, error: 'Nama minimal 2 karakter' });
  }
  if (!EMAIL_RE.test(email) || email.length > 200) {
    return res.status(400).json({ ok: false, error: 'Alamat email tidak valid' });
  }
  if (subject.length < 3 || subject.length > 200) {
    return res.status(400).json({ ok: false, error: 'Subjek minimal 3 karakter' });
  }
  if (message.length < 10 || message.length > 3000) {
    return res.status(400).json({ ok: false, error: 'Pesan minimal 10 karakter' });
  }

  return res.status(200).json({ ok: true });
}
