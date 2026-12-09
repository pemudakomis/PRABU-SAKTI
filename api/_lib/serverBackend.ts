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

export function isTrustedOriginHost(hostHeader: string, extraAllowedHostsEnv?: string): boolean {
  const cleaned = hostHeader.split(',')[0]?.trim().toLowerCase() ?? '';
  if (!cleaned || !/^[a-z0-9.\-:[\]]{1,120}$/.test(cleaned)) return false;
  const hostNoPort = cleaned.startsWith('[')
    ? cleaned.replace(/\]:\d+$/, ']')
    : cleaned.split(':')[0] ?? '';
  if (
    hostNoPort === 'localhost' ||
    hostNoPort === '127.0.0.1' ||
    hostNoPort === '[::1]' ||
    hostNoPort.endsWith('.vercel.app') ||
    hostNoPort.endsWith('.run.app') ||
    hostNoPort === 'prabusakti.id' ||
    hostNoPort.endsWith('.prabusakti.id') ||
    hostNoPort === 'prabusakti.com' ||
    hostNoPort.endsWith('.prabusakti.com')
  ) {
    return true;
  }
  const extraRaw = extraAllowedHostsEnv ?? process.env.ALLOWED_HOSTS ?? '';
  const extras = extraRaw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return extras.includes(hostNoPort);
}

export function getRequestOrigin(req: NodeHttpRequestLike, fallbackPort = 3000): string {
  const configured = process.env.APP_URL || process.env.VITE_SITE_URL;
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/$/, '');
  }
  const protoHeader = getHeaderValue(req.headers, 'x-forwarded-proto');
  const protoRaw = protoHeader.split(',')[0]?.trim().toLowerCase() || req.protocol || 'http';
  const proto = protoRaw === 'https' ? 'https' : 'http';
  const rawHost =
    getHeaderValue(req.headers, 'x-forwarded-host') ||
    getHeaderValue(req.headers, 'host') ||
    '';
  const candidateHost = rawHost.split(',')[0]?.trim() || '';
  if (isTrustedOriginHost(candidateHost)) {
    return `${proto}://${candidateHost}`;
  }
  if (process.env.VERCEL === '1' || process.env.VERCEL_ENV === 'production') {
    return 'https://prabusakti.vercel.app';
  }
  return `http://localhost:${fallbackPort}`;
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

function isSetupCodeRequiredInEnv(enforceInProd?: boolean): boolean {
  const inProd = enforceInProd ?? (process.env.VERCEL === '1' || process.env.VERCEL_ENV === 'production');
  const setupCode = process.env.ADMIN_SETUP_CODE?.trim() ?? '';
  return setupCode.length > 0 || inProd;
}

export function getAuthSetupStatus(): {
  ok: true;
  setupCodeRequired: boolean;
  setupCodeMissingInProd?: boolean;
} {
  const setupCode = process.env.ADMIN_SETUP_CODE?.trim() ?? '';
  const inProd = process.env.VERCEL === '1' || process.env.VERCEL_ENV === 'production';
  return {
    ok: true,
    setupCodeRequired: isSetupCodeRequiredInEnv(inProd),
    ...(inProd && !setupCode ? { setupCodeMissingInProd: true } : {}),
  };
}

export async function getAuthSetupStatusServer(): Promise<{
  ok: true;
  setupCodeRequired: boolean;
  setupCodeMissingInProd?: boolean;
  bootstrapClaimed: boolean;
  cloudinarySigned: boolean;
}> {
  const base = getAuthSetupStatus();
  const cloudinarySigned = Boolean(getCloudinaryServerConfig());
  const { projectId, firestoreDatabaseId } = loadFirebaseTarget();
  const baseDocsUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents`;

  let bootstrapClaimed = false;
  try {
    const saToken = await getOptionalServiceAccountAccessToken();
    if (saToken) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(`${baseDocsUrl}/system/bootstrap`, {
        headers: { Authorization: `Bearer ${saToken}` },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const doc = (await res.json()) as FirestoreDocRecord;
        bootstrapClaimed = doc.fields?.claimed?.booleanValue === true;
        return { ...base, bootstrapClaimed, cloudinarySigned };
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const pubRes = await fetch(`${baseDocsUrl}/system/bootstrapPublic`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (pubRes.ok) {
      const pubDoc = (await pubRes.json()) as FirestoreDocRecord;
      bootstrapClaimed = pubDoc.fields?.claimed?.booleanValue === true;
    }
  } catch {
    bootstrapClaimed = false;
  }

  return { ...base, bootstrapClaimed, cloudinarySigned };
}

export function verifyAdminSetupCode(
  body: Record<string, unknown>,
  clientIp: string,
  options?: { enforceSetupCodeInProd?: boolean }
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
  const enforce =
    options?.enforceSetupCodeInProd ??
    (process.env.VERCEL === '1' || process.env.VERCEL_ENV === 'production');

  if (!configuredCode) {
    if (enforce) {
      return {
        status: 503,
        body: {
          ok: false,
          error:
            'ADMIN_SETUP_CODE wajib dikonfigurasi di environment produksi sebelum aktivasi Super Admin pertama.',
        },
      };
    }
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

    // Verify staff role using the caller's own verified ID token (allowed by isOwner(uid) and isSignedIn() rules)
    const [roleRes, bootstrapRes] = await Promise.all([
      fetch(`${baseDocsUrl}/roles/${encodeURIComponent(uid)}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      }).catch(() => null),
      fetch(`${baseDocsUrl}/system/bootstrap`, {
        headers: { Authorization: `Bearer ${idToken}` },
      }).catch(() => null),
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

