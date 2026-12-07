# terapkan-perbaikan.ps1
# Jalankan dari folder utama repo PRABU-SAKTI (yang berisi package.json):
#   powershell -ExecutionPolicy Bypass -File .\terapkan-perbaikan.ps1
$ErrorActionPreference = 'Stop'

if (-not (Test-Path 'package.json')) {
    Write-Host 'GAGAL: jalankan skrip ini dari folder utama repo (yang berisi package.json).' -ForegroundColor Red
    exit 1
}

$utf8 = New-Object System.Text.UTF8Encoding($false)

function Write-RepoFile([string]$Path, [string]$Content) {
    $full = Join-Path (Get-Location) $Path
    $dir = Split-Path $full -Parent
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    if ((Test-Path $full) -and -not (Test-Path "$full.bak")) { Copy-Item $full "$full.bak" }
    [System.IO.File]::WriteAllText($full, ($Content.TrimEnd() + "`n"), $utf8)
    Write-Host "  tulis: $Path"
}

Write-Host 'Menulis file perbaikan...' -ForegroundColor Cyan

Write-RepoFile 'api/_lib.ts' @'
/// <reference types="node" />

export interface Req {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  query: Record<string, string | string[] | undefined>;
  body?: unknown;
  socket?: { remoteAddress?: string };
}

export interface Res {
  status(code: number): Res;
  json(body: unknown): void;
  send(body: unknown): void;
  setHeader(name: string, value: string): Res;
}

export const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'ai-studio-applet-webapp-db9c0';
export const DATABASE_ID =
  process.env.FIREBASE_DATABASE_ID || 'ai-studio-b51a873a-56e9-476c-a859-1a23f17fcccf';

export function header(req: Req, name: string): string {
  const v = req.headers[name.toLowerCase()];
  return Array.isArray(v) ? v[0] ?? '' : v ?? '';
}

export function clientIp(req: Req): string {
  const fwd = header(req, 'x-forwarded-for').split(',')[0]?.trim();
  return fwd || req.socket?.remoteAddress || 'unknown';
}

// Rate limit sederhana per instance serverless (best-effort, bukan jaminan global).
const buckets = new Map<string, { count: number; resetAt: number }>();
export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || entry.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= max) return false;
  entry.count += 1;
  return true;
}

export function getOrigin(req: Req): string {
  const configured = process.env.APP_URL || process.env.VITE_SITE_URL;
  if (configured && configured.startsWith('http')) return configured.replace(/\/$/, '');
  const proto = header(req, 'x-forwarded-proto') || 'https';
  const host = header(req, 'x-forwarded-host') || header(req, 'host');
  return `${proto}://${host}`;
}

export function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export interface FsFields {
  [key: string]: {
    stringValue?: string;
    booleanValue?: boolean;
    timestampValue?: string;
    nullValue?: null;
  };
}

const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents`;

type Filter = { field: string; value: string | boolean | null };

function toValue(v: string | boolean | null) {
  if (v === null) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  return { stringValue: v };
}

// Query publik (tanpa kredensial). Filter harus cocok dengan syarat di firestore.rules,
// karena rules Firestore bukan filter: query tanpa filter yang sesuai akan ditolak.
export async function runPublicQuery(collectionId: string, filters: Filter[], limit = 500): Promise<FsFields[]> {
  try {
    const where =
      filters.length === 0
        ? undefined
        : {
            compositeFilter: {
              op: 'AND',
              filters: filters.map((f) => ({
                fieldFilter: { field: { fieldPath: f.field }, op: 'EQUAL', value: toValue(f.value) },
              })),
            },
          };
    const res = await fetch(`${BASE}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId }], where, limit } }),
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{ document?: { fields?: FsFields } }>;
    return rows.filter((r) => r.document).map((r) => r.document?.fields ?? {});
  } catch {
    return [];
  }
}

export async function listPublicCollection(collectionName: string): Promise<FsFields[]> {
  try {
    const res = await fetch(`${BASE}/${collectionName}?pageSize=300`);
    if (!res.ok) return [];
    const data = (await res.json()) as { documents?: Array<{ fields?: FsFields }> };
    return (data.documents ?? []).map((d) => d.fields ?? {});
  } catch {
    return [];
  }
}
'@

