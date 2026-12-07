import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export function isArticleDueForPublish(
  article: { status?: string; scheduledAt?: string | null; deletedAt?: string | null },
  nowMs: number = Date.now()
): boolean {
  if (article.status !== 'SCHEDULED' || article.deletedAt || !article.scheduledAt) return false;
  const scheduledMs = Date.parse(article.scheduledAt);
  return Number.isFinite(scheduledMs) && scheduledMs <= nowMs;
}

function validateImageMagicBytesLocal(
  bytes: Uint8Array,
  declaredMime: string
): { valid: boolean; reason?: string } {
  if (!bytes || bytes.length < 12) {
    return { valid: false, reason: 'File terlalu kecil atau rusak.' };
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

  switch (declaredMime) {
    case 'image/jpeg':
      return isJpeg ? { valid: true } : { valid: false, reason: 'Signature byte tidak cocok dengan format JPEG.' };
    case 'image/png':
      return isPng ? { valid: true } : { valid: false, reason: 'Signature byte tidak cocok dengan format PNG.' };
    case 'image/webp':
      return isWebp ? { valid: true } : { valid: false, reason: 'Signature byte tidak cocok dengan format WebP.' };
    case 'image/avif':
      return isAvif ? { valid: true } : { valid: false, reason: 'Signature byte tidak cocok dengan format AVIF.' };
    case 'application/pdf':
      return isPdf ? { valid: true } : { valid: false, reason: 'Signature byte tidak cocok dengan dokumen PDF.' };
    default:
      return { valid: false, reason: 'Tipe file tidak diizinkan.' };
  }
}

export function checkFilenameMimeConsistency(filename: string | undefined, mimeType: string): boolean {
  if (!filename || !filename.includes('.')) return true;
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const allowedExts: Record<string, string[]> = {
    'image/jpeg': ['jpg', 'jpeg'],
    'image/png': ['png'],
    'image/webp': ['webp'],
    'image/avif': ['avif'],
    'application/pdf': ['pdf'],
  };
  return (allowedExts[mimeType] ?? []).includes(ext);
}

function validateContactPayload(body: Record<string, unknown>):
  | { ok: true; data: { name: string; email: string; subject: string; message: string } }
  | { ok: false; error: string } {
  const honeypot = typeof body.honeypot === 'string' ? body.honeypot : '';
  if (honeypot.length > 0) {
    return { ok: false, error: 'Permintaan ditolak.' };
  }
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';

  if (name.length < 2 || name.length > 120) {
    return { ok: false, error: 'Nama minimal 2 dan maksimal 120 karakter.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) {
    return { ok: false, error: 'Alamat email tidak valid.' };
  }
  if (subject.length < 3 || subject.length > 200) {
    return { ok: false, error: 'Subjek minimal 3 dan maksimal 200 karakter.' };
  }
  if (message.length < 10 || message.length > 3000) {
    return { ok: false, error: 'Pesan minimal 10 dan maksimal 3000 karakter.' };
  }
  return { ok: true, data: { name, email, subject, message } };
}

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId: string;
  apiKey?: string;
}

const DEFAULT_FIREBASE_APP_CONFIG: FirebaseAppletConfig = {
  projectId: 'ai-studio-applet-webapp-db9c0',
  firestoreDatabaseId: 'ai-studio-b51a873a-56e9-476c-a859-1a23f17fcccf',
};

let cachedFirebaseTarget: FirebaseAppletConfig | null = null;

function loadFirebaseTarget(): FirebaseAppletConfig {
  const envProject = process.env.FIREBASE_PROJECT_ID?.trim();
  const envDb = process.env.FIREBASE_DATABASE_ID?.trim();
  const envApiKey = process.env.FIREBASE_API_KEY?.trim() || process.env.VITE_FIREBASE_API_KEY?.trim();
  if (envProject && envDb && envApiKey) {
    return { projectId: envProject, firestoreDatabaseId: envDb, apiKey: envApiKey };
  }
  if (!cachedFirebaseTarget) {
    let fileCfg: Partial<FirebaseAppletConfig> = {};
    try {
      const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (fs.existsSync(configPath)) {
        fileCfg = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Partial<FirebaseAppletConfig>;
      }
    } catch {
      fileCfg = {};
    }
    cachedFirebaseTarget = {
      projectId: envProject || fileCfg.projectId || DEFAULT_FIREBASE_APP_CONFIG.projectId,
      firestoreDatabaseId:
        envDb || fileCfg.firestoreDatabaseId || DEFAULT_FIREBASE_APP_CONFIG.firestoreDatabaseId,
      apiKey: envApiKey || fileCfg.apiKey,
    };
  }
  return cachedFirebaseTarget;
}

const MAX_RATE_BUCKET_SIZE = 2000;
const PRUNE_TRIGGER_SIZE = 500;
const rateBucket = new Map<string, { count: number; resetAt: number }>();

export function pruneRateBucket(now: number = Date.now()): void {
  for (const [k, v] of rateBucket.entries()) {
    if (v.resetAt < now) {
      rateBucket.delete(k);
    }
  }
  while (rateBucket.size > MAX_RATE_BUCKET_SIZE) {
    const oldestKey = rateBucket.keys().next().value;
    if (oldestKey === undefined) break;
    rateBucket.delete(oldestKey);
  }
}

export function getRateBucketSize(): number {
  return rateBucket.size;
}

export function clearRateBucketForTests(): void {
  rateBucket.clear();
}

export function checkRateLimit(key: string, maxRequests: number, windowMs: number, now: number = Date.now()): boolean {
  if (rateBucket.size >= PRUNE_TRIGGER_SIZE) {
    pruneRateBucket(now);
  }
  const entry = rateBucket.get(key);
  if (!entry || entry.resetAt < now) {
    rateBucket.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

export function constantTimeEquals(aStr: string, bStr: string): boolean {
  const a = Buffer.from(aStr, 'utf8');
  const b = Buffer.from(bStr, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface NodeHttpRequestLike {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  query?: Record<string, unknown>;
  ip?: string;
  protocol?: string;
  socket?: { remoteAddress?: string };
  on?: (event: string, listener: (chunk: Buffer | string) => void) => void;
}

export interface NodeHttpResponseLike {
  statusCode?: number;
  setHeader: (name: string, value: string) => void;
  status?: (code: number) => NodeHttpResponseLike;
  json?: (payload: unknown) => void;
  send?: (body: string) => void;
  end?: (chunk?: string) => void;
}

export function getHeaderValue(
  headers: Record<string, string | string[] | undefined>,
  key: string
): string {
  const raw = headers[key.toLowerCase()] ?? headers[key];
  if (Array.isArray(raw)) return raw[0] ?? '';
  return raw ?? '';
}

export function getClientIp(req: NodeHttpRequestLike): string {
  const realIp = getHeaderValue(req.headers, 'x-real-ip').trim();
  if (realIp) return realIp;
  if (req.ip) return req.ip;
  const forwarded = getHeaderValue(req.headers, 'x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return req.socket?.remoteAddress || 'unknown';
}

export function getRequestOrigin(req: NodeHttpRequestLike, fallbackPort = 3000): string {
  const configured = process.env.APP_URL || process.env.VITE_SITE_URL;
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/$/, '');
  }
  const protoHeader = getHeaderValue(req.headers, 'x-forwarded-proto');
  const proto = protoHeader.split(',')[0]?.trim() || req.protocol || 'http';
  const host =
    getHeaderValue(req.headers, 'x-forwarded-host') ||
    getHeaderValue(req.headers, 'host') ||
    `localhost:${fallbackPort}`;
  return `${proto}://${host}`;
}

export async function readJsonBody(req: NodeHttpRequestLike): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (Buffer.isBuffer(req.body)) {
    try {
      return JSON.parse(req.body.toString('utf8')) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (typeof req.on === 'function') {
    const raw = await new Promise<string>((resolve) => {
      let data = '';
      let settled = false;
      const done = (val: string) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };
      req.on!('data', (chunk) => {
        if (data.length < 1024 * 1024) {
          data += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
        }
      });
      req.on!('end', () => done(data));
      req.on!('error', () => done(''));
    });
    if (raw.trim()) {
      try {
        return JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return {};
      }
    }
  }
  return {};
}

export function applySecurityHeaders(res: NodeHttpResponseLike): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

export function sendJson(res: NodeHttpResponseLike, statusCode: number, payload: unknown): void {
  applySecurityHeaders(res);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const statusRes = res.status(statusCode);
    if (typeof statusRes.json === 'function') {
      statusRes.json(payload);
      return;
    }
  }
  res.statusCode = statusCode;
  res.end?.(JSON.stringify(payload));
}

export function sendText(
  res: NodeHttpResponseLike,
  statusCode: number,
  contentType: string,
  body: string
): void {
  applySecurityHeaders(res);
  res.setHeader('Content-Type', `${contentType}; charset=utf-8`);
  if (typeof res.status === 'function' && typeof res.send === 'function') {
    const statusRes = res.status(statusCode);
    if (typeof statusRes.send === 'function') {
      statusRes.send(body);
      return;
    }
  }
  res.statusCode = statusCode;
  res.end?.(body);
}

export function getAuthSetupStatus(): { ok: true; setupCodeRequired: boolean } {
  const setupCode = process.env.ADMIN_SETUP_CODE?.trim() ?? '';
  return {
    ok: true,
    setupCodeRequired: setupCode.length > 0,
  };
}

export function verifyAdminSetupCode(
  body: Record<string, unknown>,
  clientIp: string
): { status: number; body: Record<string, unknown> } {
  const clientKey = `setup-code:${clientIp || 'unknown'}`;
  if (!checkRateLimit(clientKey, 15, 15 * 60 * 1000)) {
    return {
      status: 429,
      body: {
        ok: false,
        error: 'Terlalu banyak percobaan kode aktivasi. Coba lagi nanti.',
      },
    };
  }

  const configuredCode = process.env.ADMIN_SETUP_CODE?.trim() ?? '';
  if (!configuredCode) {
    return { status: 200, body: { ok: true } };
  }

  const submitted = typeof body?.code === 'string' ? body.code.trim() : '';
  if (!constantTimeEquals(submitted, configuredCode)) {
    return {
      status: 403,
      body: {
        ok: false,
        error: 'Kode aktivasi Super Admin tidak cocok.',
      },
    };
  }

  return { status: 200, body: { ok: true } };
}

export type StaffVerificationResult =
  | { ok: true; uid: string; role: string }
  | { ok: false; status: number; error: string };

const ALLOWED_MEDIA_ROLES = new Set([
  'SUPER_ADMIN',
  'ADMINISTRATOR',
  'PEMIMPIN_REDAKSI',
  'EDITOR',
  'AUTHOR',
]);

export async function verifyFirebaseStaffToken(
  authHeader: string | undefined
): Promise<StaffVerificationResult> {
  const match = typeof authHeader === 'string' ? /^Bearer\s+([^\s]+)$/i.exec(authHeader.trim()) : null;
  const idToken = match?.[1] ?? '';
  if (!idToken || idToken.length < 20) {
    return {
      ok: false,
      status: 401,
      error: 'Sesi pengguna diperlukan untuk memvalidasi unggahan media.',
    };
  }

  const { projectId, firestoreDatabaseId, apiKey } = loadFirebaseTarget();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: 'Konfigurasi autentikasi server belum tersedia.',
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
      }
    );
    clearTimeout(timer);

    if (!lookupRes.ok) {
      return {
        ok: false,
        status: 401,
        error: 'Token autentikasi tidak valid atau kedaluwarsa.',
      };
    }

    const lookupData = (await lookupRes.json()) as {
      users?: Array<{ localId?: string; disabled?: boolean }>;
    };
    const userRec = lookupData.users?.[0];
    const uid = userRec?.localId;
    if (!uid || userRec?.disabled) {
      return {
        ok: false,
        status: 401,
        error: 'Akun pengguna tidak aktif atau tidak ditemukan.',
      };
    }

    const baseDocsUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents`;

    // Verify staff role using the caller's own verified ID token (allowed by isOwner(uid) rule)
    const [roleRes, bootstrapRes] = await Promise.all([
      fetch(`${baseDocsUrl}/roles/${encodeURIComponent(uid)}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      }).catch(() => null),
      fetch(`${baseDocsUrl}/system/bootstrap`).catch(() => null),
    ]);

    if (bootstrapRes?.ok) {
      const bootDoc = (await bootstrapRes.json()) as FirestoreDocRecord;
      if (
        bootDoc.fields?.claimed?.booleanValue === true &&
        bootDoc.fields?.ownerUid?.stringValue === uid
      ) {
        return { ok: true, uid, role: 'SUPER_ADMIN' };
      }
    }

    if (roleRes?.ok) {
      const roleDoc = (await roleRes.json()) as FirestoreDocRecord;
      const active = roleDoc.fields?.active?.booleanValue === true;
      const role = roleDoc.fields?.role?.stringValue ?? '';
      if (active && ALLOWED_MEDIA_ROLES.has(role)) {
        return { ok: true, uid, role };
      }
    }

    return {
      ok: false,
      status: 403,
      error: 'Akses ditolak: akun Anda belum memiliki peran redaksi aktif.',
    };
  } catch {
    return {
      ok: false,
      status: 503,
      error: 'Gagal memverifikasi token autentikasi.',
    };
  }
}