export function getCloudinaryServerConfig(): {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
} | null {
  const cloudName =
    process.env.CLOUDINARY_CLOUD_NAME?.trim() ||
    process.env.VITE_CLOUDINARY_CLOUD_NAME?.trim() ||
    '';
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim() ?? '';
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() ?? '';
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

export function signCloudinaryParams(
  params: Record<string, string | number>,
  apiSecret: string
): string {
  const serialized = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${serialized}${apiSecret}`).digest('hex');
}

export function extractCloudinaryAssetInfo(
  url: string,
  expectedCloudName?: string
): { cloudName: string; resourceType: 'image' | 'raw'; publicId: string } | null {
  const trimmed = url.trim();
  const match =
    /^https:\/\/res\.cloudinary\.com\/([a-z0-9_-]+)\/(image|raw)\/upload\/(.+)$/i.exec(trimmed);
  if (!match) return null;
  const [, cloudName, rawType, restPath] = match;
  if (expectedCloudName && cloudName.toLowerCase() !== expectedCloudName.toLowerCase()) {
    return null;
  }
  const resourceType = rawType.toLowerCase() === 'raw' ? 'raw' : 'image';
  const cleanRest = restPath.split('?')[0].split('#')[0];
  const segments = cleanRest.split('/').filter(Boolean);
  while (
    segments.length > 1 &&
    (/^(?:v\d+)$/i.test(segments[0]) ||
      /^(?:[a-z]{1,4}_[^/]+)(?:,[a-z]{1,4}_[^/]+)*$/i.test(segments[0]))
  ) {
    segments.shift();
  }
  const joined = segments.join('/');
  if (!joined) return null;
  const publicId =
    resourceType === 'image' ? joined.replace(/\.[a-z0-9]{2,5}$/i, '') : joined;
  if (!publicId || publicId.includes('..')) return null;
  return { cloudName, resourceType, publicId };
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

    const cloudCfg = getCloudinaryServerConfig();
    if (cloudCfg) {
      const timestamp = Math.floor(Date.now() / 1000);
      const folder = 'prabusakti-media';
      const signature = signCloudinaryParams({ folder, timestamp }, cloudCfg.apiSecret);
      return {
        status: 200,
        body: {
          valid: true,
          uid: authCheck.uid,
          signedUpload: {
            cloudName: cloudCfg.cloudName,
            apiKey: cloudCfg.apiKey,
            timestamp,
            folder,
            signature,
          },
        },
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

const ALLOWED_DESTROY_ROLES = new Set([
  'SUPER_ADMIN',
  'ADMINISTRATOR',
  'PEMIMPIN_REDAKSI',
  'EDITOR',
]);

export async function destroyMediaAssetServer(
  body: Record<string, unknown>,
  clientIp: string,
  authHeader?: string,
  options?: {
    tokenVerifier?: (header: string | undefined) => Promise<StaffVerificationResult>;
  }
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!checkRateLimit(`media-destroy:${clientIp || 'unknown'}`, 30, 15 * 60 * 1000)) {
    return { status: 429, body: { ok: false, error: 'Terlalu banyak permintaan penghapusan.' } };
  }

  const verifyFn = options?.tokenVerifier ?? verifyFirebaseStaffToken;
  const authCheck = await verifyFn(authHeader);
  if (!authCheck.ok) {
    return { status: authCheck.status, body: { ok: false, error: authCheck.error } };
  }
  if (!ALLOWED_DESTROY_ROLES.has(authCheck.role)) {
    return {
      status: 403,
      body: { ok: false, error: 'Hanya Editor atau Admin yang dapat menghapus media.' },
    };
  }

  const url = typeof body?.url === 'string' ? body.url.trim() : '';
  const cloudCfg = getCloudinaryServerConfig();
  if (!cloudCfg || !url) {
    return { status: 200, body: { ok: true, destroyed: false } };
  }

  const asset = extractCloudinaryAssetInfo(url, cloudCfg.cloudName);
  if (!asset) {
    return { status: 200, body: { ok: true, destroyed: false } };
  }

  try {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signCloudinaryParams(
      { invalidate: 'true', public_id: asset.publicId, timestamp },
      cloudCfg.apiSecret
    );
    const form = new URLSearchParams({
      public_id: asset.publicId,
      api_key: cloudCfg.apiKey,
      timestamp: String(timestamp),
      invalidate: 'true',
      signature,
    });
    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudCfg.cloudName)}/${asset.resourceType}/destroy`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      }
    );
    const json = (await res.json().catch(() => ({}))) as { result?: string };
    return {
      status: 200,
      body: { ok: true, destroyed: res.ok && (json.result === 'ok' || json.result === 'not found') },
    };
  } catch {
    return { status: 200, body: { ok: true, destroyed: false } };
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
      const rawFrom = process.env.CONTACT_EMAIL_FROM?.trim();
      const fromAddress = rawFrom
        ? rawFrom.replace(/[\r\n]+/g, ' ').slice(0, 160)
        : 'PRABU SAKTI <onboarding@resend.dev>';
      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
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

let cachedSaToken: { token: string; expiresAt: number } | null = null;

export async function getOptionalServiceAccountAccessToken(): Promise<string | null> {
  const now = Date.now();
  if (cachedSaToken && cachedSaToken.expiresAt > now + 60_000) {
    return cachedSaToken.token;
  }
  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!rawSa || !rawSa.startsWith('{')) return null;
  try {
    const sa = JSON.parse(rawSa) as ServiceAccountJson;
    if (!sa.client_email || !sa.private_key) return null;
    const token = await getGoogleAccessToken(sa);
    cachedSaToken = { token, expiresAt: now + 50 * 60 * 1000 };
    return token;
  } catch {
    return null;
  }
}

interface FirestoreFieldVal {
  nullValue?: null;
  stringValue?: string;
  booleanValue?: boolean;
  integerValue?: string | number;
  doubleValue?: number;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreFieldVal[] };
  mapValue?: { fields?: Record<string, FirestoreFieldVal> };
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

export const SERVER_OFFICIAL_LOGO_PATH = '/assets/prabu-logo-192.png';
export const SERVER_DEFAULT_OG_IMAGE_PATH = '/assets/prabu-og-default.jpg';

