import crypto from 'crypto';
import {
  checkRateLimit,
  constantTimeEquals,
} from './httpSecurity.js';
import {
  FirestoreDocRecord,
  ServiceAccountJson,
  getGoogleAccessToken,
  getOptionalServiceAccountAccessToken,
  loadFirebaseTarget,
} from './firebaseRest.js';
import { invalidatePublicBootstrapCache } from './publicBootstrap.js';

export function isArticleDueForPublish(
  article: { status?: string; scheduledAt?: string | null; deletedAt?: string | null },
  nowMs: number = Date.now()
): boolean {
  if (article.status !== 'SCHEDULED' || article.deletedAt || !article.scheduledAt) return false;
  const scheduledMs = Date.parse(article.scheduledAt);
  return Number.isFinite(scheduledMs) && scheduledMs <= nowMs;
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
        const accessToken = (await getOptionalServiceAccountAccessToken()) ?? (await getGoogleAccessToken(sa));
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
    const accessToken =
      (await getOptionalServiceAccountAccessToken()) ?? (await getGoogleAccessToken(serviceAccount));
    const { projectId, firestoreDatabaseId } = loadFirebaseTarget();
    const baseDocsUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents`;

    const allScheduledDocs: FirestoreDocRecord[] = [];
    let lastDocName: string | undefined;
    const pageLimit = 100;
    const maxPages = 5;

    for (let page = 0; page < maxPages; page++) {
      const structuredQuery: Record<string, unknown> = {
        from: [{ collectionId: 'articles' }],
        select: {
          fields: ['status', 'scheduledAt', 'deletedAt', 'publishedAt', 'title'].map(
            (fieldPath) => ({ fieldPath })
          ),
        },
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

    if (publishedIds.length > 0) {
      invalidatePublicBootstrapCache();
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
        `https://firestore.googleapis.com/v1/${baseDocsPath}/articles/${encodeURIComponent(articleId)}?mask.fieldPaths=status&mask.fieldPaths=deletedAt`,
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
      // Do NOT invalidate public bootstrap cache on every page view; view counts refresh naturally on TTL.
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
      return { status: 200, body: { ok: true, recorded: commitRes.ok } };
    }
  } catch {
    // Non-blocking telemetry
  }
  return { status: 200, body: { ok: true, recorded: false } };
}
