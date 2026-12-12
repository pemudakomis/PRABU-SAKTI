import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId: string;
  apiKey?: string;
}

export interface ServiceAccountJson {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

export interface FirestoreFieldVal {
  nullValue?: null;
  stringValue?: string;
  booleanValue?: boolean;
  integerValue?: string | number;
  doubleValue?: number;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreFieldVal[] };
  mapValue?: { fields?: Record<string, FirestoreFieldVal> };
}

export interface FirestoreDocRecord {
  name?: string;
  fields?: Record<string, FirestoreFieldVal>;
}

const DEFAULT_FIREBASE_APP_CONFIG: FirebaseAppletConfig = {
  projectId: 'ai-studio-applet-webapp-db9c0',
  firestoreDatabaseId: 'ai-studio-b51a873a-56e9-476c-a859-1a23f17fcccf',
};

let cachedFirebaseTarget: FirebaseAppletConfig | null = null;

export function loadFirebaseTarget(): FirebaseAppletConfig {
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

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export async function getGoogleAccessToken(sa: ServiceAccountJson): Promise<string> {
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

export function decodeServerFirestoreVal(val: FirestoreFieldVal | undefined): unknown {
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

export function decodeServerFirestoreFields(
  fields: Record<string, FirestoreFieldVal> | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeServerFirestoreVal(v);
  }
  return out;
}

export interface FetchPublicCollectionOptions {
  selectFields?: string[];
  strict?: boolean;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

export async function fetchPublicFirestoreCollection(
  collectionName: string,
  options?: FetchPublicCollectionOptions
): Promise<Array<Record<string, FirestoreFieldVal>>> {
  const { projectId, firestoreDatabaseId } = loadFirebaseTarget();
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents:runQuery`;
  const results: Array<Record<string, FirestoreFieldVal>> = [];
  let lastDocName: string | undefined;
  const pageLimit = 200;
  const maxPages = 10;
  const strict = options?.strict === true;
  const timeoutMs = options?.timeoutMs ?? 5000;
  const fetchImpl = options?.fetchFn ?? fetch;
  const selectFields = options?.selectFields?.filter((f) => f.trim().length > 0);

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
      if (selectFields && selectFields.length > 0) {
        structuredQuery.select = {
          fields: selectFields.map((fieldPath) => ({ fieldPath })),
        };
      }
      if (whereClause) structuredQuery.where = whereClause;
      if (lastDocName) {
        structuredQuery.startAt = {
          values: [{ referenceValue: lastDocName }],
          before: false,
        };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let response: Response;
      try {
        response = await fetchImpl(baseUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ structuredQuery }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      if (!response.ok) {
        if (strict) {
          throw new Error(`Firestore query for ${collectionName} failed (${response.status})`);
        }
        break;
      }
      const rows = (await response.json()) as Array<{
        document?: FirestoreDocRecord;
      }>;
      const docs = rows
        .map((r) => r.document)
        .filter((d): d is FirestoreDocRecord => Boolean(d?.name));

      for (const d of docs) {
        results.push(d.fields ?? {});
      }

      if (docs.length < pageLimit) break;
      lastDocName = docs[docs.length - 1]?.name;
      if (!lastDocName) break;
    }
    return results;
  } catch (err) {
    if (strict) {
      throw err;
    }
    return results;
  }
}

export async function runServerPublicQuery(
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

export async function queryFirestorePublicStrict(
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
