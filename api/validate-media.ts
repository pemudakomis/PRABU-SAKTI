/// <reference types="node" />
import { clientIp, rateLimit, type Req, type Res } from './_lib.js';

function check(bytes: Uint8Array, mime: string): { valid: boolean; reason?: string } {
  if (!bytes || bytes.length < 12) return { valid: false, reason: 'File terlalu kecil atau rusak.' };
  const b = bytes;
  const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png =
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a;
  const webp =
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
  const avif =
    b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70 &&
    b[8] === 0x61 && b[9] === 0x76 && b[10] === 0x69 && (b[11] === 0x66 || b[11] === 0x73);
  const pdf = b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d;

  const map: Record<string, [boolean, string]> = {
    'image/jpeg': [jpeg, 'JPEG'],
    'image/png': [png, 'PNG'],
    'image/webp': [webp, 'WebP'],
    'image/avif': [avif, 'AVIF'],
    'application/pdf': [pdf, 'PDF'],
  };
  const entry = map[mime];
  if (!entry) return { valid: false, reason: 'Tipe berkas tidak diizinkan.' };
  return entry[0]
    ? { valid: true }
    : { valid: false, reason: `Signature byte tidak cocok dengan format ${entry[1]}.` };
}

export default function handler(req: Req, res: Res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ valid: false, error: 'Metode tidak diizinkan.' });
  }
  if (!rateLimit(`media:${clientIp(req)}`, 30, 15 * 60 * 1000)) {
    return res.status(429).json({ valid: false, error: 'Terlalu banyak permintaan unggah.' });
  }

  const { mimeType, sizeBytes, headerBase64 } = (req.body ?? {}) as {
    mimeType?: string;
    sizeBytes?: number;
    headerBase64?: string;
  };

  if (!mimeType || typeof sizeBytes !== 'number' || !headerBase64) {
    return res.status(400).json({ valid: false, error: 'Parameter berkas tidak lengkap.' });
  }
  if (sizeBytes <= 0 || sizeBytes > 8 * 1024 * 1024) {
    return res.status(400).json({ valid: false, error: 'Ukuran berkas melebihi batas 8 MB.' });
  }

  try {
    const bytes = Uint8Array.from(Buffer.from(headerBase64, 'base64'));
    const result = check(bytes, mimeType);
    if (!result.valid) {
      return res.status(400).json({ valid: false, error: result.reason || 'Format berkas ditolak.' });
    }
    return res.status(200).json({ valid: true });
  } catch {
    return res.status(400).json({ valid: false, error: 'Gagal memverifikasi header berkas.' });
  }
}
