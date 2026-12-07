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