Write-RepoFile 'api/contact.ts' @'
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
'@

Write-RepoFile 'api/validate-media.ts' @'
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
'@

Write-RepoFile 'api/auth/setup-status.ts' @'
import type { Req, Res } from '../_lib.js';

export default function handler(_req: Req, res: Res) {
  const setupCode = process.env.ADMIN_SETUP_CODE?.trim() ?? '';
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ ok: true, setupCodeRequired: setupCode.length > 0 });
}
'@

Write-RepoFile 'api/auth/verify-setup-code.ts' @'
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
'@

Write-RepoFile 'api/cron/publish-scheduled.ts' @'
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
'@

Write-RepoFile 'api/seo.ts' @'
import {
  escapeXml,
  getOrigin,
  listPublicCollection,
  runPublicQuery,
  type FsFields,
  type Req,
  type Res,
} from './_lib.js';

const STATIC_PATHS = [
  '/',
  '/sosial',
  '/tentang-kami',
  '/redaksi',
  '/kontak',
  '/pedoman-pemberitaan',
  '/kebijakan-koreksi',
  '/kebijakan-privasi',
  '/disclaimer',
];

function publishedArticles(): Promise<FsFields[]> {
  return runPublicQuery('articles', [
    { field: 'status', value: 'PUBLISHED' },
    { field: 'deletedAt', value: null },
  ]);
}

function cache(res: Res) {
  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
}

async function sitemap(origin: string, res: Res) {
  const [articles, categories, tags, activities] = await Promise.all([
    publishedArticles(),
    listPublicCollection('categories'),
    listPublicCollection('tags'),
    runPublicQuery('socialActivities', [
      { field: 'status', value: 'PUBLISHED' },
      { field: 'publicationConsentConfirmed', value: true },
      { field: 'deletedAt', value: null },
    ]),
  ]);

  const urls: Array<{ loc: string; lastmod?: string }> = STATIC_PATHS.map((p) => ({ loc: `${origin}${p}` }));
  for (const c of categories) if (c.slug?.stringValue) urls.push({ loc: `${origin}/kategori/${c.slug.stringValue}` });
  for (const t of tags) if (t.slug?.stringValue) urls.push({ loc: `${origin}/tag/${t.slug.stringValue}` });
  for (const a of articles) {
    if (!a.slug?.stringValue) continue;
    urls.push({
      loc: `${origin}/berita/${a.slug.stringValue}`,
      lastmod: a.updatedAt?.timestampValue || a.publishedAt?.timestampValue,
    });
  }
  for (const act of activities) {
    if (!act.slug?.stringValue) continue;
    urls.push({ loc: `${origin}/sosial/${act.slug.stringValue}`, lastmod: act.updatedAt?.timestampValue });
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) =>
      `  <url>\n    <loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>` : ''}\n  </url>`
  )
  .join('\n')}
</urlset>`;
  cache(res);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.status(200).send(xml);
}