async function findActiveRedirectTargetServer(
  fromSlug: string,
  saToken?: string | null
): Promise<string | null> {
  if (!fromSlug) return null;
  const { projectId, firestoreDatabaseId } = loadFirebaseTarget();
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents:runQuery`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (saToken) headers.Authorization = `Bearer ${saToken}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'redirects' }],
          where: {
            compositeFilter: {
              op: 'AND',
              filters: [
                {
                  fieldFilter: {
                    field: { fieldPath: 'fromSlug' },
                    op: 'EQUAL',
                    value: { stringValue: fromSlug },
                  },
                },
                {
                  fieldFilter: {
                    field: { fieldPath: 'active' },
                    op: 'EQUAL',
                    value: { booleanValue: true },
                  },
                },
              ],
            },
          },
          limit: 5,
        },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ document?: FirestoreDocRecord }>;
    for (const r of rows) {
      const toSlug = r.document?.fields?.toSlug?.stringValue?.trim().toLowerCase() ?? '';
      if (toSlug && /^[a-z0-9-]+$/.test(toSlug) && toSlug !== fromSlug) {
        return toSlug;
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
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
  const fallbackImg = `${cleanOrigin}${SERVER_DEFAULT_OG_IMAGE_PATH}`;
  let canonicalUrl = `${cleanOrigin}/${kind === 'social' ? 'sosial' : 'berita'}/${cleanSlug}`;

  let title = fallbackTitle;
  let description = fallbackDesc;
  let image = fallbackImg;
  const ogType = kind === 'article' ? 'article' : 'website';

  if (cleanSlug) {
    const { projectId, firestoreDatabaseId } = loadFirebaseTarget();
    const collectionId = kind === 'social' ? 'socialActivities' : 'articles';
    const querySingleDoc = async (targetSlug: string) => {
      const filters = [
        {
          fieldFilter: {
            field: { fieldPath: 'slug' },
            op: 'EQUAL',
            value: { stringValue: targetSlug },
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
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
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
        if (!res.ok) return null;
        const rows = (await res.json()) as Array<{ document?: FirestoreDocRecord }>;
        return rows.find((r) => r.document?.fields)?.document?.fields ?? null;
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      let fields = await querySingleDoc(cleanSlug);
      if ((!fields || fields.deletedAt?.timestampValue) && kind === 'article') {
        const redirectTarget = await findActiveRedirectTargetServer(cleanSlug);
        if (redirectTarget) {
          const redirectedFields = await querySingleDoc(redirectTarget);
          if (redirectedFields && !redirectedFields.deletedAt?.timestampValue) {
            fields = redirectedFields;
            canonicalUrl = `${cleanOrigin}/berita/${redirectTarget}`;
          }
        }
      }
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
    <meta property="og:site_name" content="PRABU SAKTI" />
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

function decodeServerFirestoreVal(val: FirestoreFieldVal | undefined): unknown {
  if (!val || 'nullValue' in val) return null;
  if (typeof val.stringValue === 'string') return val.stringValue;
  if (typeof val.booleanValue === 'boolean') return val.booleanValue;
  if (val.integerValue !== undefined) return Number(val.integerValue);
  if (typeof val.doubleValue === 'number') return val.doubleValue;
  if (typeof val.timestampValue === 'string') return val.timestampValue;
  if (val.arrayValue) {
    return (val.arrayValue.values ?? []).map((item) => decodeServerFirestoreVal(item));
  }
  if (val.mapValue) {
    return decodeServerFirestoreFields(val.mapValue.fields);
  }
  return null;
}

function decodeServerFirestoreFields(
  fields: Record<string, FirestoreFieldVal> | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeServerFirestoreVal(v);
  }
  return out;
}

const BOOTSTRAP_ARTICLE_FIELDS = [
  'title',
  'slug',
  'subtitle',
  'excerpt',
  'categoryId',
  'categorySlug',
  'categoryName',
  'tagSlugs',
  'tagNames',
  'authorId',
  'authorUid',
  'authorName',
  'authorSlug',
  'featuredImageUrl',
  'featuredImageAlt',
  'featuredImageCaption',
  'contentOrigin',
  'status',
  'isBreaking',
  'breakingUntil',
  'isFeatured',
  'isHeadline',
  'isSample',
  'readingTimeMinutes',
  'publishedAt',
  'scheduledAt',
  'deletedAt',
  'createdAt',
  'updatedAt',
].map((fieldPath) => ({ fieldPath }));

const BOOTSTRAP_SOCIAL_FIELDS = [
  'programId',
  'programTitle',
  'title',
  'slug',
  'assistanceType',
  'activityDate',
  'region',
  'reportSummary',
  'reportPdfUrl',
  'beneficiaryCount',
  'beneficiaryVerified',
  'publicationConsentConfirmed',
  'coverImageUrl',
  'coverImageAlt',
  'status',
  'isSample',
  'deletedAt',
  'createdAt',
  'updatedAt',
].map((fieldPath) => ({ fieldPath }));

const BOOTSTRAP_DEFAULT_SITE_SETTING = {
  id: 'global',
  siteName: 'PRABU SAKTI',
  tagline: 'Portal Berita Independen & Aksi Sosial Berkelanjutan',
  description:
    'Media berita digital dengan standar jurnalistik Dewan Pers serta publikasi terverifikasi kegiatan sosial PRABU SAKTI PEDULI.',
  organizationName: '[ISI OLEH PENGELOLA: Nama Badan Hukum / Organisasi]',
  contactAddress: '[ISI OLEH PENGELOLA: Alamat Redaksi Lengkap]',
  contactPhone: '[ISI OLEH PENGELOLA: Nomor Telepon / Kontak Resmi]',
  copyrightText: '© 2026 PRABU SAKTI. Seluruh hak cipta dilindungi.',
  breakingBannerEnabled: true,
  updatedAt: '2026-12-05T02:00:00.000Z',
};

const BOOTSTRAP_DEFAULT_CATEGORIES = [
  { id: 'cat-nasional', name: 'Nasional', slug: 'nasional', menuOrder: 1, inMoreMenu: false },
  { id: 'cat-daerah', name: 'Daerah', slug: 'daerah', menuOrder: 2, inMoreMenu: false },
  { id: 'cat-politik', name: 'Politik', slug: 'politik', menuOrder: 3, inMoreMenu: false },
  { id: 'cat-hukum', name: 'Hukum', slug: 'hukum', menuOrder: 4, inMoreMenu: false },
  { id: 'cat-ekonomi', name: 'Ekonomi', slug: 'ekonomi', menuOrder: 5, inMoreMenu: false },
  { id: 'cat-pendidikan', name: 'Pendidikan', slug: 'pendidikan', menuOrder: 6, inMoreMenu: false },
  { id: 'cat-sosial', name: 'Sosial', slug: 'sosial', menuOrder: 7, inMoreMenu: false },
  { id: 'cat-lingkungan', name: 'Lingkungan', slug: 'lingkungan', menuOrder: 8, inMoreMenu: false },
  { id: 'cat-kesehatan', name: 'Kesehatan', slug: 'kesehatan', menuOrder: 9, inMoreMenu: true },
  { id: 'cat-teknologi', name: 'Teknologi', slug: 'teknologi', menuOrder: 10, inMoreMenu: true },
].map((c) => ({
  ...c,
  createdAt: '2026-12-05T02:00:00.000Z',
  updatedAt: '2026-12-05T02:00:00.000Z',
}));

let cachedBootstrap: { expiresAt: number; payload: Record<string, unknown> } | null = null;

async function runServerPublicQuery(
  structuredQuery: Record<string, unknown>,
  timeoutMs = 5000,
  saToken?: string | null
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const { projectId, firestoreDatabaseId } = loadFirebaseTarget();
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents:runQuery`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (saToken) {
    headers.Authorization = `Bearer ${saToken}`;
  }
  try {
    const res = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ structuredQuery }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Firestore runQuery failed (${res.status})`);
    }
    const rows = (await res.json()) as Array<{ document?: FirestoreDocRecord }>;
    const out: Array<{ id: string; data: Record<string, unknown> }> = [];
    for (const row of rows) {
      if (!row.document?.fields) continue;
      const fullName = row.document.name ?? '';
      const id = fullName.split('/').pop() ?? '';
      out.push({ id, data: decodeServerFirestoreFields(row.document.fields) });
    }
    return out;
  } finally {
    clearTimeout(timer);
  }
}

export async function generatePublicBootstrapData(options?: {
  forceRefresh?: boolean;
}): Promise<Record<string, unknown>> {
  const now = Date.now();
  if (!options?.forceRefresh && cachedBootstrap && cachedBootstrap.expiresAt > now) {
    return cachedBootstrap.payload;
  }

  const isoNow = new Date().toISOString();
  const toIsoStr = (v: unknown) => (typeof v === 'string' && v.trim() ? v : isoNow);
  const toNullableIsoStr = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const saToken = await getOptionalServiceAccountAccessToken();

  const [settingsDocs, catDocs, articleDocs, socialDocs, viewDocs] = await Promise.all([
    runServerPublicQuery({ from: [{ collectionId: 'siteSettings' }], limit: 5 }, 5000, saToken).catch(() => []),
    runServerPublicQuery(
      {
        from: [{ collectionId: 'categories' }],
        orderBy: [{ field: { fieldPath: 'menuOrder' }, direction: 'ASCENDING' }],
        limit: 100,
      },
      5000,
      saToken
    ).catch(() => []),
    runServerPublicQuery(
      {
        from: [{ collectionId: 'articles' }],
        select: { fields: BOOTSTRAP_ARTICLE_FIELDS },
        where: {
          fieldFilter: {
            field: { fieldPath: 'status' },
            op: 'EQUAL',
            value: { stringValue: 'PUBLISHED' },
          },
        },
        orderBy: [{ field: { fieldPath: 'publishedAt' }, direction: 'DESCENDING' }],
        limit: 200,
      },
      5000,
      saToken
    ).catch(() =>
      runServerPublicQuery(
        {
          from: [{ collectionId: 'articles' }],
          select: { fields: BOOTSTRAP_ARTICLE_FIELDS },
          where: {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'PUBLISHED' },
            },
          },
          limit: 200,
        },
        5000,
        saToken
      ).catch(() => [])
    ),
    runServerPublicQuery(
      {
        from: [{ collectionId: 'socialActivities' }],
        select: { fields: BOOTSTRAP_SOCIAL_FIELDS },
        where: {
          compositeFilter: {
            op: 'AND',
            filters: [
              { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'PUBLISHED' } } },
              {
                fieldFilter: {
                  field: { fieldPath: 'publicationConsentConfirmed' },
                  op: 'EQUAL',
                  value: { booleanValue: true },
                },
              },
            ],
          },
        },
        limit: 100,
      },
      5000,
      saToken
    ).catch(() => []),
    runServerPublicQuery(
      {
        from: [{ collectionId: 'articleViewDaily' }],
        select: { fields: [{ fieldPath: 'articleId' }, { fieldPath: 'count' }] },
        orderBy: [{ field: { fieldPath: 'updatedAt' }, direction: 'DESCENDING' }],
        limit: 500,
      },
      5000,
      saToken
    ).catch(() =>
      runServerPublicQuery(
        {
          from: [{ collectionId: 'articleViewDaily' }],
          select: { fields: [{ fieldPath: 'articleId' }, { fieldPath: 'count' }] },
          limit: 500,
        },
        5000,
        saToken
      ).catch(() => [])
    ),
  ]);

  const settingMatch = settingsDocs.find((d) => d.id === 'global') ?? settingsDocs[0];
  const sData = settingMatch?.data;
  const siteSettings = sData
    ? {
        id: settingMatch.id,
        siteName: String(sData.siteName ?? BOOTSTRAP_DEFAULT_SITE_SETTING.siteName),
        tagline: String(sData.tagline ?? BOOTSTRAP_DEFAULT_SITE_SETTING.tagline),
        description: String(sData.description ?? BOOTSTRAP_DEFAULT_SITE_SETTING.description),
        organizationName: sData.organizationName ? String(sData.organizationName) : undefined,
        contactAddress: sData.contactAddress ? String(sData.contactAddress) : undefined,
        contactPhone: sData.contactPhone ? String(sData.contactPhone) : undefined,
        copyrightText: String(sData.copyrightText ?? BOOTSTRAP_DEFAULT_SITE_SETTING.copyrightText),
        breakingBannerEnabled: Boolean(sData.breakingBannerEnabled),
        updatedAt: toIsoStr(sData.updatedAt),
      }
    : BOOTSTRAP_DEFAULT_SITE_SETTING;

  const categories =
    catDocs.length > 0
      ? catDocs.map(({ id, data }) => ({
          id,
          name: String(data.name ?? ''),
          slug: String(data.slug ?? ''),
          description: data.description ? String(data.description) : undefined,
          parentId: data.parentId ? String(data.parentId) : undefined,
          menuOrder: Number(data.menuOrder ?? 0),
          inMoreMenu: Boolean(data.inMoreMenu),
          createdAt: toIsoStr(data.createdAt),
          updatedAt: toIsoStr(data.updatedAt),
        }))
      : BOOTSTRAP_DEFAULT_CATEGORIES;

  const articles = articleDocs
    .map(({ id, data }) => ({
      id,
      title: String(data.title ?? ''),
      slug: String(data.slug ?? ''),
      subtitle: data.subtitle ? String(data.subtitle) : '',
      excerpt: String(data.excerpt ?? ''),
      contentHtml: '',
      categoryId: String(data.categoryId ?? ''),
      categorySlug: String(data.categorySlug ?? ''),
      categoryName: String(data.categoryName ?? ''),
      tagSlugs: Array.isArray(data.tagSlugs) ? data.tagSlugs.map(String) : [],
      tagNames: Array.isArray(data.tagNames) ? data.tagNames.map(String) : [],
      authorId: String(data.authorId ?? ''),
      authorUid: String(data.authorUid ?? ''),
      authorName: String(data.authorName ?? ''),
      authorSlug: String(data.authorSlug ?? ''),
      featuredImageUrl: data.featuredImageUrl ? String(data.featuredImageUrl) : undefined,
      featuredImageAlt: data.featuredImageAlt ? String(data.featuredImageAlt) : undefined,
      featuredImageCaption: data.featuredImageCaption
        ? String(data.featuredImageCaption)
        : undefined,
      contentOrigin: (data.contentOrigin as string) ?? 'NEWSROOM',
      status: (data.status as string) ?? 'PUBLISHED',
      isBreaking: Boolean(data.isBreaking),
      breakingUntil: toNullableIsoStr(data.breakingUntil),
      isFeatured: Boolean(data.isFeatured),
      isHeadline: Boolean(data.isHeadline),
      isSample: Boolean(data.isSample),
      readingTimeMinutes: Number(data.readingTimeMinutes ?? 1),
      publishedAt: toNullableIsoStr(data.publishedAt),
      scheduledAt: toNullableIsoStr(data.scheduledAt),
      deletedAt: toNullableIsoStr(data.deletedAt),
      createdAt: toIsoStr(data.createdAt),
      updatedAt: toIsoStr(data.updatedAt),
    }))
    .filter((a) => !a.deletedAt)
    .sort(
      (a, b) =>
        new Date(b.publishedAt ?? b.createdAt).getTime() -
        new Date(a.publishedAt ?? a.createdAt).getTime()
    );

  const socialActivities = socialDocs
    .map(({ id, data }) => ({
      id,
      programId: String(data.programId ?? ''),
      programTitle: String(data.programTitle ?? ''),
      title: String(data.title ?? ''),
      slug: String(data.slug ?? ''),
      assistanceType: String(data.assistanceType ?? ''),
      activityDate: String(data.activityDate ?? ''),
      region: String(data.region ?? ''),
      descriptionHtml: '',
      reportSummary: data.reportSummary ? String(data.reportSummary) : undefined,
      reportPdfUrl: data.reportPdfUrl ? String(data.reportPdfUrl) : undefined,
      beneficiaryCount: typeof data.beneficiaryCount === 'number' ? data.beneficiaryCount : null,
      beneficiaryVerified: Boolean(data.beneficiaryVerified),
      publicationConsentConfirmed: Boolean(data.publicationConsentConfirmed),
      coverImageUrl: data.coverImageUrl ? String(data.coverImageUrl) : undefined,
      coverImageAlt: data.coverImageAlt ? String(data.coverImageAlt) : undefined,
      status: (data.status as string) ?? 'PUBLISHED',
      isSample: Boolean(data.isSample),
      deletedAt: toNullableIsoStr(data.deletedAt),
      createdAt: toIsoStr(data.createdAt),
      updatedAt: toIsoStr(data.updatedAt),
    }))
    .filter((a) => !a.deletedAt)
    .sort((a, b) => b.activityDate.localeCompare(a.activityDate));

  const viewTotals: Record<string, number> = {};
  for (const { data } of viewDocs) {
    const articleId = String(data.articleId ?? '');
    const count = Number(data.count ?? 0);
    if (articleId && Number.isFinite(count) && count > 0) {
      viewTotals[articleId] = (viewTotals[articleId] ?? 0) + count;
    }
  }

  const payload = {
    ok: true,
    siteSettings,
    categories,
    articles,
    socialActivities,
    viewTotals,
    isSampleData: articles.some((a) => Boolean(a.isSample)),
  };

  cachedBootstrap = { expiresAt: now + 15_000, payload };
  return payload;
}

