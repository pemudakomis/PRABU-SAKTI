import fs from 'fs';
import path from 'path';
import { escapeHtmlAttr } from './httpSecurity.js';
import {
  FirestoreDocRecord,
  getOptionalServiceAccountAccessToken,
  loadFirebaseTarget,
  queryFirestorePublicStrict,
} from './firebaseRest.js';
import { BOOTSTRAP_DEFAULT_SITE_SETTING } from './publicBootstrap.js';
import { SERVER_DEFAULT_OG_IMAGE_PATH } from './seoXml.js';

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

export const STATIC_PAGE_DEFAULTS: Record<string, { title: string; description: string }> = {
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

export async function findActiveRedirectTargetServer(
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
          select: { fields: [{ fieldPath: 'toSlug' }] },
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
      const saToken = await getOptionalServiceAccountAccessToken();
      const authHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (saToken) authHeaders.Authorization = `Bearer ${saToken}`;
      const selectFields = (
        kind === 'social'
          ? ['title', 'reportSummary', 'coverImageUrl', 'deletedAt']
          : ['seoTitle', 'title', 'seoDescription', 'excerpt', 'ogImageUrl', 'featuredImageUrl', 'deletedAt']
      ).map((fieldPath) => ({ fieldPath }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch(
          `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents:runQuery`,
          {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify({
              structuredQuery: {
                from: [{ collectionId }],
                select: { fields: selectFields },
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
        const saToken = await getOptionalServiceAccountAccessToken();
        const redirectTarget = await findActiveRedirectTargetServer(cleanSlug, saToken);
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

export function resolveAbsoluteServerImageUrl(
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

const SITE_META_CACHE_TTL_MS = 300_000;
let cachedSiteMetaSummary: {
  expiresAt: number;
  siteName: string;
  tagline: string;
  description: string;
} | null = null;
let inflightSiteMetaSummary: Promise<{
  siteName: string;
  tagline: string;
  description: string;
}> | null = null;

export async function getSiteMetaSummaryServer(saToken?: string | null): Promise<{
  siteName: string;
  tagline: string;
  description: string;
}> {
  const now = Date.now();
  if (cachedSiteMetaSummary && cachedSiteMetaSummary.expiresAt > now) {
    return cachedSiteMetaSummary;
  }
  if (inflightSiteMetaSummary) {
    return inflightSiteMetaSummary;
  }

  const work = (async () => {
    const res = await queryFirestorePublicStrict(
      {
        from: [{ collectionId: 'siteSettings' }],
        select: {
          fields: ['siteName', 'tagline', 'description'].map((fieldPath) => ({ fieldPath })),
        },
        limit: 5,
      },
      2500,
      saToken
    );
    const match = res.ok
      ? res.docs.find((d) => d.id === 'global') ?? res.docs[0]
      : undefined;
    const summary = {
      expiresAt: Date.now() + SITE_META_CACHE_TTL_MS,
      siteName: String(match?.data?.siteName ?? BOOTSTRAP_DEFAULT_SITE_SETTING.siteName),
      tagline: String(match?.data?.tagline ?? BOOTSTRAP_DEFAULT_SITE_SETTING.tagline),
      description: String(match?.data?.description ?? BOOTSTRAP_DEFAULT_SITE_SETTING.description),
    };
    cachedSiteMetaSummary = summary;
    return summary;
  })();

  inflightSiteMetaSummary = work;
  try {
    return await work;
  } finally {
    if (inflightSiteMetaSummary === work) {
      inflightSiteMetaSummary = null;
    }
  }
}

export function buildNotFoundSeoMeta(cleanOrigin: string, siteName: string): SeoPageMetadata {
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