async function newsSitemap(origin: string, res: Res) {
  const cutoff = Date.now() - 48 * 60 * 60 * 1000;
  const recent = (await publishedArticles()).filter((a) => {
    const pub = a.publishedAt?.timestampValue;
    return pub ? new Date(pub).getTime() >= cutoff : false;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${recent
  .map(
    (a) => `  <url>
    <loc>${escapeXml(`${origin}/berita/${a.slug?.stringValue ?? ''}`)}</loc>
    <news:news>
      <news:publication>
        <news:name>PRABU SAKTI</news:name>
        <news:language>id</news:language>
      </news:publication>
      <news:publication_date>${escapeXml(a.publishedAt?.timestampValue ?? '')}</news:publication_date>
      <news:title>${escapeXml(a.title?.stringValue ?? '')}</news:title>
    </news:news>
  </url>`
  )
  .join('\n')}
</urlset>`;
  cache(res);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.status(200).send(xml);
}

async function feed(origin: string, res: Res) {
  const items = (await publishedArticles())
    .sort(
      (a, b) =>
        new Date(b.publishedAt?.timestampValue ?? 0).getTime() -
        new Date(a.publishedAt?.timestampValue ?? 0).getTime()
    )
    .slice(0, 30);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>PRABU SAKTI — Portal Berita &amp; Aksi Sosial</title>
    <link>${escapeXml(origin)}</link>
    <description>Liputan berita digital dan publikasi kegiatan sosial PRABU SAKTI PEDULI.</description>
    <language>id-ID</language>
${items
  .map((a) => {
    const link = `${origin}/berita/${a.slug?.stringValue ?? ''}`;
    const pub = a.publishedAt?.timestampValue || new Date().toISOString();
    return `    <item>
      <title>${escapeXml(a.title?.stringValue ?? '')}</title>
      <link>${escapeXml(link)}</link>
      <guid>${escapeXml(link)}</guid>
      <pubDate>${new Date(pub).toUTCString()}</pubDate>
      <description>${escapeXml(a.excerpt?.stringValue ?? '')}</description>
    </item>`;
  })
  .join('\n')}
  </channel>
</rss>`;
  cache(res);
  res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
  return res.status(200).send(xml);
}

function robots(origin: string, res: Res) {
  const txt = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api',
    'Disallow: /pencarian',
    `Sitemap: ${origin}/sitemap.xml`,
    `Sitemap: ${origin}/news-sitemap.xml`,
  ].join('\n');
  cache(res);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  return res.status(200).send(txt);
}

export default async function handler(req: Req, res: Res) {
  const origin = getOrigin(req);
  const t = Array.isArray(req.query.t) ? req.query.t[0] : req.query.t;
  switch (t) {
    case 'sitemap':
      return sitemap(origin, res);
    case 'news':
      return newsSitemap(origin, res);
    case 'feed':
      return feed(origin, res);
    case 'robots':
      return robots(origin, res);
    default:
      return res.status(404).send('Not found');
  }
}
'@

Write-RepoFile 'vercel.json' @'
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "vite",
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "crons": [
    { "path": "/api/cron/publish-scheduled", "schedule": "0 1 * * *" }
  ],
  "rewrites": [
    { "source": "/sitemap.xml", "destination": "/api/seo?t=sitemap" },
    { "source": "/news-sitemap.xml", "destination": "/api/seo?t=news" },
    { "source": "/feed.xml", "destination": "/api/seo?t=feed" },
    { "source": "/robots.txt", "destination": "/api/seo?t=robots" },
    { "source": "/((?!api/).*)", "destination": "/index.html" }
  ]
}
'@

Write-RepoFile 'firebase.json' @'
{
  "firestore": {
    "database": "ai-studio-b51a873a-56e9-476c-a859-1a23f17fcccf",
    "rules": "firestore.rules"
  }
}
'@

Write-RepoFile '.firebaserc' @'
{
  "projects": {
    "default": "ai-studio-applet-webapp-db9c0"
  }
}
'@


Write-Host 'Memasang firebase-admin (dipakai cron penerbitan terjadwal)...' -ForegroundColor Cyan
npm install firebase-admin
if ($LASTEXITCODE -ne 0) { Write-Host 'npm install firebase-admin gagal. Kirim pesan errornya ke Claude.' -ForegroundColor Red; exit 1 }

Write-Host 'Verifikasi (tsc + test + build)...' -ForegroundColor Cyan
npm run verify
if ($LASTEXITCODE -ne 0) { Write-Host 'Verifikasi gagal. Kirim pesan error pertama ke Claude.' -ForegroundColor Red; exit 1 }

Write-Host ''
Write-Host 'SELESAI. Langkah berikutnya:' -ForegroundColor Green
Write-Host '  1. git checkout -b perbaikan-api-vercel'
Write-Host '  2. git add . ; git commit -m "Pindahkan endpoint Express ke Vercel Functions"'
Write-Host '  3. git push -u origin perbaikan-api-vercel   (Vercel membuat Preview Deployment)'
Write-Host '  4. Isi env var di Vercel: CRON_SECRET, ADMIN_SETUP_CODE, VITE_SITE_URL, APP_URL, FIREBASE_SERVICE_ACCOUNT'
Write-Host '  5. firebase login ; firebase deploy --only firestore:rules'