export async function validateMediaPayload(
  body: Record<string, unknown>,
  clientIp: string,
  authHeader?: string,
  options?: {
    tokenVerifier?: (header: string | undefined) => Promise<StaffVerificationResult>;
  }
): Promise<{ status: number; body: Record<string, unknown> }> {
  const clientKey = `media:${clientIp || 'unknown'}`;
  if (!checkRateLimit(clientKey, 30, 15 * 60 * 1000)) {
    return {
      status: 429,
      body: { valid: false, error: 'Terlalu banyak permintaan unggah.' },
    };
  }

  const verifyFn = options?.tokenVerifier ?? verifyFirebaseStaffToken;
  const authCheck = await verifyFn(authHeader);
  if (!authCheck.ok) {
    return {
      status: authCheck.status,
      body: { valid: false, error: authCheck.error },
    };
  }

  if (!checkRateLimit(`media-uid:${authCheck.uid}`, 30, 15 * 60 * 1000)) {
    return {
      status: 429,
      body: { valid: false, error: 'Batas permintaan unggah akun tercapai.' },
    };
  }

  const mimeType = typeof body?.mimeType === 'string' ? body.mimeType : '';
  const sizeBytes = typeof body?.sizeBytes === 'number' ? body.sizeBytes : NaN;
  const headerBase64 = typeof body?.headerBase64 === 'string' ? body.headerBase64 : '';
  const filename = typeof body?.filename === 'string' ? body.filename : undefined;

  if (!mimeType || !Number.isFinite(sizeBytes) || !headerBase64) {
    return {
      status: 400,
      body: { valid: false, error: 'Parameter berkas tidak lengkap.' },
    };
  }

  if (!checkFilenameMimeConsistency(filename, mimeType)) {
    return {
      status: 400,
      body: { valid: false, error: 'Ekstensi berkas tidak sesuai dengan tipe MIME.' },
    };
  }

  if (sizeBytes <= 0 || sizeBytes > 8 * 1024 * 1024) {
    return {
      status: 400,
      body: { valid: false, error: 'Ukuran berkas melebihi batas 8 MB.' },
    };
  }

  try {
    const bytes = Uint8Array.from(Buffer.from(headerBase64, 'base64'));
    const check = validateImageMagicBytesLocal(bytes, mimeType);
    if (!check.valid) {
      return {
        status: 400,
        body: { valid: false, error: check.reason || 'Format berkas ditolak.' },
      };
    }
    return { status: 200, body: { valid: true, uid: authCheck.uid } };
  } catch {
    return {
      status: 400,
      body: { valid: false, error: 'Gagal memverifikasi header berkas.' },
    };
  }
}

