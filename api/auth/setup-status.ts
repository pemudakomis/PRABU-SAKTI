import type { Req, Res } from '../_lib.js';

export default function handler(_req: Req, res: Res) {
  const setupCode = process.env.ADMIN_SETUP_CODE?.trim() ?? '';
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ ok: true, setupCodeRequired: setupCode.length > 0 });
}
