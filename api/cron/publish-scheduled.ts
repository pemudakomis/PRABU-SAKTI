import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { DATABASE_ID, header, type Req, type Res } from '../_lib.js';

function getDb() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  const account = JSON.parse(raw) as { private_key?: string };
  if (account.private_key) account.private_key = account.private_key.replace(/\\n/g, '\n');
  if (getApps().length === 0) {
    initializeApp({ credential: cert(account as Parameters<typeof cert>[0]) });
  }
  return getFirestore(getApps()[0], DATABASE_ID);
}

// Dipanggil Vercel Cron (GET) atau manual (POST) dengan header Authorization: Bearer <CRON_SECRET>.
export default async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return res.status(503).json({ ok: false, error: 'CRON_SECRET belum dikonfigurasi.' });
  }
  if (header(req, 'authorization') !== `Bearer ${secret}`) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  let db;
  try {
    db = getDb();
  } catch {
    return res.status(500).json({ ok: false, error: 'FIREBASE_SERVICE_ACCOUNT bukan JSON yang valid.' });
  }
  if (!db) {
    return res.status(503).json({ ok: false, error: 'FIREBASE_SERVICE_ACCOUNT belum dikonfigurasi.' });
  }

  const now = Timestamp.now();
  const snap = await db.collection('articles').where('status', '==', 'SCHEDULED').get();
  let published = 0;
  for (const doc of snap.docs) {
    const data = doc.data();
    const scheduledAt = data.scheduledAt as Timestamp | null | undefined;
    if (!scheduledAt || scheduledAt.toMillis() > now.toMillis()) continue;
    if (data.deletedAt) continue;
    await doc.ref.update({
      status: 'PUBLISHED',
      publishedAt: data.publishedAt ?? scheduledAt,
      updatedAt: now,
    });
    published += 1;
  }

  return res.status(200).json({
    ok: true,
    checkedAt: now.toDate().toISOString(),
    scheduled: snap.size,
    published,
  });
}
