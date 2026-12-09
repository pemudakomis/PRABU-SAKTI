import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const PUBLIC_COLLECTIONS = [
  'siteSettings',
  'categories',
  'tags',
  'authors',
  'articles',
  'socialPrograms',
  'socialActivities',
  'staffMembers',
  'contentPages',
  'redirects',
];

const PRIVILEGED_EXTRA_COLLECTIONS = [
  'media',
  'roles',
  'users',
  'contactMessages',
  'auditLogs',
  'articleViewDaily',
];

function loadTargetConfig() {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const fileCfg = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, 'utf8')) : {};
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || fileCfg.projectId;
  const databaseId = process.env.FIREBASE_DATABASE_ID?.trim() || fileCfg.firestoreDatabaseId;
  if (!projectId || !databaseId) {
    throw new Error('Missing Firebase projectId or firestoreDatabaseId configuration.');
  }
  return { projectId, databaseId };
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function getServiceAccountToken() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw || !raw.startsWith('{')) return null;
  const sa = JSON.parse(raw);
  if (!sa.client_email || !sa.private_key) return null;

  const now = Math.floor(Date.now() / 1000);
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: tokenUri,
      iat: now,
      exp: now + 3600,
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
  if (!res.ok) {
    throw new Error(`OAuth token exchange failed (${res.status})`);
  }
  const data = await res.json();
  return data.access_token || null;
}

function encryptAes256Gcm(plaintextBuf, passphrase) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintextBuf), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from('PRABUBAK1', 'ascii'), salt, iv, tag, encrypted]);
}

function decryptAes256Gcm(envelopeBuf, passphrase) {
  const header = envelopeBuf.subarray(0, 9).toString('ascii');
  if (header !== 'PRABUBAK1') {
    throw new Error('Invalid encrypted backup envelope header.');
  }
  const salt = envelopeBuf.subarray(9, 25);
  const iv = envelopeBuf.subarray(25, 37);
  const tag = envelopeBuf.subarray(37, 53);
  const ciphertext = envelopeBuf.subarray(53);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

async function exportCollection(projectId, databaseId, collectionId, token, publicOnlyFilter) {
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents:runQuery`;
  const docs = [];
  let lastDocName;
  const pageSize = collectionId === 'redirects' && !token ? 5 : 200;
  const maxPages = collectionId === 'redirects' && !token ? 1 : 25;

  let whereClause;
  if ((publicOnlyFilter || !token) && collectionId === 'articles') {
    whereClause = {
      fieldFilter: {
        field: { fieldPath: 'status' },
        op: 'EQUAL',
        value: { stringValue: 'PUBLISHED' },
      },
    };
  } else if ((publicOnlyFilter || !token) && collectionId === 'socialActivities') {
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
  } else if ((publicOnlyFilter || !token) && (collectionId === 'socialPrograms' || collectionId === 'staffMembers')) {
    whereClause = {
      fieldFilter: {
        field: { fieldPath: 'active' },
        op: 'EQUAL',
        value: { booleanValue: true },
      },
    };
  }

  for (let page = 0; page < maxPages; page++) {
    const structuredQuery = {
      from: [{ collectionId }],
      orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
      limit: pageSize,
    };
    if (whereClause) structuredQuery.where = whereClause;
    if (lastDocName) {
      structuredQuery.startAt = {
        values: [{ referenceValue: lastDocName }],
        before: false,
      };
    }

    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ structuredQuery }),
    });
    if (!res.ok) {
      throw new Error(`Query failed on ${collectionId} (${res.status})`);
    }
    const rows = await res.json();
    const pageDocs = rows
      .map((r) => r.document)
      .filter((d) => Boolean(d?.name && d?.fields));

    for (const d of pageDocs) {
      docs.push({
        id: d.name.split('/').pop(),
        name: d.name,
        createTime: d.createTime ?? null,
        updateTime: d.updateTime ?? null,
        fields: d.fields,
      });
    }

    if (pageDocs.length < pageSize) break;
    lastDocName = pageDocs[pageDocs.length - 1]?.name;
    if (!lastDocName) break;
  }

  return docs;
}

async function main() {
  const { projectId, databaseId } = loadTargetConfig();
  const saToken = await getServiceAccountToken();
  const encryptionKey = process.env.BACKUP_ENCRYPTION_KEY?.trim() || '';
  const allowPrivilegedPlaintext = process.env.ALLOW_UNENCRYPTED_LOCAL_BACKUP === 'true';

  // Never export privileged/PII collections without AES-256-GCM encryption unless explicit local flag set
  const includePrivileged = Boolean(saToken && (encryptionKey.length >= 16 || allowPrivilegedPlaintext));
  const publicOnlyFilter = !includePrivileged;
  const collections = includePrivileged
    ? [...PUBLIC_COLLECTIONS, ...PRIVILEGED_EXTRA_COLLECTIONS]
    : PUBLIC_COLLECTIONS;

  const exportedAt = new Date().toISOString();
  const out = {
    meta: {
      service: 'prabu-sakti',
      projectId,
      databaseId,
      mode: includePrivileged ? 'full-encrypted-or-local' : 'public-editorial-only',
      encrypted: Boolean(encryptionKey.length >= 16),
      exportedAt,
    },
    counts: {},
    collections: {},
  };

  for (const col of collections) {
    const docs = await exportCollection(projectId, databaseId, col, saToken, publicOnlyFilter);
    out.counts[col] = docs.length;
    out.collections[col] = docs;
  }

  const outDir = path.resolve(process.cwd(), 'backups');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = exportedAt.replace(/[:.]/g, '-');
  const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(out), 'utf8'), { level: 9 });

  let filePath;
  let finalBytes;
  if (encryptionKey.length >= 16) {
    filePath = path.join(outDir, `firestore-backup-${stamp}.json.gz.enc`);
    finalBytes = encryptAes256Gcm(compressed, encryptionKey);
    fs.writeFileSync(filePath, finalBytes);
    const roundTrip = JSON.parse(
      zlib.gunzipSync(decryptAes256Gcm(fs.readFileSync(filePath), encryptionKey)).toString('utf8')
    );
    if (!roundTrip?.meta?.exportedAt) throw new Error('Encrypted backup verification failed.');
  } else {
    filePath = path.join(outDir, `firestore-backup-${stamp}.json.gz`);
    finalBytes = compressed;
    fs.writeFileSync(filePath, finalBytes);
    const verified = JSON.parse(zlib.gunzipSync(fs.readFileSync(filePath)).toString('utf8'));
    if (!verified?.meta?.exportedAt) throw new Error('Backup integrity verification failed.');
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        file: path.relative(process.cwd(), filePath),
        bytes: finalBytes.length,
        mode: out.meta.mode,
        encrypted: out.meta.encrypted,
        counts: out.counts,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('Backup export failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