export async function processContactSubmission(
  body: Record<string, unknown>,
  clientIp: string
): Promise<{ status: number; body: Record<string, unknown> }> {
  const clientKey = `contact:${clientIp || 'unknown'}`;
  if (!checkRateLimit(clientKey, 8, 15 * 60 * 1000)) {
    return {
      status: 429,
      body: { ok: false, error: 'Mohon tunggu beberapa menit sebelum mengirim pesan lagi.' },
    };
  }

  const parsed = validateContactPayload(body);
  if (!parsed.ok) {
    return {
      status: 400,
      body: {
        ok: false,
        error: parsed.error,
      },
    };
  }

  let persistedByServer = false;
  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawSa && rawSa.startsWith('{')) {
    try {
      const sa = JSON.parse(rawSa) as ServiceAccountJson;
      if (sa.client_email && sa.private_key) {
        const accessToken = await getGoogleAccessToken(sa);
        const { projectId, firestoreDatabaseId } = loadFirebaseTarget();
        const baseDocsUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents`;
        const msgId = `msg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
        const nowIso = new Date().toISOString();

        const createRes = await fetch(
          `${baseDocsUrl}/contactMessages?documentId=${encodeURIComponent(msgId)}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              fields: {
                id: { stringValue: msgId },
                name: { stringValue: parsed.data.name },
                email: { stringValue: parsed.data.email },
                subject: { stringValue: parsed.data.subject },
                message: { stringValue: parsed.data.message },
                status: { stringValue: 'NEW' },
                createdAt: { timestampValue: nowIso },
              },
            }),
          }
        );
        if (createRes.ok) {
          persistedByServer = true;
        }
      }
    } catch {
      // Fall back to persistedByServer: false so client Firestore submission handles delivery
      persistedByServer = false;
    }
  }

  let emailNotified = false;
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const recipient = process.env.CONTACT_EMAIL_TO?.trim();
  const emailConfigured = Boolean(resendKey && recipient && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient));

  if (emailConfigured && resendKey && recipient) {
    try {
      const cleanSubject = parsed.data.subject.replace(/[\r\n]+/g, ' ').slice(0, 140);
      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'PRABU SAKTI <onboarding@resend.dev>',
          to: [recipient],
          reply_to: parsed.data.email,
          subject: `[Kontak Redaksi] ${cleanSubject}`,
          text: [
            `Nama: ${parsed.data.name}`,
            `Email: ${parsed.data.email}`,
            `Subjek: ${cleanSubject}`,
            '',
            parsed.data.message,
          ].join('\n'),
        }),
      });
      emailNotified = emailRes.ok;
    } catch {
      emailNotified = false;
    }
  }

  return {
    status: 200,
    body: {
      ok: true,
      persistedByServer,
      emailNotified,
      emailConfigured,
    },
  };
}

interface ServiceAccountJson {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function getGoogleAccessToken(sa: ServiceAccountJson): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: tokenUri,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const signingInput = `${header}.${claimSet}`;
  const normalizedKey = sa.private_key.replace(/\\n/g, '\n');
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(normalizedKey));

  const assertion = `${signingInput}.${signature}`;
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });

  if (!res.ok) {
    throw new Error(`OAuth2 token request failed (${res.status})`);
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Missing access_token in OAuth2 response');
  }
  return data.access_token;
}

interface FirestoreFieldVal {
  stringValue?: string;
  booleanValue?: boolean;
  timestampValue?: string;
}

interface FirestoreDocRecord {
  name?: string;
  fields?: Record<string, FirestoreFieldVal>;
}

export async function executeScheduledPublishing(
  authHeader: string | undefined
): Promise<{ status: number; body: Record<string, unknown> }> {
  const secret = process.env.CRON_SECRET?.trim() ?? '';
  if (!secret) {
    return {
      status: 503,
      body: { ok: false, error: 'CRON_SECRET belum dikonfigurasi.' },
    };
  }

  const bearerOk = authHeader ? constantTimeEquals(authHeader, `Bearer ${secret}`) : false;
  if (!bearerOk) {
    return { status: 401, body: { ok: false, error: 'Unauthorized' } };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const nowMs = now.getTime();
  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();

  if (!rawSa) {
    return {
      status: 503,
      body: {
        ok: false,
        mode: 'unconfigured-service-account',
        checkedAt: nowIso,
        publishedCount: 0,
        error:
          'FIREBASE_SERVICE_ACCOUNT_JSON belum dikonfigurasi di server. Publikasi terjadwal otomatis tidak aktif; gunakan tombol Terbitkan Jatuh Tempo di Dashboard CMS atau lengkapi kredensial Service Account.',
      },
    };
  }

  let serviceAccount: ServiceAccountJson;
  try {
    serviceAccount = JSON.parse(rawSa) as ServiceAccountJson;
    if (!serviceAccount.client_email || !serviceAccount.private_key) {
      throw new Error('Incomplete service account JSON');
    }
  } catch {
    return {
      status: 500,
      body: {
        ok: false,
        error: 'Format FIREBASE_SERVICE_ACCOUNT_JSON tidak valid.',
      },
    };
  }

  try {
    const accessToken = await getGoogleAccessToken(serviceAccount);
    const { projectId, firestoreDatabaseId } = loadFirebaseTarget();
    const baseDocsUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents`;

    const allScheduledDocs: FirestoreDocRecord[] = [];
    let lastDocName: string | undefined;
    const pageLimit = 100;
    const maxPages = 5;

    for (let page = 0; page < maxPages; page++) {
      const structuredQuery: Record<string, unknown> = {
        from: [{ collectionId: 'articles' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'status' },
            op: 'EQUAL',
            value: { stringValue: 'SCHEDULED' },
          },
        },
        orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
        limit: pageLimit,
      };
      if (lastDocName) {
        structuredQuery.startAt = {
          values: [{ referenceValue: lastDocName }],
          before: false,
        };
      }

      const queryRes = await fetch(`${baseDocsUrl}:runQuery`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ structuredQuery }),
      });

      if (!queryRes.ok) {
        throw new Error(`Firestore runQuery failed (${queryRes.status})`);
      }

      const rows = (await queryRes.json()) as Array<{ document?: FirestoreDocRecord }>;
      const docs = rows
        .map((r) => r.document)
        .filter((docRec): docRec is FirestoreDocRecord => Boolean(docRec?.name && docRec?.fields));

      allScheduledDocs.push(...docs);
      if (docs.length < pageLimit) break;
      lastDocName = docs[docs.length - 1]?.name;
      if (!lastDocName) break;
    }

    const dueDocs = allScheduledDocs.filter((docRec) =>
      isArticleDueForPublish(
        {
          status: docRec.fields?.status?.stringValue,
          scheduledAt: docRec.fields?.scheduledAt?.timestampValue ?? null,
          deletedAt: docRec.fields?.deletedAt?.timestampValue ?? null,
        },
        nowMs
      )
    );

    const publishedIds: string[] = [];

    for (const docRec of dueDocs) {
      const docName = docRec.name!;
      const docId = docName.split('/').pop() || docName;
      const existingPub = docRec.fields?.publishedAt?.timestampValue;
      const patchUrl = `https://firestore.googleapis.com/v1/${docName}?updateMask.fieldPaths=status&updateMask.fieldPaths=publishedAt&updateMask.fieldPaths=updatedAt`;

      const patchRes = await fetch(patchUrl, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            status: { stringValue: 'PUBLISHED' },
            publishedAt: { timestampValue: existingPub || nowIso },
            updatedAt: { timestampValue: nowIso },
          },
        }),
      });

      if (patchRes.ok) {
        publishedIds.push(docId);
        const logId = `log-cron-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const title = docRec.fields?.title?.stringValue || docId;
        await fetch(`${baseDocsUrl}/auditLogs?documentId=${encodeURIComponent(logId)}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            fields: {
              id: { stringValue: logId },
              actorUid: { stringValue: 'system-cron' },
              actorEmail: { stringValue: serviceAccount.client_email.slice(0, 200) },
              actorRole: { stringValue: 'SYSTEM_CRON' },
              action: { stringValue: 'CRON_PUBLISH_SCHEDULED' },
              targetType: { stringValue: 'article' },
              targetId: { stringValue: docId },
              summary: { stringValue: `Publikasi terjadwal otomatis: ${title}`.slice(0, 400) },
              createdAt: { timestampValue: nowIso },
            },
          }),
        }).catch(() => undefined);
      }
    }

    return {
      status: 200,
      body: {
        ok: true,
        mode: 'executed',
        checkedAt: nowIso,
        dueCount: dueDocs.length,
        publishedCount: publishedIds.length,
        publishedIds,
      },
    };
  } catch (err) {
    return {
      status: 500,
      body: {
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal menjalankan publikasi terjadwal.',
      },
    };
  }
}

