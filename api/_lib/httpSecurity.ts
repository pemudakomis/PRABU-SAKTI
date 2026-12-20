import crypto from 'crypto';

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

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  now: number = Date.now()
): boolean {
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
    hostNoPort.endsWith('.prabusakti.com') ||
    hostNoPort === 'prabu-sakti.com' ||
    hostNoPort.endsWith('.prabu-sakti.com')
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

const CANONICAL_PRABU_ORIGIN = 'https://www.prabu-sakti.com';

function extractHostNoPort(hostHeader: string): string {
  const cleaned = hostHeader.split(',')[0]?.trim().toLowerCase() ?? '';
  if (!cleaned) return '';
  return cleaned.startsWith('[')
    ? cleaned.replace(/\]:\d+$/, ']')
    : cleaned.split(':')[0] ?? '';
}

function isLocalHostName(hostNoPort: string): boolean {
  return hostNoPort === 'localhost' || hostNoPort === '127.0.0.1' || hostNoPort === '[::1]';
}

function isEphemeralHostName(hostNoPort: string): boolean {
  return (
    isLocalHostName(hostNoPort) ||
    hostNoPort.endsWith('.vercel.app') ||
    hostNoPort.endsWith('.run.app')
  );
}

function isCanonicalPrabuHost(hostNoPort: string): boolean {
  return hostNoPort === 'prabu-sakti.com' || hostNoPort === 'www.prabu-sakti.com';
}

function normalizeOriginUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const hostname = parsed.hostname.toLowerCase();
    if (isCanonicalPrabuHost(hostname)) {
      return CANONICAL_PRABU_ORIGIN;
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

export function getRequestOrigin(req: NodeHttpRequestLike, fallbackPort = 3000): string {
  const protoHeader = getHeaderValue(req.headers, 'x-forwarded-proto');
  const protoRaw = protoHeader.split(',')[0]?.trim().toLowerCase() || req.protocol || 'http';
  const proto = protoRaw === 'https' ? 'https' : 'http';
  const rawHost =
    getHeaderValue(req.headers, 'x-forwarded-host') ||
    getHeaderValue(req.headers, 'host') ||
    '';
  const candidateHost = rawHost.split(',')[0]?.trim() || '';
  const candidateHostNoPort = extractHostNoPort(candidateHost);
  const hasTrustedCustomHost =
    isTrustedOriginHost(candidateHost) && !isEphemeralHostName(candidateHostNoPort);

  const configured = (process.env.APP_URL || process.env.VITE_SITE_URL || '').trim();
  const normalizedConfigured = configured ? normalizeOriginUrl(configured) : null;
  if (normalizedConfigured) {
    const configuredHost = extractHostNoPort(new URL(normalizedConfigured).host);
    // Do not let a stale vercel.app / localhost / run.app env var override a real custom production domain
    if (!(hasTrustedCustomHost && isEphemeralHostName(configuredHost))) {
      return normalizedConfigured;
    }
  }

  if (isTrustedOriginHost(candidateHost)) {
    if (isCanonicalPrabuHost(candidateHostNoPort)) {
      return CANONICAL_PRABU_ORIGIN;
    }
    return `${proto}://${candidateHost}`;
  }

  if (process.env.VERCEL === '1' || process.env.VERCEL_ENV === 'production') {
    return CANONICAL_PRABU_ORIGIN;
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

export function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function escapeHtmlAttr(str: string): string {
  return escapeXml(str);
}
