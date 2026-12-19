import crypto from 'crypto';
import {
  checkRateLimit,
  constantTimeEquals,
} from './httpSecurity.js';
import {
  FirestoreDocRecord,
  getOptionalServiceAccountAccessToken,
  loadFirebaseTarget,
} from './firebaseRest.js';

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

let cachedBootstrapClaimed: { value: boolean; expiresAt: number } | null = null;

export async function getAuthSetupStatusServer(): Promise<{
  ok: true;
  setupCodeRequired: boolean;
  setupCodeMissingInProd?: boolean;
  bootstrapClaimed: boolean;
  cloudinarySigned: boolean;
}> {
  const base = getAuthSetupStatus();
  const cloudinarySigned = Boolean(getCloudinaryServerConfig());
  const now = Date.now();
  if (cachedBootstrapClaimed && (cachedBootstrapClaimed.value || cachedBootstrapClaimed.expiresAt > now)) {
    return { ...base, bootstrapClaimed: cachedBootstrapClaimed.value, cloudinarySigned };
  }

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
        cachedBootstrapClaimed = {
          value: bootstrapClaimed,
          expiresAt: bootstrapClaimed ? Number.MAX_SAFE_INTEGER : now + 15_000,
        };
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
    cachedBootstrapClaimed = {
      value: bootstrapClaimed,
      expiresAt: bootstrapClaimed ? Number.MAX_SAFE_INTEGER : now + 15_000,
    };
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