export function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtmlAttr(str: string): string {
  return escapeXml(str);
}

async function fetchPublicFirestoreCollection(
  collectionName: string
): Promise<Array<Record<string, FirestoreFieldVal>>> {
  const { projectId, firestoreDatabaseId } = loadFirebaseTarget();
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents:runQuery`;
  const results: Array<Record<string, FirestoreFieldVal>> = [];
  let lastDocName: string | undefined;
  const pageLimit = 200;
  const maxPages = 10; // Up to 2,000 docs safely within serverless timeout

  let whereClause: Record<string, unknown> | undefined;
  if (collectionName === 'articles') {
    whereClause = {
      fieldFilter: {
        field: { fieldPath: 'status' },
        op: 'EQUAL',
        value: { stringValue: 'PUBLISHED' },
      },
    };
  } else if (collectionName === 'socialActivities') {
    whereClause = {
      compositeFilter: {
        op: 'AND',
        filters: [
          {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'PUBLISHED' },
            },
          },
          {
            fieldFilter: {
              field: { fieldPath: 'publicationConsentConfirmed' },
              op: 'EQUAL',
              value: { booleanValue: true },
            },
          },
        ],
      },
    };
  }

  try {
    for (let page = 0; page < maxPages; page++) {
      const structuredQuery: Record<string, unknown> = {
        from: [{ collectionId: collectionName }],
        orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
        limit: pageLimit,
      };
      if (whereClause) structuredQuery.where = whereClause;
      if (lastDocName) {
        structuredQuery.startAt = {
          values: [{ referenceValue: lastDocName }],
          before: false,
        };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const response = await fetch(baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ structuredQuery }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!response.ok) break;
      const rows = (await response.json()) as Array<{
        document?: FirestoreDocRecord;
      }>;
      const docs = rows
        .map((r) => r.document)
        .filter((d): d is FirestoreDocRecord => Boolean(d?.name && d?.fields));

      for (const d of docs) {
        results.push(d.fields!);
      }

      if (docs.length < pageLimit) break;
      lastDocName = docs[docs.length - 1]?.name;
      if (!lastDocName) break;
    }
    return results;
  } catch {
    return results;
  }
}

export function sortArticlesNewestFirst<
  T extends { publishedAt?: string; createdAt?: string }
>(articles: T[]): T[] {
  return [...articles].sort((a, b) => {
    const msA = Date.parse(a.publishedAt || a.createdAt || '') || 0;
    const msB = Date.parse(b.publishedAt || b.createdAt || '') || 0;
    return msB - msA;
  });
}

export function buildRobotsTxt(origin: string): string {
  const cleanOrigin = origin.replace(/\/$/, '');
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api',
    'Disallow: /pencarian',
    `Sitemap: ${cleanOrigin}/sitemap.xml`,
    `Sitemap: ${cleanOrigin}/news-sitemap.xml`,
  ].join('\n');
}

export function buildSitemapXml(
  origin: string,
  collections: {
    articles: Array<{ slug: string; status?: string; deletedAt?: string; lastmod?: string; isSample?: boolean }>;
    categories: Array<{ slug: string }>;
    tags: Array<{ slug: string }>;
    socialActivities: Array<{
      slug: string;
      status?: string;
      publicationConsentConfirmed?: boolean;
      deletedAt?: string;
      lastmod?: string;
      isSample?: boolean;
    }>;
  }
): string {
  const cleanOrigin = origin.replace(/\/$/, '');
  const staticPaths = [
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

  const urls: Array<{ loc: string; lastmod?: string }> = staticPaths.map((p) => ({
    loc: `${cleanOrigin}${p}`,
  }));

  for (const c of collections.categories) {
    if (c.slug) urls.push({ loc: `${cleanOrigin}/kategori/${c.slug}` });
  }
  for (const t of collections.tags) {
    if (t.slug) urls.push({ loc: `${cleanOrigin}/tag/${t.slug}` });
  }
  for (const a of collections.articles) {
    if (a.status === 'PUBLISHED' && !a.deletedAt && !a.isSample && a.slug) {
      urls.push({ loc: `${cleanOrigin}/berita/${a.slug}`, lastmod: a.lastmod });
    }
  }
  for (const act of collections.socialActivities) {
    if (
      act.status === 'PUBLISHED' &&
      act.publicationConsentConfirmed === true &&
      !act.deletedAt &&
      !act.isSample &&
      act.slug
    ) {
      urls.push({ loc: `${cleanOrigin}/sosial/${act.slug}`, lastmod: act.lastmod });
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>` : ''}
  </url>`
  )
  .join('\n')}
</urlset>`;
}