export function getWibDateKeyServer(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export async function recordArticleViewServer(
  body: Record<string, unknown>,
  clientIp: string,
  userAgent?: string
): Promise<{ status: number; body: Record<string, unknown> }> {
  const articleId = typeof body?.articleId === 'string' ? body.articleId.trim() : '';
  if (!articleId || articleId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(articleId)) {
    return { status: 400, body: { ok: false, error: 'ID artikel tidak valid.' } };
  }
  if (articleId.startsWith('art-contoh-') || (userAgent && /bot|crawl|spider|slurp/i.test(userAgent))) {
    return { status: 200, body: { ok: true, recorded: false } };
  }
  if (!checkRateLimit(`view:${clientIp || 'unknown'}`, 60, 15 * 60 * 1000)) {
    return { status: 200, body: { ok: true, recorded: false } };
  }

  const dateKey = getWibDateKeyServer();
  const docId = `${articleId}__${dateKey}`;
  const { projectId, firestoreDatabaseId } = loadFirebaseTarget();
  const baseDocsPath = `projects/${projectId}/databases/${firestoreDatabaseId}/documents`;
  const docName = `${baseDocsPath}/articleViewDaily/${docId}`;
  const docUrl = `https://firestore.googleapis.com/v1/${docName}`;
  const commitUrl = `https://firestore.googleapis.com/v1/${baseDocsPath}:commit`;

  try {
    const saToken = await getOptionalServiceAccountAccessToken();
    const authHeaders: Record<string, string> = saToken
      ? { Authorization: `Bearer ${saToken}` }
      : {};

    if (saToken) {
      const artController = new AbortController();
      const artTimer = setTimeout(() => artController.abort(), 3500);
      const artRes = await fetch(
        `https://firestore.googleapis.com/v1/${baseDocsPath}/articles/${encodeURIComponent(articleId)}`,
        { headers: authHeaders, signal: artController.signal }
      );
      clearTimeout(artTimer);
      if (artRes.status === 404) {
        return { status: 200, body: { ok: true, recorded: false } };
      }
      if (artRes.ok) {
        const artDoc = (await artRes.json()) as FirestoreDocRecord;
        const isPublished = artDoc.fields?.status?.stringValue === 'PUBLISHED';
        const isDeleted = Boolean(artDoc.fields?.deletedAt?.timestampValue);
        if (!isPublished || isDeleted) {
          return { status: 200, body: { ok: true, recorded: false } };
        }
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const getRes = await fetch(docUrl, { headers: authHeaders, signal: controller.signal });
    clearTimeout(timer);

    if (getRes.status === 404) {
      const commitRes = await fetch(commitUrl, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          writes: [
            {
              currentDocument: { exists: false },
              update: {
                name: docName,
                fields: {
                  articleId: { stringValue: articleId },
                  dateKey: { stringValue: dateKey },
                  count: { integerValue: '1' },
                },
              },
              updateTransforms: [
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ],
        }),
      });
      if (commitRes.ok) cachedBootstrap = null;
      return { status: 200, body: { ok: true, recorded: commitRes.ok } };
    }

    if (getRes.ok) {
      const existingDoc = (await getRes.json()) as FirestoreDocRecord & { updateTime?: string };
      const currentCount = Number(existingDoc.fields?.count?.integerValue ?? 0);
      const nextCount = Number.isFinite(currentCount) ? currentCount + 1 : 1;
      const commitRes = await fetch(commitUrl, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          writes: [
            {
              ...(existingDoc.updateTime
                ? { currentDocument: { updateTime: existingDoc.updateTime } }
                : { currentDocument: { exists: true } }),
              update: {
                name: docName,
                fields: {
                  articleId: { stringValue: articleId },
                  dateKey: { stringValue: dateKey },
                  count: { integerValue: String(nextCount) },
                },
              },
              updateTransforms: [
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ],
        }),
      });
      if (commitRes.ok) cachedBootstrap = null;
      return { status: 200, body: { ok: true, recorded: commitRes.ok } };
    }
  } catch {
    // Non-blocking telemetry
  }
  return { status: 200, body: { ok: true, recorded: false } };
}

export interface SeoPageMetadata {
  title: string;
  description: string;
  canonicalUrl: string;
  ogType: 'website' | 'article';
  ogImage: string;
  ogImageWidth?: number;
  ogImageHeight?: number;
  noindex: boolean;
  jsonLd: Array<Record<string, unknown>>;
}

export type SeoPageResolution =
  | { kind: 'redirect'; status: 301; location: string }
  | { kind: 'html'; status: 200 | 404; cacheControl: string; meta: SeoPageMetadata };

const STATIC_PAGE_DEFAULTS: Record<string, { title: string; description: string }> = {
  'tentang-kami': {
    title: 'Tentang Kami',
    description:
      'Profil PRABU SAKTI sebagai portal berita independen serta ruang publikasi terpisah program sosial PRABU SAKTI PEDULI.',
  },
  redaksi: {
    title: 'Susunan Redaksi',
    description:
      'Susunan penanggung jawab, pemimpin redaksi, editor, dan tim jurnalis PRABU SAKTI.',
  },
  'pedoman-pemberitaan': {
    title: 'Pedoman Pemberitaan & Kode Etik',
    description:
      'Standar verifikasi, prinsip independensi ruang redaksi, serta pemisahan konten berita dan kegiatan organisasi.',
  },
  'kebijakan-koreksi': {
    title: 'Kebijakan Koreksi & Hak Jawab',
    description:
      'Mekanisme ralat berita, permohonan klarifikasi, dan pemenuhan hak jawab pembaca sesuai Kode Etik Jurnalistik.',
  },
  'kebijakan-privasi': {
    title: 'Kebijakan Privasi',
    description:
      'Kebijakan perlindungan data pembaca, pengiriman formulir kontak, serta privasi penerima manfaat kegiatan sosial.',
  },
  disclaimer: {
    title: 'Disclaimer & Sanggahan',
    description:
      'Ketentuan tanggung jawab redaksional, akurasi tautan eksternal, dan batasan informasi publik pada portal PRABU SAKTI.',
  },
};

function resolveAbsoluteServerImageUrl(
  rawUrl: unknown,
  origin: string
): { url: string; isDefault: boolean } {
  const cleanOrigin = origin.replace(/\/$/, '');
  const str = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!str || /^data:/i.test(str)) {
    return { url: `${cleanOrigin}${SERVER_DEFAULT_OG_IMAGE_PATH}`, isDefault: true };
  }
  if (/^https?:\/\//i.test(str)) {
    return { url: str, isDefault: false };
  }
  return {
    url: `${cleanOrigin}${str.startsWith('/') ? str : `/${str}`}`,
    isDefault: str === SERVER_DEFAULT_OG_IMAGE_PATH,
  };
}

