import firebaseConfig from '../../firebase-applet-config.json';
import { normalizeSlug } from '../lib/editorialLite';
import {
  DEFAULT_SITE_SETTING,
  INITIAL_AUTHORS,
  INITIAL_CATEGORIES,
  INITIAL_CONTENT_PAGES,
  INITIAL_SOCIAL_PROGRAMS,
  INITIAL_STAFF_MEMBERS,
  INITIAL_TAGS,
} from '../lib/seedData';
import type {
  Article,
  Author,
  Category,
  ContentPage,
  SiteSetting,
  SocialActivity,
  SocialProgram,
  StaffMember,
  Tag,
} from '../types/editorial';

export interface FirestoreRestValue {
  nullValue?: null;
  booleanValue?: boolean;
  integerValue?: string | number;
  doubleValue?: number;
  timestampValue?: string;
  stringValue?: string;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
}

export function decodeFirestoreValue(val: FirestoreRestValue | undefined): unknown {
  if (!val || 'nullValue' in val) return null;
  if (typeof val.stringValue === 'string') return val.stringValue;
  if (typeof val.booleanValue === 'boolean') return val.booleanValue;
  if (val.integerValue !== undefined) return Number(val.integerValue);
  if (typeof val.doubleValue === 'number') return val.doubleValue;
  if (typeof val.timestampValue === 'string') return val.timestampValue;
  if (val.arrayValue) {
    return (val.arrayValue.values ?? []).map((item) => decodeFirestoreValue(item));
  }
  if (val.mapValue) {
    return decodeFirestoreFields(val.mapValue.fields ?? {});
  }
  return null;
}

export function decodeFirestoreFields(
  fields: Record<string, FirestoreRestValue> | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

const RUN_QUERY_URL = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents:runQuery`;

async function runPublicQuery(
  structuredQuery: Record<string, unknown>,
  timeoutMs = 7000
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(RUN_QUERY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structuredQuery }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Firestore REST query failed (${res.status})`);
    }
    const rows = (await res.json()) as Array<{
      document?: { name?: string; fields?: Record<string, FirestoreRestValue> };
    }>;
    const docs: Array<{ id: string; data: Record<string, unknown> }> = [];
    for (const row of rows) {
      if (!row.document?.fields) continue;
      const fullName = row.document.name ?? '';
      const id = fullName.split('/').pop() ?? '';
      docs.push({ id, data: decodeFirestoreFields(row.document.fields) });
    }
    return docs;
  } finally {
    clearTimeout(timer);
  }
}

function toIso(value: unknown): string {
  if (typeof value === 'string' && value.trim()) return value;
  return new Date().toISOString();
}

function toNullableIso(value: unknown): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : null;
}