export function buildNewsSitemapXml(
  origin: string,
  articles: Array<{
    slug: string;
    title: string;
    status?: string;
    deletedAt?: string;
    publishedAt?: string;
    isSample?: boolean;
  }>,
  nowMs: number = Date.now()
): string {
  const cleanOrigin = origin.replace(/\/$/, '');
  const cutoff = nowMs - 48 * 60 * 60 * 1000;
  const recentPublished = sortArticlesNewestFirst(
    articles.filter((a) => {
      if (a.status !== 'PUBLISHED' || a.deletedAt || a.isSample || !a.publishedAt || !a.slug) return false;
      const ms = Date.parse(a.publishedAt);
      return Number.isFinite(ms) && ms >= cutoff;
    })
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${recentPublished
  .map((a) => `  <url>
    <loc>${escapeXml(`${cleanOrigin}/berita/${a.slug}`)}</loc>
    <news:news>
      <news:publication>
        <news:name>PRABU SAKTI</news:name>
        <news:language>id</news:language>
      </news:publication>
      <news:publication_date>${escapeXml(a.publishedAt!)}</news:publication_date>
      <news:title>${escapeXml(a.title)}</news:title>
    </news:news>
  </url>`)
  .join('\n')}
</urlset>`;
}

export function buildRssFeedXml(
  origin: string,
  articles: Array<{
    slug: string;
    title: string;
    excerpt?: string;
    status?: string;
    deletedAt?: string;
    publishedAt?: string;
    createdAt?: string;
    isSample?: boolean;
  }>
): string {
  const cleanOrigin = origin.replace(/\/$/, '');
  const published = sortArticlesNewestFirst(
    articles.filter((a) => a.status === 'PUBLISHED' && !a.deletedAt && !a.isSample && a.slug)
  ).slice(0, 30);

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>PRABU SAKTI — Portal Berita &amp; Aksi Sosial</title>
    <link>${escapeXml(cleanOrigin)}</link>
    <description>Liputan berita digital dan publikasi kegiatan sosial PRABU SAKTI PEDULI.</description>
    <language>id-ID</language>
${published
  .map((a) => {
    const pub = a.publishedAt || a.createdAt || new Date().toISOString();
    return `    <item>
      <title>${escapeXml(a.title)}</title>
      <link>${escapeXml(`${cleanOrigin}/berita/${a.slug}`)}</link>
      <guid>${escapeXml(`${cleanOrigin}/berita/${a.slug}`)}</guid>
      <pubDate>${new Date(pub).toUTCString()}</pubDate>
      <description>${escapeXml(a.excerpt || '')}</description>
    </item>`;
  })
  .join('\n')}
  </channel>
</rss>`;
}

export async function generateSitemapXml(origin: string): Promise<string> {
  const [articles, categories, tags, socialActivities] = await Promise.all([
    fetchPublicFirestoreCollection('articles'),
    fetchPublicFirestoreCollection('categories'),
    fetchPublicFirestoreCollection('tags'),
    fetchPublicFirestoreCollection('socialActivities'),
  ]);

  return buildSitemapXml(origin, {
    articles: articles.map((a) => ({
      slug: a.slug?.stringValue || '',
      status: a.status?.stringValue,
      deletedAt: a.deletedAt?.timestampValue,
      isSample: a.isSample?.booleanValue === true,
      lastmod: a.updatedAt?.timestampValue || a.publishedAt?.timestampValue,
    })),
    categories: categories.map((c) => ({ slug: c.slug?.stringValue || '' })),
    tags: tags.map((t) => ({ slug: t.slug?.stringValue || '' })),
    socialActivities: socialActivities.map((act) => ({
      slug: act.slug?.stringValue || '',
      status: act.status?.stringValue,
      publicationConsentConfirmed: act.publicationConsentConfirmed?.booleanValue,
      deletedAt: act.deletedAt?.timestampValue,
      isSample: act.isSample?.booleanValue === true,
      lastmod: act.updatedAt?.timestampValue,
    })),
  });
}

export async function generateNewsSitemapXml(origin: string): Promise<string> {
  const articles = await fetchPublicFirestoreCollection('articles');
  return buildNewsSitemapXml(
    origin,
    articles.map((a) => ({
      slug: a.slug?.stringValue || '',
      title: a.title?.stringValue || '',
      status: a.status?.stringValue,
      deletedAt: a.deletedAt?.timestampValue,
      isSample: a.isSample?.booleanValue === true,
      publishedAt: a.publishedAt?.timestampValue,
    }))
  );
}

export async function generateRssFeedXml(origin: string): Promise<string> {
  const articles = await fetchPublicFirestoreCollection('articles');
  return buildRssFeedXml(
    origin,
    articles.map((a) => ({
      slug: a.slug?.stringValue || '',
      title: a.title?.stringValue || '',
      excerpt: a.excerpt?.stringValue || '',
      status: a.status?.stringValue,
      deletedAt: a.deletedAt?.timestampValue,
      isSample: a.isSample?.booleanValue === true,
      publishedAt: a.publishedAt?.timestampValue,
      createdAt: a.createdAt?.timestampValue,
    }))
  );
}

export async function renderSocialMetaHtml(
  origin: string,
  kind: 'article' | 'social',
  slug: string
): Promise<string> {
  const cleanOrigin = origin.replace(/\/$/, '');
  const cleanSlug = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  const fallbackTitle = 'PRABU SAKTI — Portal Berita & Aksi Sosial';
  const fallbackDesc =
    'Portal berita digital independen dan publikasi kegiatan sosial PRABU SAKTI PEDULI dengan standar redaksi terverifikasi.';
  const fallbackImg = `${cleanOrigin}/assets/prabu-logo-192.png`;
  const canonicalUrl = `${cleanOrigin}/${kind === 'social' ? 'sosial' : 'berita'}/${cleanSlug}`;

  let title = fallbackTitle;
  let description = fallbackDesc;
  let image = fallbackImg;
  const ogType = kind === 'article' ? 'article' : 'website';

  if (cleanSlug) {
    const { projectId, firestoreDatabaseId } = loadFirebaseTarget();
    const collectionId = kind === 'social' ? 'socialActivities' : 'articles';
    const filters = [
      {
        fieldFilter: {
          field: { fieldPath: 'slug' },
          op: 'EQUAL',
          value: { stringValue: cleanSlug },
        },
      },
      {
        fieldFilter: {
          field: { fieldPath: 'status' },
          op: 'EQUAL',
          value: { stringValue: 'PUBLISHED' },
        },
      },
    ];
    if (kind === 'social') {
      filters.push({
        fieldFilter: {
          field: { fieldPath: 'publicationConsentConfirmed' },
          op: 'EQUAL',
          value: { booleanValue: true } as unknown as { stringValue: string },
        },
      });
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(
        `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents:runQuery`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId }],
              where: { compositeFilter: { op: 'AND', filters } },
              limit: 1,
            },
          }),
          signal: controller.signal,
        }
      );
      clearTimeout(timer);
      if (res.ok) {
        const rows = (await res.json()) as Array<{ document?: FirestoreDocRecord }>;
        const fields = rows.find((r) => r.document?.fields)?.document?.fields;
        if (fields && !fields.deletedAt?.timestampValue) {
          const docTitle = fields.seoTitle?.stringValue || fields.title?.stringValue;
          const docDesc =
            fields.seoDescription?.stringValue ||
            fields.excerpt?.stringValue ||
            fields.reportSummary?.stringValue;
          const docImg =
            fields.ogImageUrl?.stringValue ||
            fields.featuredImageUrl?.stringValue ||
            fields.coverImageUrl?.stringValue;

          if (docTitle) title = `${docTitle} — PRABU SAKTI`;
          if (docDesc) description = docDesc.slice(0, 320);
          if (docImg && !/^data:/i.test(docImg)) {
            image = /^https?:\/\//i.test(docImg)
              ? docImg
              : `${cleanOrigin}${docImg.startsWith('/') ? docImg : `/${docImg}`}`;
          }
        }
      }
    } catch {
      // Fall back to default metadata
    }
  }

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtmlAttr(title)}</title>
    <meta name="description" content="${escapeHtmlAttr(description)}" />
    <link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:title" content="${escapeHtmlAttr(title)}" />
    <meta property="og:description" content="${escapeHtmlAttr(description)}" />
    <meta property="og:type" content="${ogType}" />
    <meta property="og:locale" content="id_ID" />
    <meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:image" content="${escapeHtmlAttr(image)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtmlAttr(title)}" />
    <meta name="twitter:description" content="${escapeHtmlAttr(description)}" />
    <meta name="twitter:image" content="${escapeHtmlAttr(image)}" />
  </head>
  <body>
    <main>
      <h1>${escapeHtmlAttr(title)}</h1>
      <p>${escapeHtmlAttr(description)}</p>
      <p><a href="${escapeHtmlAttr(canonicalUrl)}">${escapeHtmlAttr(canonicalUrl)}</a></p>
    </main>
  </body>
</html>`;
}