function sanitizeJsonLdScriptContent(obj: Record<string, unknown>): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export function injectSeoIntoHtml(
  htmlTemplate: string,
  meta: SeoPageMetadata,
  envOverrides?: { gscToken?: string; gaId?: string }
): string {
  let nextHtml = htmlTemplate
    .replace(/<title>[\s\S]*?<\/title>\s*/gi, '')
    .replace(/<meta\b[^>]*\bname=["'](?:description|robots)["'][^>]*\/?>\s*/gi, '')
    .replace(/<link\b[^>]*\brel=["']canonical["'][^>]*\/?>\s*/gi, '')
    .replace(/<meta\b[^>]*\bproperty=["']og:[^"']+["'][^>]*\/?>\s*/gi, '')
    .replace(/<meta\b[^>]*\bname=["']twitter:[^"']+["'][^>]*\/?>\s*/gi, '')
    .replace(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');

  const rawGsc = (
    envOverrides?.gscToken ??
    process.env.VITE_GOOGLE_SITE_VERIFICATION ??
    process.env.GOOGLE_SITE_VERIFICATION ??
    ''
  ).trim();
  const validGsc = /^[a-zA-Z0-9_-]{10,120}$/.test(rawGsc) ? rawGsc : '';

  const rawGa = (
    envOverrides?.gaId ??
    process.env.VITE_GA_ID ??
    process.env.GA_ID ??
    ''
  ).trim();
  const validGa = /^(G|GT|AW|DC)-[A-Z0-9_-]{4,24}$/i.test(rawGa) ? rawGa : '';

  if (validGsc) {
    nextHtml = nextHtml.replace(
      /<meta\b[^>]*\bname=["']google-site-verification["'][^>]*\/?>\s*/gi,
      ''
    );
  }

  const headLines: string[] = [
    `    <title>${escapeHtmlAttr(meta.title)}</title>`,
    `    <meta name="description" content="${escapeHtmlAttr(meta.description)}" />`,
    `    <meta name="robots" content="${meta.noindex ? 'noindex, nofollow' : 'index, follow'}" />`,
    `    <link rel="canonical" href="${escapeHtmlAttr(meta.canonicalUrl)}" />`,
    `    <meta property="og:title" content="${escapeHtmlAttr(meta.title)}" />`,
    `    <meta property="og:description" content="${escapeHtmlAttr(meta.description)}" />`,
    `    <meta property="og:type" content="${meta.ogType}" />`,
    `    <meta property="og:locale" content="id_ID" />`,
    `    <meta property="og:site_name" content="PRABU SAKTI" />`,
    `    <meta property="og:url" content="${escapeHtmlAttr(meta.canonicalUrl)}" />`,
    `    <meta property="og:image" content="${escapeHtmlAttr(meta.ogImage)}" />`,
  ];

  if (meta.ogImageWidth && meta.ogImageHeight) {
    headLines.push(
      `    <meta property="og:image:width" content="${meta.ogImageWidth}" />`,
      `    <meta property="og:image:height" content="${meta.ogImageHeight}" />`
    );
  }

  headLines.push(
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:title" content="${escapeHtmlAttr(meta.title)}" />`,
    `    <meta name="twitter:description" content="${escapeHtmlAttr(meta.description)}" />`,
    `    <meta name="twitter:image" content="${escapeHtmlAttr(meta.ogImage)}" />`
  );

  if (validGsc) {
    headLines.push(
      `    <meta name="google-site-verification" content="${escapeHtmlAttr(validGsc)}" />`
    );
  }

  if (validGa && !nextHtml.includes('https://www.googletagmanager.com/gtag/js')) {
    headLines.push(
      `    <script async src="https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(validGa)}"></script>`
    );
  }

  if (!meta.noindex && meta.jsonLd.length > 0) {
    for (const item of meta.jsonLd) {
      headLines.push(
        `    <script type="application/ld+json" data-prabu-jsonld="true">${sanitizeJsonLdScriptContent(item)}</script>`
      );
    }
  }

  const headBlock = `${headLines.join('\n')}\n  </head>`;
  if (/<\/head>/i.test(nextHtml)) {
    return nextHtml.replace(/<\/head>/i, () => headBlock);
  }
  return `${headLines.join('\n')}\n${nextHtml}`;
}

async function queryFirestorePublicStrict(
  structuredQuery: Record<string, unknown>,
  timeoutMs = 3500,
  saToken?: string | null
): Promise<
  | { ok: true; docs: Array<{ id: string; data: Record<string, unknown> }> }
  | { ok: false }
> {
  const { projectId, firestoreDatabaseId } = loadFirebaseTarget();
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents:runQuery`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (saToken) headers.Authorization = `Bearer ${saToken}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ structuredQuery }),
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false };
    const rows = (await res.json()) as Array<{ document?: FirestoreDocRecord }>;
    const docs: Array<{ id: string; data: Record<string, unknown> }> = [];
    for (const row of rows) {
      if (!row.document?.fields) continue;
      const fullName = row.document.name ?? '';
      const id = fullName.split('/').pop() ?? '';
      docs.push({ id, data: decodeServerFirestoreFields(row.document.fields) });
    }
    return { ok: true, docs };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

let cachedSiteMetaSummary: {
  expiresAt: number;
  siteName: string;
  tagline: string;
  description: string;
} | null = null;

async function getSiteMetaSummaryServer(saToken?: string | null): Promise<{
  siteName: string;
  tagline: string;
  description: string;
}> {
  const now = Date.now();
  if (cachedSiteMetaSummary && cachedSiteMetaSummary.expiresAt > now) {
    return cachedSiteMetaSummary;
  }
  const res = await queryFirestorePublicStrict(
    { from: [{ collectionId: 'siteSettings' }], limit: 5 },
    2500,
    saToken
  );
  const match = res.ok
    ? res.docs.find((d) => d.id === 'global') ?? res.docs[0]
    : undefined;
  const summary = {
    expiresAt: now + 60_000,
    siteName: String(match?.data?.siteName ?? BOOTSTRAP_DEFAULT_SITE_SETTING.siteName),
    tagline: String(match?.data?.tagline ?? BOOTSTRAP_DEFAULT_SITE_SETTING.tagline),
    description: String(match?.data?.description ?? BOOTSTRAP_DEFAULT_SITE_SETTING.description),
  };
  cachedSiteMetaSummary = summary;
  return summary;
}

function buildNotFoundSeoMeta(cleanOrigin: string, siteName: string): SeoPageMetadata {
  return {
    title: `Halaman Tidak Ditemukan — ${siteName}`,
    description: 'Halaman yang Anda cari tidak tersedia atau belum dipublikasikan di portal PRABU SAKTI.',
    canonicalUrl: `${cleanOrigin}/404`,
    ogType: 'website',
    ogImage: `${cleanOrigin}${SERVER_DEFAULT_OG_IMAGE_PATH}`,
    ogImageWidth: 1200,
    ogImageHeight: 630,
    noindex: true,
    jsonLd: [],
  };
}

export async function resolvePublicPageSeo(
  origin: string,
  params: {
    kind?: string;
    slug?: string;
    page?: number;
    path?: string;
    skipRemoteLookup?: boolean;
  }
): Promise<SeoPageResolution> {
  const cleanOrigin = origin.replace(/\/$/, '');
  const kind = (params.kind ?? 'notfound').trim().toLowerCase();
  const cleanSlug = (params.slug ?? '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  const pageNum = Number.isFinite(params.page) && (params.page ?? 1) > 1 ? Math.floor(params.page!) : 1;

  if (kind === 'notfound') {
    return {
      kind: 'html',
      status: 404,
      cacheControl: 'public, s-maxage=30, stale-while-revalidate=120',
      meta: buildNotFoundSeoMeta(cleanOrigin, BOOTSTRAP_DEFAULT_SITE_SETTING.siteName),
    };
  }

  if (kind === 'search') {
    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=30, stale-while-revalidate=120',
      meta: {
        title: `Pencarian Berita — ${BOOTSTRAP_DEFAULT_SITE_SETTING.siteName}`,
        description: 'Telusuri arsip berita dan publikasi kegiatan sosial PRABU SAKTI.',
        canonicalUrl: `${cleanOrigin}/pencarian`,
        ogType: 'website',
        ogImage: `${cleanOrigin}${SERVER_DEFAULT_OG_IMAGE_PATH}`,
        ogImageWidth: 1200,
        ogImageHeight: 630,
        noindex: true,
        jsonLd: [],
      },
    };
  }

  const saToken = params.skipRemoteLookup ? null : await getOptionalServiceAccountAccessToken();
  const siteSummary = params.skipRemoteLookup
    ? {
        siteName: BOOTSTRAP_DEFAULT_SITE_SETTING.siteName,
        tagline: BOOTSTRAP_DEFAULT_SITE_SETTING.tagline,
        description: BOOTSTRAP_DEFAULT_SITE_SETTING.description,
      }
    : await getSiteMetaSummaryServer(saToken);
  const defaultOg = `${cleanOrigin}${SERVER_DEFAULT_OG_IMAGE_PATH}`;

  if (kind === 'home') {
    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=30, stale-while-revalidate=300',
      meta: {
        title: `${siteSummary.siteName} — Portal Berita & Aksi Sosial`,
        description: siteSummary.description,
        canonicalUrl: `${cleanOrigin}/`,
        ogType: 'website',
        ogImage: defaultOg,
        ogImageWidth: 1200,
        ogImageHeight: 630,
        noindex: false,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'NewsMediaOrganization',
            name: siteSummary.siteName,
            url: cleanOrigin,
            logo: `${cleanOrigin}${SERVER_OFFICIAL_LOGO_PATH}`,
          },
          {
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            name: siteSummary.siteName,
            url: cleanOrigin,
            potentialAction: {
              '@type': 'SearchAction',
              target: `${cleanOrigin}/pencarian?q={search_term_string}`,
              'query-input': 'required name=search_term_string',
            },
          },
        ],
      },
    };
  }

  if (kind === 'social-list') {
    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=30, stale-while-revalidate=300',
      meta: {
        title: `PRABU SAKTI PEDULI — Publikasi Aksi Sosial | ${siteSummary.siteName}`,
        description:
          'Dokumentasi kegiatan sosial, penyaluran bantuan kemanusiaan, dan laporan program PRABU SAKTI PEDULI.',
        canonicalUrl: `${cleanOrigin}/sosial`,
        ogType: 'website',
        ogImage: defaultOg,
        ogImageWidth: 1200,
        ogImageHeight: 630,
        noindex: false,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Beranda', item: cleanOrigin },
              { '@type': 'ListItem', position: 2, name: 'Aksi Sosial', item: `${cleanOrigin}/sosial` },
            ],
          },
        ],
      },
    };
  }

  if (kind === 'contact') {
    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=60, stale-while-revalidate=300',
      meta: {
        title: `Kontak & Hak Jawab — ${siteSummary.siteName}`,
        description: 'Hubungi redaksi PRABU SAKTI untuk pengiriman informasi, hak jawab, atau kolaborasi aksi sosial.',
        canonicalUrl: `${cleanOrigin}/kontak`,
        ogType: 'website',
        ogImage: defaultOg,
        ogImageWidth: 1200,
        ogImageHeight: 630,
        noindex: false,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Beranda', item: cleanOrigin },
              { '@type': 'ListItem', position: 2, name: 'Kontak', item: `${cleanOrigin}/kontak` },
            ],
          },
        ],
      },
    };
  }

  if (kind === 'static') {
    const def = STATIC_PAGE_DEFAULTS[cleanSlug];
    if (!def) {
      return {
        kind: 'html',
        status: 404,
        cacheControl: 'public, s-maxage=30, stale-while-revalidate=120',
        meta: buildNotFoundSeoMeta(cleanOrigin, siteSummary.siteName),
      };
    }
    const res = params.skipRemoteLookup
      ? { ok: false as const }
      : await queryFirestorePublicStrict(
          {
            from: [{ collectionId: 'contentPages' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'slug' },
                op: 'EQUAL',
                value: { stringValue: cleanSlug },
              },
            },
            limit: 1,
          },
          2500,
          saToken
        );
    const data = res.ok ? res.docs[0]?.data : undefined;
    const rawTitle = String(data?.seoTitle || data?.title || def.title);
    const pageTitle = rawTitle.includes(siteSummary.siteName)
      ? rawTitle
      : `${rawTitle} — ${siteSummary.siteName}`;
    const pageDesc = String(data?.seoDescription || data?.subtitle || def.description).slice(0, 320);

    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=60, stale-while-revalidate=300',
      meta: {
        title: pageTitle,
        description: pageDesc,
        canonicalUrl: `${cleanOrigin}/${cleanSlug}`,
        ogType: 'website',
        ogImage: defaultOg,
        ogImageWidth: 1200,
        ogImageHeight: 630,
        noindex: false,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Beranda', item: cleanOrigin },
              {
                '@type': 'ListItem',
                position: 2,
                name: String(data?.title || def.title),
                item: `${cleanOrigin}/${cleanSlug}`,
              },
            ],
          },
        ],
      },
    };
  }

  if (!cleanSlug || cleanSlug.length < 2) {
    return {
      kind: 'html',
      status: 404,
      cacheControl: 'public, s-maxage=30, stale-while-revalidate=120',
      meta: buildNotFoundSeoMeta(cleanOrigin, siteSummary.siteName),
    };
  }

  if (kind === 'article') {
    const res = params.skipRemoteLookup
      ? { ok: false as const }
      : await queryFirestorePublicStrict(
          {
            from: [{ collectionId: 'articles' }],
            where: {
              compositeFilter: {
                op: 'AND',
                filters: [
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
                ],
              },
            },
            limit: 1,
          },
          3500,
          saToken
        );

    if (!res.ok) {
      return {
        kind: 'html',
        status: 200,
        cacheControl: 'no-store',
        meta: {
          title: `${siteSummary.siteName} — Portal Berita & Aksi Sosial`,
          description: siteSummary.description,
          canonicalUrl: `${cleanOrigin}/berita/${cleanSlug}`,
          ogType: 'article',
          ogImage: defaultOg,
          ogImageWidth: 1200,
          ogImageHeight: 630,
          noindex: false,
          jsonLd: [],
        },
      };
    }

    const doc = res.docs.find((d) => !d.data.deletedAt);
    if (!doc) {
      const toSlug = await findActiveRedirectTargetServer(cleanSlug, saToken);
      if (toSlug) {
        return { kind: 'redirect', status: 301, location: `/berita/${toSlug}` };
      }
      return {
        kind: 'html',
        status: 404,
        cacheControl: 'public, s-maxage=30, stale-while-revalidate=120',
        meta: buildNotFoundSeoMeta(cleanOrigin, siteSummary.siteName),
      };
    }

    const a = doc.data;
    const rawHeadline = String(a.seoTitle || a.title || siteSummary.siteName);
    const title = rawHeadline.includes(siteSummary.siteName)
      ? rawHeadline
      : `${rawHeadline} — ${siteSummary.siteName}`;
    const description = String(
      a.seoDescription || a.excerpt || siteSummary.description
    ).slice(0, 320);
    const articleSlug = String(a.slug || cleanSlug);
    const canonicalUrl = `${cleanOrigin}/berita/${articleSlug}`;
    const resolvedImg = resolveAbsoluteServerImageUrl(
      a.ogImageUrl || a.featuredImageUrl,
      cleanOrigin
    );
    const categoryName = String(a.categoryName || 'Berita');
    const categorySlug = String(a.categorySlug || 'nasional');
    const authorName = String(a.authorName || 'Redaksi PRABU SAKTI');
    const authorSlug = String(a.authorSlug || 'redaksi');
    const datePublished = String(a.publishedAt || a.createdAt || new Date().toISOString());
    const dateModified = String(a.updatedAt || datePublished);

    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=30, stale-while-revalidate=300',
      meta: {
        title,
        description,
        canonicalUrl,
        ogType: 'article',
        ogImage: resolvedImg.url,
        ...(resolvedImg.isDefault ? { ogImageWidth: 1200, ogImageHeight: 630 } : {}),
        noindex: false,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Beranda', item: cleanOrigin },
              {
                '@type': 'ListItem',
                position: 2,
                name: categoryName,
                item: `${cleanOrigin}/kategori/${categorySlug}`,
              },
              {
                '@type': 'ListItem',
                position: 3,
                name: String(a.title || rawHeadline),
                item: canonicalUrl,
              },
            ],
          },
          {
            '@context': 'https://schema.org',
            '@type': 'NewsArticle',
            headline: rawHeadline,
            description,
            image: [resolvedImg.url],
            datePublished,
            dateModified,
            mainEntityOfPage: {
              '@type': 'WebPage',
              '@id': canonicalUrl,
            },
            author: {
              '@type': 'Person',
              name: authorName,
              url: `${cleanOrigin}/penulis/${authorSlug}`,
            },
            publisher: {
              '@type': 'NewsMediaOrganization',
              name: siteSummary.siteName,
              logo: {
                '@type': 'ImageObject',
                url: `${cleanOrigin}${SERVER_OFFICIAL_LOGO_PATH}`,
              },
            },
          },
        ],
      },
    };
  }

  if (kind === 'social') {
    const res = params.skipRemoteLookup
      ? { ok: false as const }
      : await queryFirestorePublicStrict(
          {
            from: [{ collectionId: 'socialActivities' }],
            where: {
              compositeFilter: {
                op: 'AND',
                filters: [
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
                  {
                    fieldFilter: {
                      field: { fieldPath: 'publicationConsentConfirmed' },
                      op: 'EQUAL',
                      value: { booleanValue: true },
                    },
                  },
                ],
              },
            },
            limit: 1,
          },
          3500,
          saToken
        );

    if (!res.ok) {
      return {
        kind: 'html',
        status: 200,
        cacheControl: 'no-store',
        meta: {
          title: `Aksi Sosial — ${siteSummary.siteName}`,
          description: siteSummary.description,
          canonicalUrl: `${cleanOrigin}/sosial/${cleanSlug}`,
          ogType: 'website',
          ogImage: defaultOg,
          ogImageWidth: 1200,
          ogImageHeight: 630,
          noindex: false,
          jsonLd: [],
        },
      };
    }

    const doc = res.docs.find((d) => !d.data.deletedAt);
    if (!doc) {
      return {
        kind: 'html',
        status: 404,
        cacheControl: 'public, s-maxage=30, stale-while-revalidate=120',
        meta: buildNotFoundSeoMeta(cleanOrigin, siteSummary.siteName),
      };
    }

    const s = doc.data;
    const rawTitle = String(s.title || 'Aksi Sosial');
    const description = String(
      s.reportSummary || `Laporan aksi sosial ${rawTitle} di ${String(s.region || 'Indonesia')}.`
    ).slice(0, 320);
    const resolvedImg = resolveAbsoluteServerImageUrl(s.coverImageUrl, cleanOrigin);
    const canonicalUrl = `${cleanOrigin}/sosial/${String(s.slug || cleanSlug)}`;

    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=30, stale-while-revalidate=300',
      meta: {
        title: `${rawTitle} — PRABU SAKTI PEDULI`,
        description,
        canonicalUrl,
        ogType: 'article',
        ogImage: resolvedImg.url,
        ...(resolvedImg.isDefault ? { ogImageWidth: 1200, ogImageHeight: 630 } : {}),
        noindex: false,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Beranda', item: cleanOrigin },
              { '@type': 'ListItem', position: 2, name: 'Aksi Sosial', item: `${cleanOrigin}/sosial` },
              { '@type': 'ListItem', position: 3, name: rawTitle, item: canonicalUrl },
            ],
          },
        ],
      },
    };
  }

  if (kind === 'category' || kind === 'tag' || kind === 'author') {
    const collectionId =
      kind === 'category' ? 'categories' : kind === 'tag' ? 'tags' : 'authors';
    const baseSegment =
      kind === 'category' ? 'kategori' : kind === 'tag' ? 'tag' : 'penulis';

    const res = params.skipRemoteLookup
      ? { ok: false as const }
      : await queryFirestorePublicStrict(
          {
            from: [{ collectionId }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'slug' },
                op: 'EQUAL',
                value: { stringValue: cleanSlug },
              },
            },
            limit: 1,
          },
          3000,
          saToken
        );

    const fallbackCat =
      kind === 'category'
        ? BOOTSTRAP_DEFAULT_CATEGORIES.find((c) => c.slug === cleanSlug)
        : undefined;

    if (!res.ok && !fallbackCat) {
      return {
        kind: 'html',
        status: 200,
        cacheControl: 'no-store',
        meta: {
          title: `${siteSummary.siteName} — Portal Berita & Aksi Sosial`,
          description: siteSummary.description,
          canonicalUrl: `${cleanOrigin}/${baseSegment}/${cleanSlug}${pageNum > 1 ? `?page=${pageNum}` : ''}`,
          ogType: 'website',
          ogImage: defaultOg,
          ogImageWidth: 1200,
          ogImageHeight: 630,
          noindex: false,
          jsonLd: [],
        },
      };
    }

    const doc = res.ok ? res.docs[0]?.data : undefined;
    if (!doc && !fallbackCat) {
      return {
        kind: 'html',
        status: 404,
        cacheControl: 'public, s-maxage=30, stale-while-revalidate=120',
        meta: buildNotFoundSeoMeta(cleanOrigin, siteSummary.siteName),
      };
    }

    const entityName = String(doc?.name || fallbackCat?.name || cleanSlug);
    const label = kind === 'tag' ? `Topik: #${entityName}` : entityName;
    const description = String(
      doc?.description ||
        doc?.bio ||
        (kind === 'category'
          ? `Kumpulan berita rubrik ${entityName}.`
          : kind === 'tag'
            ? `Berita dan laporan dengan topik ${label}.`
            : `Profil penulis dan daftar tulisan ${entityName}.`)
    ).slice(0, 320);

    const basePathUrl = `${cleanOrigin}/${baseSegment}/${cleanSlug}`;
    const canonicalUrl = pageNum > 1 ? `${basePathUrl}?page=${pageNum}` : basePathUrl;
    const jsonLd: Array<Record<string, unknown>> = [
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Beranda', item: cleanOrigin },
          { '@type': 'ListItem', position: 2, name: label, item: basePathUrl },
        ],
      },
    ];
    if (kind === 'author' && doc) {
      jsonLd.push({
        '@context': 'https://schema.org',
        '@type': 'Person',
        name: entityName,
        jobTitle: String(doc.roleTitle || 'Jurnalis'),
        url: basePathUrl,
      });
    }

    return {
      kind: 'html',
      status: 200,
      cacheControl: 'public, s-maxage=30, stale-while-revalidate=300',
      meta: {
        title: `${label} — ${siteSummary.siteName}`,
        description,
        canonicalUrl,
        ogType: 'website',
        ogImage: defaultOg,
        ogImageWidth: 1200,
        ogImageHeight: 630,
        noindex: false,
        jsonLd,
      },
    };
  }

  return {
    kind: 'html',
    status: 404,
    cacheControl: 'public, s-maxage=30, stale-while-revalidate=120',
    meta: buildNotFoundSeoMeta(cleanOrigin, siteSummary.siteName),
  };
}

