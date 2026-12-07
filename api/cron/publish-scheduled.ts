import crypto from 'node:crypto';

interface ReqLike {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

interface ResLike {
  statusCode?: number;
  setHeader: (name: string, value: string) => void;
  end: (body?: string) => void;
}

const DEFAULT_PROJECT_ID = 'ai-studio-applet-webapp-db9c0';
const DEFAULT_DATABASE_ID = 'ai-studio-b51a873a-56e9-476c-a859-1a23f17fcccf';

function constantTimeEquals(aStr: string, bStr: string): boolean {
  const a = Buffer.from(aStr, 'utf8');
  const b = Buffer.from(bStr, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function getAccessToken(sa: { client_email: string; private_key: string; token_uri?: string }): Promise<string> {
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
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(sa.private_key.replace(/\\n/g, '\n')));
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${signingInput}.${signature}`,
    }).toString(),
  });
  if (!res.ok) throw new Error(`OAuth2 token request failed (${res.status})`);
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) throw new Error('Missing access_token');
  return data.access_token;
}

export default async function handler(req: ReqLike, res: ResLike) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST' && req.method !== 'GET') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
    return;
  }

  const secret = process.env.CRON_SECRET?.trim() ?? '';
  if (!secret) {
    res.statusCode = 503;
    res.end(JSON.stringify({ ok: false, error: 'CRON_SECRET belum dikonfigurasi.' }));
    return;
  }

  const rawAuth = req.headers.authorization;
  const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
  if (!authHeader || !constantTimeEquals(authHeader, `Bearer ${secret}`)) {
    res.statusCode = 401;
    res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
    return;
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const nowMs = now.getTime();
  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();

  if (!rawSa) {
    res.statusCode = 200;
    res.end(JSON.stringify({ ok: true, mode: 'dry-run-no-service-account', checkedAt: nowIso, publishedCount: 0 }));
    return;
  }

  try {
    const sa = JSON.parse(rawSa) as { client_email?: string; private_key?: string; token_uri?: string };
    if (!sa.client_email || !sa.private_key) throw new Error('Incomplete service account');
    const token = await getAccessToken({ client_email: sa.client_email, private_key: sa.private_key, token_uri: sa.token_uri });
    const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || DEFAULT_PROJECT_ID;
    const dbId = process.env.FIREBASE_DATABASE_ID?.trim() || DEFAULT_DATABASE_ID;
    const baseDocsUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents`;

    const qRes = await fetch(`${baseDocsUrl}:runQuery`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'articles' }],
          where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'SCHEDULED' } } },
          limit: 100,
        },
      }),
    });
    if (!qRes.ok) throw new Error(`Firestore runQuery failed (${qRes.status})`);

    const rows = (await qRes.json()) as Array<{
      document?: { name?: string; fields?: Record<string, { stringValue?: string; timestampValue?: string }> };
    }>;
    const due = rows
      .map((r) => r.document)
      .filter((d): d is NonNullable<typeof d> => Boolean(d?.name && d?.fields))
      .filter((d) => {
        if (d.fields?.status?.stringValue !== 'SCHEDULED' || d.fields?.deletedAt?.timestampValue) return false;
        const sched = d.fields?.scheduledAt?.timestampValue;
        const ms = sched ? Date.parse(sched) : NaN;
        return Number.isFinite(ms) && ms <= nowMs;
      });

    const publishedIds: string[] = [];
    for (const d of due) {
      const docName = d.name!;
      const docId = docName.split('/').pop() || docName;
      const existingPub = d.fields?.publishedAt?.timestampValue;
      const pRes = await fetch(
        `https://firestore.googleapis.com/v1/${docName}?updateMask.fieldPaths=status&updateMask.fieldPaths=publishedAt&updateMask.fieldPaths=updatedAt`,
        {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fields: {
              status: { stringValue: 'PUBLISHED' },
              publishedAt: { timestampValue: existingPub || nowIso },
              updatedAt: { timestampValue: nowIso },
            },
          }),
        }
      );
      if (pRes.ok) publishedIds.push(docId);
    }

    res.statusCode = 200;
    res.end(JSON.stringify({ ok: true, mode: 'executed', checkedAt: nowIso, dueCount: due.length, publishedCount: publishedIds.length, publishedIds }));
  } catch (err) {
    res.statusCode = 500;
    res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Gagal menjalankan cron.' }));
  }
}