function mapArticle(data: Record<string, unknown>, id: string): Article {
  return {
    id,
    title: String(data.title ?? ''),
    slug: String(data.slug ?? ''),
    subtitle: data.subtitle ? String(data.subtitle) : '',
    excerpt: String(data.excerpt ?? ''),
    contentHtml: String(data.contentHtml ?? ''),
    contentJson: data.contentJson ? String(data.contentJson) : undefined,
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
    sourceAttribution: data.sourceAttribution ? String(data.sourceAttribution) : undefined,
    seoTitle: data.seoTitle ? String(data.seoTitle) : undefined,
    seoDescription: data.seoDescription ? String(data.seoDescription) : undefined,
    focusKeyword: data.focusKeyword ? String(data.focusKeyword) : undefined,
    canonicalUrl: data.canonicalUrl ? String(data.canonicalUrl) : undefined,
    ogImageUrl: data.ogImageUrl ? String(data.ogImageUrl) : undefined,
    contentOrigin: (data.contentOrigin as Article['contentOrigin']) ?? 'NEWSROOM',
    status: (data.status as Article['status']) ?? 'DRAFT',
    isBreaking: Boolean(data.isBreaking),
    breakingUntil: toNullableIso(data.breakingUntil),
    isFeatured: Boolean(data.isFeatured),
    isHeadline: Boolean(data.isHeadline),
    isSample: Boolean(data.isSample),
    readingTimeMinutes: Number(data.readingTimeMinutes ?? 1),
    publishedAt: toNullableIso(data.publishedAt),
    scheduledAt: toNullableIso(data.scheduledAt),
    deletedAt: toNullableIso(data.deletedAt),
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

function mapSocialActivity(data: Record<string, unknown>, id: string): SocialActivity {
  return {
    id,
    programId: String(data.programId ?? ''),
    programTitle: String(data.programTitle ?? ''),
    title: String(data.title ?? ''),
    slug: String(data.slug ?? ''),
    assistanceType: String(data.assistanceType ?? ''),
    activityDate: String(data.activityDate ?? ''),
    region: String(data.region ?? ''),
    descriptionHtml: String(data.descriptionHtml ?? ''),
    reportSummary: data.reportSummary ? String(data.reportSummary) : undefined,
    reportPdfUrl: data.reportPdfUrl ? String(data.reportPdfUrl) : undefined,
    beneficiaryCount: typeof data.beneficiaryCount === 'number' ? data.beneficiaryCount : null,
    beneficiaryVerified: Boolean(data.beneficiaryVerified),
    publicationConsentConfirmed: Boolean(data.publicationConsentConfirmed),
    coverImageUrl: data.coverImageUrl ? String(data.coverImageUrl) : undefined,
    coverImageAlt: data.coverImageAlt ? String(data.coverImageAlt) : undefined,
    status: (data.status as SocialActivity['status']) ?? 'DRAFT',
    isSample: Boolean(data.isSample),
    deletedAt: toNullableIso(data.deletedAt),
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

export async function fetchPublicSiteSettings(): Promise<SiteSetting> {
  try {
    const docs = await runPublicQuery({ from: [{ collectionId: 'siteSettings' }], limit: 5 });
    const match = docs.find((d) => d.id === 'global') ?? docs[0];
    if (!match) return DEFAULT_SITE_SETTING;
    const d = match.data;
    return {
      id: match.id,
      siteName: String(d.siteName ?? DEFAULT_SITE_SETTING.siteName),
      tagline: String(d.tagline ?? DEFAULT_SITE_SETTING.tagline),
      description: String(d.description ?? DEFAULT_SITE_SETTING.description),
      organizationName: d.organizationName ? String(d.organizationName) : undefined,
      contactAddress: d.contactAddress ? String(d.contactAddress) : undefined,
      contactPhone: d.contactPhone ? String(d.contactPhone) : undefined,
      copyrightText: String(d.copyrightText ?? DEFAULT_SITE_SETTING.copyrightText),
      breakingBannerEnabled: Boolean(d.breakingBannerEnabled),
      updatedAt: toIso(d.updatedAt),
    };
  } catch {
    return DEFAULT_SITE_SETTING;
  }
}

export async function fetchPublicCategories(): Promise<{ items: Category[]; isFallback: boolean }> {
  const docs = await runPublicQuery({
    from: [{ collectionId: 'categories' }],
    orderBy: [{ field: { fieldPath: 'menuOrder' }, direction: 'ASCENDING' }],
    limit: 100,
  });
  if (docs.length === 0) {
    return { items: INITIAL_CATEGORIES, isFallback: true };
  }
  return {
    items: docs.map(({ id, data }) => ({
      id,
      name: String(data.name ?? ''),
      slug: String(data.slug ?? ''),
      description: data.description ? String(data.description) : undefined,
      parentId: data.parentId ? String(data.parentId) : undefined,
      menuOrder: Number(data.menuOrder ?? 0),
      inMoreMenu: Boolean(data.inMoreMenu),
      createdAt: toIso(data.createdAt),
      updatedAt: toIso(data.updatedAt),
    })),
    isFallback: false,
  };
}

export async function fetchPublicTags(): Promise<Tag[]> {
  try {
    const docs = await runPublicQuery({ from: [{ collectionId: 'tags' }], limit: 200 });
    if (docs.length === 0) return INITIAL_TAGS;
    return docs.map(({ id, data }) => ({
      id,
      name: String(data.name ?? ''),
      slug: String(data.slug ?? ''),
      description: data.description ? String(data.description) : undefined,
      createdAt: toIso(data.createdAt),
      updatedAt: toIso(data.updatedAt),
    }));
  } catch {
    return INITIAL_TAGS;
  }
}

export async function fetchPublicAuthors(): Promise<Author[]> {
  try {
    const docs = await runPublicQuery({ from: [{ collectionId: 'authors' }], limit: 100 });
    if (docs.length === 0) return INITIAL_AUTHORS;
    return docs.map(({ id, data }) => ({
      id,
      slug: String(data.slug ?? ''),
      name: String(data.name ?? ''),
      roleTitle: String(data.roleTitle ?? ''),
      bio: data.bio ? String(data.bio) : undefined,
      avatarUrl: data.avatarUrl ? String(data.avatarUrl) : undefined,
      userUid: data.userUid ? String(data.userUid) : undefined,
      active: Boolean(data.active),
      createdAt: toIso(data.createdAt),
      updatedAt: toIso(data.updatedAt),
    }));
  } catch {
    return INITIAL_AUTHORS;
  }
}

export async function fetchPublicPublishedArticles(): Promise<{
  items: Article[];
  isFallback: boolean;
}> {
  const baseWhere = {
    fieldFilter: {
      field: { fieldPath: 'status' },
      op: 'EQUAL',
      value: { stringValue: 'PUBLISHED' },
    },
  };
  let docs: Array<{ id: string; data: Record<string, unknown> }>;
  try {
    docs = await runPublicQuery({
      from: [{ collectionId: 'articles' }],
      where: baseWhere,
      orderBy: [{ field: { fieldPath: 'publishedAt' }, direction: 'DESCENDING' }],
      limit: 200,
    });
  } catch {
    docs = await runPublicQuery({
      from: [{ collectionId: 'articles' }],
      where: baseWhere,
      limit: 200,
    });
  }
  if (docs.length === 0) {
    return { items: [], isFallback: false };
  }
  const items = docs
    .map(({ id, data }) => mapArticle(data, id))
    .filter((a) => !a.deletedAt)
    .sort(
      (a, b) =>
        new Date(b.publishedAt ?? b.createdAt).getTime() -
        new Date(a.publishedAt ?? a.createdAt).getTime()
    );
  return { items, isFallback: items.some((a) => Boolean(a.isSample)) };
}

export async function fetchPublicArticleBySlug(
  slug: string
): Promise<{ article: Article | null; redirectedTo?: string }> {
  const cleanSlug = normalizeSlug(slug);
  const docs = await runPublicQuery({
    from: [{ collectionId: 'articles' }],
    where: {
      compositeFilter: {
        op: 'AND',
        filters: [
          { fieldFilter: { field: { fieldPath: 'slug' }, op: 'EQUAL', value: { stringValue: cleanSlug } } },
          { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'PUBLISHED' } } },
        ],
      },
    },
    limit: 1,
  });

  if (docs.length > 0) {
    const mapped = mapArticle(docs[0].data, docs[0].id);
    if (!mapped.deletedAt) return { article: mapped };
  }

  try {
    const redirDocs = await runPublicQuery({
      from: [{ collectionId: 'redirects' }],
      where: {
        compositeFilter: {
          op: 'AND',
          filters: [
            { fieldFilter: { field: { fieldPath: 'fromSlug' }, op: 'EQUAL', value: { stringValue: cleanSlug } } },
            { fieldFilter: { field: { fieldPath: 'active' }, op: 'EQUAL', value: { booleanValue: true } } },
          ],
        },
      },
      limit: 1,
    });
    const toSlug = redirDocs[0]?.data?.toSlug ? String(redirDocs[0].data.toSlug) : '';
    if (toSlug && toSlug !== cleanSlug) {
      return { article: null, redirectedTo: toSlug };
    }
  } catch {
    // Ignore redirect lookup error
  }

  return { article: null };
}

export async function fetchPublicArticleViewTotals(): Promise<Map<string, number>> {
  const totals = new Map<string, number>();
  try {
    let docs: Array<{ id: string; data: Record<string, unknown> }>;
    try {
      docs = await runPublicQuery({
        from: [{ collectionId: 'articleViewDaily' }],
        orderBy: [{ field: { fieldPath: 'updatedAt' }, direction: 'DESCENDING' }],
        limit: 500,
      });
    } catch {
      docs = await runPublicQuery({
        from: [{ collectionId: 'articleViewDaily' }],
        limit: 500,
      });
    }
    for (const { data } of docs) {
      const articleId = String(data.articleId ?? '');
      const count = Number(data.count ?? 0);
      if (articleId) {
        totals.set(articleId, (totals.get(articleId) ?? 0) + count);
      }
    }
  } catch {
    // Non-blocking
  }
  return totals;
}

export async function fetchPublicSocialPrograms(): Promise<{
  items: SocialProgram[];
  isFallback: boolean;
}> {
  try {
    const docs = await runPublicQuery({
      from: [{ collectionId: 'socialPrograms' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'active' },
          op: 'EQUAL',
          value: { booleanValue: true },
        },
      },
      limit: 50,
    });
    if (docs.length === 0) return { items: INITIAL_SOCIAL_PROGRAMS, isFallback: true };
    return {
      items: docs.map(({ id, data }) => ({
        id,
        title: String(data.title ?? ''),
        slug: String(data.slug ?? ''),
        description: String(data.description ?? ''),
        coverImageUrl: data.coverImageUrl ? String(data.coverImageUrl) : undefined,
        coverImageAlt: data.coverImageAlt ? String(data.coverImageAlt) : undefined,
        active: Boolean(data.active),
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      })),
      isFallback: false,
    };
  } catch {
    return { items: INITIAL_SOCIAL_PROGRAMS, isFallback: true };
  }
}

export async function fetchPublicSocialActivities(): Promise<{
  items: SocialActivity[];
  isFallback: boolean;
}> {
  const docs = await runPublicQuery({
    from: [{ collectionId: 'socialActivities' }],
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
  });
  if (docs.length === 0) return { items: [], isFallback: false };
  const items = docs
    .map(({ id, data }) => mapSocialActivity(data, id))
    .filter((a) => !a.deletedAt)
    .sort((a, b) => b.activityDate.localeCompare(a.activityDate));
  return { items, isFallback: items.some((a) => Boolean(a.isSample)) };
}

export async function fetchPublicSocialActivityBySlug(
  slug: string
): Promise<SocialActivity | null> {
  const cleanSlug = normalizeSlug(slug);
  const docs = await runPublicQuery({
    from: [{ collectionId: 'socialActivities' }],
    where: {
      compositeFilter: {
        op: 'AND',
        filters: [
          { fieldFilter: { field: { fieldPath: 'slug' }, op: 'EQUAL', value: { stringValue: cleanSlug } } },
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
    limit: 1,
  });
  if (docs.length === 0) return null;
  const mapped = mapSocialActivity(docs[0].data, docs[0].id);
  return mapped.deletedAt ? null : mapped;
}

export async function fetchPublicStaffMembers(): Promise<StaffMember[]> {
  try {
    const docs = await runPublicQuery({
      from: [{ collectionId: 'staffMembers' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'active' },
          op: 'EQUAL',
          value: { booleanValue: true },
        },
      },
      limit: 100,
    });
    if (docs.length === 0) return INITIAL_STAFF_MEMBERS;
    return docs
      .map(({ id, data }) => ({
        id,
        name: String(data.name ?? ''),
        roleTitle: String(data.roleTitle ?? ''),
        division: String(data.division ?? ''),
        orderIndex: Number(data.orderIndex ?? 0),
        active: Boolean(data.active),
        updatedAt: toIso(data.updatedAt),
      }))
      .sort((a, b) => a.orderIndex - b.orderIndex);
  } catch {
    return INITIAL_STAFF_MEMBERS;
  }
}

export async function fetchPublicContentPage(slug: string): Promise<ContentPage | null> {
  const cleanSlug = normalizeSlug(slug);
  try {
    const docs = await runPublicQuery({
      from: [{ collectionId: 'contentPages' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'slug' },
          op: 'EQUAL',
          value: { stringValue: cleanSlug },
        },
      },
      limit: 1,
    });
    if (docs.length > 0) {
      const { id, data } = docs[0];
      return {
        slug: id || cleanSlug,
        title: String(data.title ?? ''),
        subtitle: data.subtitle ? String(data.subtitle) : undefined,
        contentHtml: String(data.contentHtml ?? ''),
        seoTitle: data.seoTitle ? String(data.seoTitle) : undefined,
        seoDescription: data.seoDescription ? String(data.seoDescription) : undefined,
        updatedByUid: data.updatedByUid ? String(data.updatedByUid) : undefined,
        updatedAt: toIso(data.updatedAt),
      };
    }
    return INITIAL_CONTENT_PAGES.find((p) => p.slug === cleanSlug) ?? null;
  } catch {
    return INITIAL_CONTENT_PAGES.find((p) => p.slug === cleanSlug) ?? null;
  }
}