let cachedBuiltHtmlTemplate: string | null = null;

export async function loadBuiltSpaHtmlTemplate(origin: string): Promise<string> {
  if (cachedBuiltHtmlTemplate) {
    return cachedBuiltHtmlTemplate;
  }

  const candidatePaths = [
    path.resolve(process.cwd(), 'dist', 'index.html'),
    path.resolve(process.cwd(), 'index.html'),
  ];

  for (const filePath of candidatePaths) {
    try {
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf8');
        if (content.includes('</head>')) {
          if (filePath.includes(`${path.sep}dist${path.sep}`)) {
            cachedBuiltHtmlTemplate = content;
          }
          return content;
        }
      }
    } catch {
      // Try next candidate
    }
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const cleanOrigin = origin.replace(/\/$/, '');
    const res = await fetch(`${cleanOrigin}/index.html`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const content = await res.text();
      if (content.includes('</head>')) {
        cachedBuiltHtmlTemplate = content;
        return content;
      }
    }
  } catch {
    // Minimal safe HTML fallback
  }

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>PRABU SAKTI — Portal Berita &amp; Aksi Sosial</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`;
}

export async function checkServerHealth(options?: {
  shallow?: boolean;
  probeFn?: () => Promise<boolean>;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const timestamp = new Date().toISOString();
  if (options?.shallow) {
    return {
      status: 200,
      body: {
        ok: true,
        service: 'prabu-sakti',
        mode: 'shallow',
        timestamp,
      },
    };
  }

  const start = Date.now();
  let firestoreOk = false;

  if (options?.probeFn) {
    try {
      firestoreOk = await options.probeFn();
    } catch {
      firestoreOk = false;
    }
  } else {
    try {
      const saToken = await getOptionalServiceAccountAccessToken();
      const res = await queryFirestorePublicStrict(
        { from: [{ collectionId: 'siteSettings' }], limit: 1 },
        3500,
        saToken
      );
      firestoreOk = res.ok;
    } catch {
      firestoreOk = false;
    }
  }

  const latencyMs = Math.max(0, Date.now() - start);
  return {
    status: firestoreOk ? 200 : 503,
    body: {
      ok: firestoreOk,
      service: 'prabu-sakti',
      mode: 'deep',
      checks: {
        firestore: firestoreOk ? 'ok' : 'unavailable',
      },
      latencyMs,
      timestamp,
    },
  };
}



