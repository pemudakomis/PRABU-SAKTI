import {
  INITIAL_AUTHORS,
  INITIAL_CONTENT_PAGES,
  INITIAL_SOCIAL_PROGRAMS,
  INITIAL_STAFF_MEMBERS,
  INITIAL_TAGS,
} from '../lib/seedData';
import {
  getWibDateKey,
  hasViewedArticleToday,
  markArticleViewedToday,
  normalizeSlug,
} from '../lib/editorialLite';
import type {
  Article,
  Author,
  ContentPage,
  SocialActivity,
  SocialProgram,
  StaffMember,
  Tag,
} from '../types/editorial';
import { mapArticle, mapSocialActivity, runPublicQuery, toIso } from './publicApi';

const SECONDARY_CACHE_TTL_MS = 60_000;
const secondaryCache = new Map<string, { expiresAt: number; value: unknown }>();
const secondaryInflight = new Map<string, Promise<unknown>>();

export function invalidatePublicSecondaryCache(): void {
  secondaryCache.clear();
  secondaryInflight.clear();
}

function withSecondaryCache<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const cached = secondaryCache.get(key);
  if (cached && cached.expiresAt > now) {
    return Promise.resolve(cached.value as T);
  }
  const pending = secondaryInflight.get(key);
  if (pending) {
    return pending as Promise<T>;
  }
  const work = loader().then((value) => {
    secondaryCache.set(key, { expiresAt: Date.now() + SECONDARY_CACHE_TTL_MS, value });
    return value;
  });
  secondaryInflight.set(key, work);
  work.finally(() => {
    if (secondaryInflight.get(key) === work) {
      secondaryInflight.delete(key);
    }
  });
  return work;
}

export async function fetchPublicTags(): Promise<Tag[]> {
  return withSecondaryCache('tags', async () => {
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
  });
}

export async function fetchPublicAuthors(): Promise<Author[]> {
  return withSecondaryCache('authors', async () => {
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
  });
}

export async function fetchPublicArticleBySlug(
  slug: string
): Promise<{ article: Article | null; redirectedTo?: string }> {
  const cleanSlug = normalizeSlug(slug);
  return withSecondaryCache(`article:${cleanSlug}`, async () => {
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
        select: { fields: [{ fieldPath: 'toSlug' }] },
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
  });
}

export async function fetchPublicSocialPrograms(): Promise<{
  items: SocialProgram[];
  isFallback: boolean;
}> {
  return withSecondaryCache('socialPrograms', async () => {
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
  });
}

export async function fetchPublicSocialActivityBySlug(
  slug: string
): Promise<SocialActivity | null> {
  const cleanSlug = normalizeSlug(slug);
  return withSecondaryCache(`social:${cleanSlug}`, async () => {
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
  });
}

export async function fetchPublicStaffMembers(): Promise<StaffMember[]> {
  return withSecondaryCache('staffMembers', async () => {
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
  });
}

export async function fetchPublicContentPage(slug: string): Promise<ContentPage | null> {
  const cleanSlug = normalizeSlug(slug);
  return withSecondaryCache(`contentPage:${cleanSlug}`, async () => {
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
  });
}

export async function recordPublicArticleView(articleId: string): Promise<void> {
  if (!articleId || articleId.startsWith('art-contoh-')) return;
  try {
    const dateKey = getWibDateKey();
    if (hasViewedArticleToday(articleId, dateKey)) return;
    markArticleViewedToday(articleId, dateKey);
    await fetch('/api/view', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ articleId }),
      keepalive: true,
    });
  } catch {
    // Non-blocking view telemetry
  }
}

