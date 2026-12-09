import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  detectRedirectLoop,
  estimateReadingTimeMinutes,
  extractUsernameDisplay,
  getWibDateKey,
  hasViewedArticleToday,
  isArticleDueForPublish,
  markArticleViewedToday,
  normalizeSlug,
  sanitizeArticleHtml,
  validateArticlePayloadForFirestore,
} from '../lib/editorial';
import {
  DEFAULT_SITE_SETTING,
  INITIAL_AUTHORS,
  INITIAL_CATEGORIES,
  INITIAL_CONTENT_PAGES,
  INITIAL_SOCIAL_PROGRAMS,
  INITIAL_STAFF_MEMBERS,
  INITIAL_TAGS,
  SAMPLE_ARTICLES,
  SAMPLE_SOCIAL_ACTIVITIES,
} from '../lib/seedData';
import type {
  Article,
  ArticleRevision,
  AuditLog,
  Author,
  Category,
  ContactMessage,
  ContentPage,
  MediaItem,
  RedirectRule,
  RoleAssignment,
  SiteSetting,
  SocialActivity,
  SocialProgram,
  StaffMember,
  StaffRole,
  Tag,
} from '../types/editorial';

function toIso(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (typeof value === 'string') return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const fn = (value as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') return fn().toISOString();
  }
  return new Date().toISOString();
}

function toNullableIso(value: unknown): string | null {
  if (!value) return null;
  return toIso(value);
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
    beneficiaryCount:
      typeof data.beneficiaryCount === 'number' ? data.beneficiaryCount : null,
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

export async function recordAuditLog(params: {
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  const id = `log-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      id,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      summary: params.summary.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

export async function fetchSiteSettings(): Promise<SiteSetting> {
  try {
    const snap = await getDoc(doc(db, 'siteSettings', 'global'));
    if (!snap.exists()) return DEFAULT_SITE_SETTING;
    const d = snap.data();
    return {
      id: snap.id,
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

export async function fetchCategories(): Promise<{ items: Category[]; isFallback: boolean }> {
  try {
    const snap = await getDocs(
      query(collection(db, 'categories'), orderBy('menuOrder', 'asc'), limit(100))
    );
    if (snap.empty) {
      return { items: INITIAL_CATEGORIES, isFallback: true };
    }
    const items: Category[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name ?? ''),
        slug: String(data.slug ?? ''),
        description: data.description ? String(data.description) : undefined,
        parentId: data.parentId ? String(data.parentId) : undefined,
        menuOrder: Number(data.menuOrder ?? 0),
        inMoreMenu: Boolean(data.inMoreMenu),
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    });
    return { items, isFallback: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'categories');
  }
}

export async function fetchTags(): Promise<Tag[]> {
  try {
    const snap = await getDocs(query(collection(db, 'tags'), limit(200)));
    if (snap.empty) return INITIAL_TAGS;
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name ?? ''),
        slug: String(data.slug ?? ''),
        description: data.description ? String(data.description) : undefined,
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tags');
  }
}

export async function fetchAuthors(): Promise<Author[]> {
  try {
    const snap = await getDocs(query(collection(db, 'authors'), limit(100)));
    if (snap.empty) return INITIAL_AUTHORS;
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        slug: String(data.slug ?? ''),
        name: String(data.name ?? ''),
        roleTitle: String(data.roleTitle ?? ''),
        bio: data.bio ? String(data.bio) : undefined,
        avatarUrl: data.avatarUrl ? String(data.avatarUrl) : undefined,
        userUid: data.userUid ? String(data.userUid) : undefined,
        active: Boolean(data.active),
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'authors');
  }
}

export async function fetchPublishedArticles(): Promise<{
  items: Article[];
  isFallback: boolean;
}> {
  try {
    const q = query(
      collection(db, 'articles'),
      where('status', '==', 'PUBLISHED'),
      limit(100)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      return { items: [], isFallback: false };
    }
    const items = snap.docs
      .map((d) => mapArticle(d.data(), d.id))
      .filter((a) => !a.deletedAt)
      .sort(
        (a, b) =>
          new Date(b.publishedAt ?? b.createdAt).getTime() -
          new Date(a.publishedAt ?? a.createdAt).getTime()
      );
    return { items, isFallback: items.some((a) => Boolean(a.isSample)) };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'articles');
  }
}

export async function fetchAdminArticles(role: StaffRole, uid: string): Promise<Article[]> {
  try {
    const q =
      role === 'AUTHOR'
        ? query(collection(db, 'articles'), where('authorUid', '==', uid), limit(150))
        : query(collection(db, 'articles'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapArticle(d.data(), d.id))
      .filter((a) => !a.deletedAt)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'articles');
  }
}

export async function resolveRedirectSlug(slug: string): Promise<string | null> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'redirects'),
        where('fromSlug', '==', normalizeSlug(slug)),
        where('active', '==', true),
        limit(1)
      )
    );
    if (snap.empty) return null;
    return String(snap.docs[0].data().toSlug ?? '');
  } catch {
    return null;
  }
}

export async function fetchPublishedArticleBySlug(
  slug: string
): Promise<{ article: Article | null; redirectedTo?: string }> {
  const cleanSlug = normalizeSlug(slug);
  try {
    const snap = await getDocs(
      query(
        collection(db, 'articles'),
        where('slug', '==', cleanSlug),
        where('status', '==', 'PUBLISHED'),
        limit(1)
      )
    );
    if (!snap.empty) {
      const mapped = mapArticle(snap.docs[0].data(), snap.docs[0].id);
      if (!mapped.deletedAt) return { article: mapped };
    }

    const redirectTo = await resolveRedirectSlug(cleanSlug);
    if (redirectTo && redirectTo !== cleanSlug) {
      return { article: null, redirectedTo: redirectTo };
    }

    return { article: null };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `articles/${cleanSlug}`);
  }
}

export async function recordArticleView(articleId: string): Promise<void> {
  if (!articleId || articleId.startsWith('art-contoh-')) return;
  if (typeof navigator !== 'undefined' && /bot|crawl|spider|slurp/i.test(navigator.userAgent)) {
    return;
  }
  const dateKey = getWibDateKey();
  if (hasViewedArticleToday(articleId, dateKey)) {
    return;
  }
  const docId = `${articleId}__${dateKey}`;
  const ref = doc(db, 'articleViewDaily', docId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        tx.set(ref, {
          articleId,
          dateKey,
          count: 1,
          updatedAt: serverTimestamp(),
        });
      } else {
        const current = Number(snap.data().count ?? 0);
        tx.update(ref, {
          count: current + 1,
          updatedAt: serverTimestamp(),
        });
      }
    });
    markArticleViewedToday(articleId, dateKey);
  } catch {
    // Non-blocking telemetry
  }
}

export async function fetchArticleViewTotals(): Promise<Map<string, number>> {
  const totals = new Map<string, number>();
  try {
    const snap = await getDocs(query(collection(db, 'articleViewDaily'), limit(300)));
    for (const d of snap.docs) {
      const data = d.data();
      const articleId = String(data.articleId ?? '');
      const count = Number(data.count ?? 0);
      if (articleId) {
        totals.set(articleId, (totals.get(articleId) ?? 0) + count);
      }
    }
  } catch {
    // Ignore when unpopulated
  }
  return totals;
}

export async function fetchSocialPrograms(): Promise<{
  items: SocialProgram[];
  isFallback: boolean;
}> {
  try {
    const snap = await getDocs(
      query(collection(db, 'socialPrograms'), where('active', '==', true), limit(50))
    );
    if (snap.empty) return { items: INITIAL_SOCIAL_PROGRAMS, isFallback: true };
    return {
      items: snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title ?? ''),
          slug: String(data.slug ?? ''),
          description: String(data.description ?? ''),
          coverImageUrl: data.coverImageUrl ? String(data.coverImageUrl) : undefined,
          coverImageAlt: data.coverImageAlt ? String(data.coverImageAlt) : undefined,
          active: Boolean(data.active),
          createdAt: toIso(data.createdAt),
          updatedAt: toIso(data.updatedAt),
        };
      }),
      isFallback: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'socialPrograms');
  }
}

export async function fetchPublishedSocialActivities(): Promise<{
  items: SocialActivity[];
  isFallback: boolean;
}> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'socialActivities'),
        where('status', '==', 'PUBLISHED'),
        where('publicationConsentConfirmed', '==', true),
        limit(100)
      )
    );
    if (snap.empty) return { items: [], isFallback: false };
    const items = snap.docs
      .map((d) => mapSocialActivity(d.data(), d.id))
      .filter((a) => !a.deletedAt)
      .sort((a, b) => b.activityDate.localeCompare(a.activityDate));
    return { items, isFallback: items.some((a) => Boolean(a.isSample)) };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'socialActivities');
  }
}

export async function fetchAdminSocialActivities(): Promise<SocialActivity[]> {
  try {
    const snap = await getDocs(query(collection(db, 'socialActivities'), limit(150)));
    return snap.docs
      .map((d) => mapSocialActivity(d.data(), d.id))
      .filter((a) => !a.deletedAt)
      .sort((a, b) => b.activityDate.localeCompare(a.activityDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'socialActivities');
  }
}

export async function fetchSocialActivityBySlug(
  slug: string
): Promise<SocialActivity | null> {
  const cleanSlug = normalizeSlug(slug);
  try {
    const snap = await getDocs(
      query(
        collection(db, 'socialActivities'),
        where('slug', '==', cleanSlug),
        where('status', '==', 'PUBLISHED'),
        where('publicationConsentConfirmed', '==', true),
        limit(1)
      )
    );
    if (!snap.empty) {
      const mapped = mapSocialActivity(snap.docs[0].data(), snap.docs[0].id);
      return mapped.deletedAt ? null : mapped;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `socialActivities/${cleanSlug}`);
  }
}

export async function fetchStaffMembers(includeInactive = false): Promise<StaffMember[]> {
  try {
    const q = includeInactive
      ? query(collection(db, 'staffMembers'), orderBy('orderIndex', 'asc'), limit(100))
      : query(
          collection(db, 'staffMembers'),
          where('active', '==', true),
          limit(100)
        );
    const snap = await getDocs(q);
    if (snap.empty && !includeInactive) return INITIAL_STAFF_MEMBERS;
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name ?? ''),
          roleTitle: String(data.roleTitle ?? ''),
          division: String(data.division ?? ''),
          orderIndex: Number(data.orderIndex ?? 0),
          active: Boolean(data.active),
          updatedAt: toIso(data.updatedAt),
        };
      })
      .sort((a, b) => a.orderIndex - b.orderIndex);
  } catch {
    return INITIAL_STAFF_MEMBERS;
  }
}

export async function fetchContentPage(slug: string): Promise<ContentPage | null> {
  const cleanSlug = normalizeSlug(slug);
  try {
    const snap = await getDoc(doc(db, 'contentPages', cleanSlug));
    if (snap.exists()) {
      const d = snap.data();
      return {
        slug: snap.id,
        title: String(d.title ?? ''),
        subtitle: d.subtitle ? String(d.subtitle) : undefined,
        contentHtml: String(d.contentHtml ?? ''),
        seoTitle: d.seoTitle ? String(d.seoTitle) : undefined,
        seoDescription: d.seoDescription ? String(d.seoDescription) : undefined,
        updatedByUid: d.updatedByUid ? String(d.updatedByUid) : undefined,
        updatedAt: toIso(d.updatedAt),
      };
    }
    return INITIAL_CONTENT_PAGES.find((p) => p.slug === cleanSlug) ?? null;
  } catch {
    return INITIAL_CONTENT_PAGES.find((p) => p.slug === cleanSlug) ?? null;
  }
}

export async function fetchAllContentPages(): Promise<ContentPage[]> {
  try {
    const snap = await getDocs(query(collection(db, 'contentPages'), limit(50)));
    if (snap.empty) return INITIAL_CONTENT_PAGES;
    const bySlug = new Map<string, ContentPage>();
    for (const p of INITIAL_CONTENT_PAGES) bySlug.set(p.slug, p);
    for (const d of snap.docs) {
      const data = d.data();
      bySlug.set(d.id, {
        slug: d.id,
        title: String(data.title ?? ''),
        subtitle: data.subtitle ? String(data.subtitle) : undefined,
        contentHtml: String(data.contentHtml ?? ''),
        seoTitle: data.seoTitle ? String(data.seoTitle) : undefined,
        seoDescription: data.seoDescription ? String(data.seoDescription) : undefined,
        updatedByUid: data.updatedByUid ? String(data.updatedByUid) : undefined,
        updatedAt: toIso(data.updatedAt),
      });
    }
    return Array.from(bySlug.values());
  } catch {
    return INITIAL_CONTENT_PAGES;
  }
}

export async function saveArticle(params: {
  articleId?: string;
  input: {
    title: string;
    slug: string;
    subtitle?: string;
    excerpt: string;
    contentHtml: string;
    contentJson?: string;
    categoryId: string;
    categorySlug: string;
    categoryName: string;
    tagSlugs: string[];
    tagNames: string[];
    authorId: string;
    authorUid: string;
    authorName: string;
    authorSlug: string;
    featuredImageUrl?: string;
    featuredImageAlt?: string;
    featuredImageCaption?: string;
    sourceAttribution?: string;
    seoTitle?: string;
    seoDescription?: string;
    focusKeyword?: string;
    canonicalUrl?: string;
    ogImageUrl?: string;
    contentOrigin: Article['contentOrigin'];
    status: Article['status'];
    isBreaking: boolean;
    breakingUntil?: string | null;
    isFeatured: boolean;
    isHeadline: boolean;
    scheduledAt?: string | null;
  };
  actor: { uid: string; email: string; role: StaffRole; displayName: string };
  revisionSummary?: string;
}): Promise<string> {
  const id = params.articleId || `art-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const cleanSlug = normalizeSlug(params.input.slug || params.input.title)
    .slice(0, 180)
    .replace(/-+$/g, '');
  const cleanHtml = sanitizeArticleHtml(params.input.contentHtml);
  const safeContentJson =
    params.input.contentJson && params.input.contentJson.length <= 250000
      ? params.input.contentJson
      : null;
  const readingTimeMinutes = Math.min(180, Math.max(1, estimateReadingTimeMinutes(cleanHtml)));
  const safeEditorName =
    (params.actor.displayName || params.actor.email || 'Editor').trim().slice(0, 120) || 'Editor';

  const trimmedTitle = params.input.title.trim();
  const trimmedSubtitle = params.input.subtitle?.trim() || null;
  const trimmedExcerpt = params.input.excerpt.trim();
  const trimmedFeaturedImageUrl = params.input.featuredImageUrl?.trim() || null;
  const trimmedFeaturedImageAlt = params.input.featuredImageAlt?.trim() || null;
  const trimmedFeaturedImageCaption = params.input.featuredImageCaption?.trim() || null;
  const trimmedSourceAttribution = params.input.sourceAttribution?.trim() || null;
  const trimmedSeoTitle = params.input.seoTitle?.trim() || null;
  const trimmedSeoDescription = params.input.seoDescription?.trim() || null;
  const trimmedFocusKeyword = params.input.focusKeyword?.trim() || null;
  const trimmedCanonicalUrl = params.input.canonicalUrl?.trim() || null;
  const trimmedOgImageUrl = params.input.ogImageUrl?.trim() || null;
  const boundedTagSlugs = params.input.tagSlugs.slice(0, 15);
  const boundedTagNames = params.input.tagNames.slice(0, 15);

  const preflightError = validateArticlePayloadForFirestore({
    id,
    title: trimmedTitle,
    slug: cleanSlug,
    subtitle: trimmedSubtitle,
    excerpt: trimmedExcerpt,
    contentHtml: cleanHtml,
    contentJson: safeContentJson,
    categoryId: params.input.categoryId,
    categorySlug: params.input.categorySlug,
    categoryName: params.input.categoryName,
    tagSlugs: boundedTagSlugs,
    tagNames: boundedTagNames,
    authorId: params.input.authorId,
    authorUid: params.input.authorUid,
    authorName: params.input.authorName,
    authorSlug: params.input.authorSlug,
    featuredImageUrl: trimmedFeaturedImageUrl,
    featuredImageAlt: trimmedFeaturedImageAlt,
    featuredImageCaption: trimmedFeaturedImageCaption,
    sourceAttribution: trimmedSourceAttribution,
    seoTitle: trimmedSeoTitle,
    seoDescription: trimmedSeoDescription,
    focusKeyword: trimmedFocusKeyword,
    canonicalUrl: trimmedCanonicalUrl,
    ogImageUrl: trimmedOgImageUrl,
    readingTimeMinutes,
  });
  if (preflightError) {
    throw new Error(preflightError);
  }

  const safeBreakingUntil =
    params.input.breakingUntil && Number.isFinite(Date.parse(params.input.breakingUntil))
      ? Timestamp.fromDate(new Date(params.input.breakingUntil))
      : null;
  const safeScheduledAt =
    params.input.scheduledAt && Number.isFinite(Date.parse(params.input.scheduledAt))
      ? Timestamp.fromDate(new Date(params.input.scheduledAt))
      : null;

  let existingRedirects: Array<{ fromSlug: string; toSlug: string; active: boolean }> = [];
  if (params.articleId) {
    try {
      const existingRedirectsSnap = await getDocs(query(collection(db, 'redirects'), limit(200)));
      existingRedirects = existingRedirectsSnap.docs.map((d) => ({
        fromSlug: String(d.data().fromSlug ?? ''),
        toSlug: String(d.data().toSlug ?? ''),
        active: Boolean(d.data().active),
      }));
    } catch {
      existingRedirects = [];
    }
  }

  let op = 'init';
  let prevPublishedSlug: string | null = null;
  try {
    const articleRef = doc(db, 'articles', id);
    const editableFields = {
      title: trimmedTitle,
      slug: cleanSlug,
      subtitle: trimmedSubtitle,
      excerpt: trimmedExcerpt,
      contentHtml: cleanHtml,
      contentJson: safeContentJson,
      categoryId: params.input.categoryId,
      categorySlug: params.input.categorySlug,
      categoryName: params.input.categoryName,
      tagSlugs: boundedTagSlugs,
      tagNames: boundedTagNames,
      authorId: params.input.authorId,
      authorName: params.input.authorName,
      authorSlug: params.input.authorSlug,
      featuredImageUrl: trimmedFeaturedImageUrl,
      featuredImageAlt: trimmedFeaturedImageAlt,
      featuredImageCaption: trimmedFeaturedImageCaption,
      sourceAttribution: trimmedSourceAttribution,
      seoTitle: trimmedSeoTitle,
      seoDescription: trimmedSeoDescription,
      focusKeyword: trimmedFocusKeyword,
      canonicalUrl: trimmedCanonicalUrl,
      ogImageUrl: trimmedOgImageUrl,
      contentOrigin: params.input.contentOrigin,
      status: params.input.status,
      isBreaking: params.input.isBreaking,
      breakingUntil: safeBreakingUntil,
      isFeatured: params.input.isFeatured,
      isHeadline: params.input.isHeadline,
      isSample: false,
      readingTimeMinutes,
      scheduledAt: safeScheduledAt,
      deletedAt: null,
    };

    if (!params.articleId) {
      op = 'setDoc-create';
      const publishedAtValue =
        params.input.status === 'PUBLISHED' ? serverTimestamp() : null;
      await setDoc(articleRef, {
        id,
        ...editableFields,
        authorUid: params.input.authorUid,
        publishedAt: publishedAtValue,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      op = 'getDoc-existing';
      const prevSnap = await getDoc(articleRef);
      const prevData = prevSnap.exists() ? prevSnap.data() : null;

      if (prevData) {
        if (
          prevData.status === 'PUBLISHED' &&
          prevData.slug &&
          String(prevData.slug) !== cleanSlug
        ) {
          prevPublishedSlug = String(prevData.slug);
        }

        const publishedAtValue =
          params.input.status === 'PUBLISHED'
            ? prevData.publishedAt || serverTimestamp()
            : prevData.publishedAt || null;

        op = 'updateDoc';
        await updateDoc(articleRef, {
          ...editableFields,
          authorUid: prevData.authorUid
            ? String(prevData.authorUid)
            : params.input.authorUid,
          publishedAt: publishedAtValue,
          updatedAt: serverTimestamp(),
        });
      } else {
        op = 'setDoc-fallback';
        const publishedAtValue =
          params.input.status === 'PUBLISHED' ? serverTimestamp() : null;
        await setDoc(articleRef, {
          id,
          ...editableFields,
          authorUid: params.input.authorUid,
          publishedAt: publishedAtValue,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    const diag = `[op=${op}, id=${id}, slugLen=${cleanSlug.length}, titleLen=${trimmedTitle.length}, excerptLen=${trimmedExcerpt.length}, htmlLen=${cleanHtml.length}, jsonLen=${safeContentJson?.length ?? 0}, imgLen=${trimmedFeaturedImageUrl?.length ?? 0}, altLen=${trimmedFeaturedImageAlt?.length ?? 0}, captionLen=${trimmedFeaturedImageCaption?.length ?? 0}, sourceLen=${trimmedSourceAttribution?.length ?? 0}, seoLen=${trimmedSeoTitle?.length ?? 0}/${trimmedSeoDescription?.length ?? 0}/${trimmedFocusKeyword?.length ?? 0}/${trimmedCanonicalUrl?.length ?? 0}, catId=${params.input.categoryId}, catSlug=${params.input.categorySlug}, authId=${params.input.authorId}, authUid=${params.input.authorUid}, authSlug=${params.input.authorSlug}, tags=${boundedTagSlugs.length}, breaking=${Boolean(safeBreakingUntil)}, sched=${Boolean(safeScheduledAt)}, status=${params.input.status}]`;
    handleFirestoreError(new Error(`${rawMsg} ${diag}`), OperationType.WRITE, `articles/${id}`);
  }

  if (prevPublishedSlug && !detectRedirectLoop(existingRedirects, prevPublishedSlug, cleanSlug)) {
    const redirId = `red-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'redirects', redirId), {
        id: redirId,
        fromSlug: prevPublishedSlug,
        toSlug: cleanSlug,
        statusCode: 301,
        active: true,
        createdAt: serverTimestamp(),
      });
    } catch (redirError) {
      console.warn(`Redirect rule write skipped (${redirId}):`, redirError);
    }
  }

  const revId = `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'articles', id, 'revisions', revId), {
      id: revId,
      articleId: id,
      title: trimmedTitle,
      excerpt: trimmedExcerpt,
      contentHtml: cleanHtml,
      editorUid: params.actor.uid,
      editorName: safeEditorName,
      summary: params.revisionSummary || (params.articleId ? 'Pembaruan artikel' : 'Pembuatan artikel'),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn(`Article revision write skipped (${id}/${revId}):`, error);
  }

  await recordAuditLog({
    actorUid: params.actor.uid,
    actorEmail: params.actor.email,
    actorRole: params.actor.role,
    action: params.articleId ? 'ARTICLE_UPDATE' : 'ARTICLE_CREATE',
    targetType: 'article',
    targetId: id,
    summary: `${params.input.status}: ${params.input.title.slice(0, 120)}`,
  });

  return id;
}

export async function softDeleteArticle(
  article: Article,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'articles', article.id), {
      deletedAt: serverTimestamp(),
      status: 'ARCHIVED',
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'ARTICLE_DELETE',
      targetType: 'article',
      targetId: article.id,
      summary: `Hapus (soft delete) artikel: ${article.title}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `articles/${article.id}`);
  }
}

export async function publishDueScheduledArticles(
  actor: { uid: string; email: string; role: StaffRole }
): Promise<{ publishedCount: number; publishedIds: string[] }> {
  try {
    const snap = await getDocs(
      query(collection(db, 'articles'), where('status', '==', 'SCHEDULED'), limit(50))
    );
    const dueDocs = snap.docs.filter((d) => {
      const data = d.data();
      return isArticleDueForPublish({
        status: String(data.status ?? ''),
        scheduledAt: toNullableIso(data.scheduledAt),
        deletedAt: toNullableIso(data.deletedAt),
      });
    });

    if (dueDocs.length === 0) {
      return { publishedCount: 0, publishedIds: [] };
    }

    const batch = writeBatch(db);
    const publishedIds: string[] = [];
    for (const d of dueDocs) {
      const data = d.data();
      batch.update(doc(db, 'articles', d.id), {
        status: 'PUBLISHED',
        publishedAt: data.publishedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      publishedIds.push(d.id);
    }
    await batch.commit();

    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CRON_PUBLISH_SCHEDULED',
      targetType: 'article',
      targetId: publishedIds[0],
      summary: `Menerbitkan ${publishedIds.length} artikel terjadwal yang telah jatuh tempo`,
    });

    return { publishedCount: publishedIds.length, publishedIds };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'articles/scheduled');
  }
}

export async function fetchArticleRevisions(articleId: string): Promise<ArticleRevision[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'articles', articleId, 'revisions'),
        orderBy('createdAt', 'desc'),
        limit(30)
      )
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        articleId: String(data.articleId ?? articleId),
        title: String(data.title ?? ''),
        excerpt: data.excerpt ? String(data.excerpt) : undefined,
        contentHtml: String(data.contentHtml ?? ''),
        editorUid: String(data.editorUid ?? ''),
        editorName: String(data.editorName ?? ''),
        summary: data.summary ? String(data.summary) : undefined,
        createdAt: toIso(data.createdAt),
      };
    });
  } catch {
    return [];
  }
}

export async function saveCategory(
  category: Omit<Category, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const ref = doc(db, 'categories', category.id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      id: category.id,
      name: category.name.trim(),
      slug: normalizeSlug(category.slug),
      description: category.description?.trim() || null,
      parentId: category.parentId || null,
      menuOrder: category.menuOrder,
      inMoreMenu: category.inMoreMenu,
      createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: isNew ? 'CATEGORY_CREATE' : 'CATEGORY_UPDATE',
      targetType: 'category',
      targetId: category.id,
      summary: `Kategori: ${category.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `categories/${category.id}`);
  }
}

export async function deleteCategoryWithReassignment(
  categoryId: string,
  targetCategory: Category | null,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const affectedSnap = await getDocs(
      query(collection(db, 'articles'), where('categoryId', '==', categoryId), limit(100))
    );
    if (!affectedSnap.empty && !targetCategory) {
      throw new Error(
        'Kategori masih digunakan oleh artikel. Pilih kategori tujuan pemindahan terlebih dahulu.'
      );
    }

    const batch = writeBatch(db);
    for (const artDoc of affectedSnap.docs) {
      if (targetCategory) {
        batch.update(artDoc.ref, {
          categoryId: targetCategory.id,
          categorySlug: targetCategory.slug,
          categoryName: targetCategory.name,
          updatedAt: serverTimestamp(),
        });
      }
    }
    batch.delete(doc(db, 'categories', categoryId));
    await batch.commit();

    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CATEGORY_DELETE',
      targetType: 'category',
      targetId: categoryId,
      summary: targetCategory
        ? `Hapus kategori ${categoryId} & pindahkan ${affectedSnap.size} artikel ke ${targetCategory.name}`
        : `Hapus kategori ${categoryId}`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Kategori masih digunakan')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, `categories/${categoryId}`);
  }
}

export async function saveTag(
  tag: Omit<Tag, 'createdAt' | 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const ref = doc(db, 'tags', tag.id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      id: tag.id,
      name: tag.name.trim(),
      slug: normalizeSlug(tag.slug),
      description: tag.description?.trim() || null,
      createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'TAG_SAVE',
      targetType: 'tag',
      targetId: tag.id,
      summary: `Tag: ${tag.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tags/${tag.id}`);
  }
}

export async function deleteTagById(
  tagId: string,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const tagRef = doc(db, 'tags', tagId);
    const tagSnap = await getDoc(tagRef);
    const tagSlug = tagSnap.exists() ? String(tagSnap.data()?.slug ?? '') : '';
    if (tagSlug) {
      const usedSnap = await getDocs(
        query(collection(db, 'articles'), where('tagSlugs', 'array-contains', tagSlug), limit(25))
      );
      const hasActiveUsage = usedSnap.docs.some((d) => !d.data().deletedAt);
      if (hasActiveUsage) {
        throw new Error(
          'Tag masih digunakan oleh artikel aktif. Lepaskan tag dari artikel terkait terlebih dahulu.'
        );
      }
    }

    await deleteDoc(tagRef);
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'TAG_DELETE',
      targetType: 'tag',
      targetId: tagId,
      summary: `Hapus tag ${tagId}`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('masih digunakan')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, `tags/${tagId}`);
  }
}

export async function saveSocialProgram(
  program: Omit<SocialProgram, 'createdAt' | 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const ref = doc(db, 'socialPrograms', program.id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      id: program.id,
      title: program.title.trim(),
      slug: normalizeSlug(program.slug),
      description: program.description.trim(),
      coverImageUrl: program.coverImageUrl?.trim() || null,
      coverImageAlt: program.coverImageAlt?.trim() || null,
      active: program.active,
      createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'SOCIAL_PROGRAM_SAVE',
      targetType: 'socialProgram',
      targetId: program.id,
      summary: `Program Sosial: ${program.title}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `socialPrograms/${program.id}`);
  }
}

export async function saveSocialActivity(
  activity: Omit<SocialActivity, 'createdAt' | 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  if (activity.status === 'PUBLISHED' && !activity.publicationConsentConfirmed) {
    throw new Error(
      'Persetujuan publikasi terdokumentasi wajib dicentang sebelum menerbitkan kegiatan sosial.'
    );
  }
  try {
    const ref = doc(db, 'socialActivities', activity.id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      id: activity.id,
      programId: activity.programId,
      programTitle: activity.programTitle,
      title: activity.title.trim(),
      slug: normalizeSlug(activity.slug),
      assistanceType: activity.assistanceType.trim(),
      activityDate: activity.activityDate,
      region: activity.region.trim(),
      descriptionHtml: sanitizeArticleHtml(activity.descriptionHtml),
      reportSummary: activity.reportSummary?.trim() || null,
      reportPdfUrl: activity.reportPdfUrl?.trim() || null,
      beneficiaryCount:
        typeof activity.beneficiaryCount === 'number' ? activity.beneficiaryCount : null,
      beneficiaryVerified: activity.beneficiaryVerified,
      publicationConsentConfirmed: activity.publicationConsentConfirmed,
      coverImageUrl: activity.coverImageUrl?.trim() || null,
      coverImageAlt: activity.coverImageAlt?.trim() || null,
      status: activity.status,
      isSample: false,
      deletedAt: null,
      createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'SOCIAL_ACTIVITY_SAVE',
      targetType: 'socialActivity',
      targetId: activity.id,
      summary: `${activity.status}: ${activity.title}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `socialActivities/${activity.id}`);
  }
}

export async function deleteSocialProgram(
  programId: string,
  title: string,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const usedSnap = await getDocs(
      query(collection(db, 'socialActivities'), where('programId', '==', programId), limit(25))
    );
    const hasActiveUsage = usedSnap.docs.some((d) => !d.data().deletedAt);
    if (hasActiveUsage) {
      throw new Error(
        'Program sosial masih digunakan oleh kegiatan sosial aktif. Hapus atau pindahkan kegiatan terkait terlebih dahulu.'
      );
    }

    await deleteDoc(doc(db, 'socialPrograms', programId));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'SOCIAL_PROGRAM_DELETE',
      targetType: 'socialProgram',
      targetId: programId,
      summary: `Hapus program sosial: ${title}`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('masih digunakan')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, `socialPrograms/${programId}`);
  }
}

export async function softDeleteSocialActivity(
  activity: SocialActivity,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'socialActivities', activity.id), {
      deletedAt: serverTimestamp(),
      status: 'ARCHIVED',
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'SOCIAL_ACTIVITY_DELETE',
      targetType: 'socialActivity',
      targetId: activity.id,
      summary: `Arsipkan/hapus kegiatan sosial: ${activity.title}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `socialActivities/${activity.id}`);
  }
}

export async function fetchMediaLibrary(): Promise<MediaItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'media'), orderBy('createdAt', 'desc'), limit(150))
    );
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          filename: String(data.filename ?? ''),
          url: String(data.url ?? ''),
          mimeType: data.mimeType as MediaItem['mimeType'],
          sizeBytes: Number(data.sizeBytes ?? 0),
          width: typeof data.width === 'number' ? data.width : undefined,
          height: typeof data.height === 'number' ? data.height : undefined,
          altText: String(data.altText ?? ''),
          caption: data.caption ? String(data.caption) : undefined,
          uploadedByUid: String(data.uploadedByUid ?? ''),
          deletedAt: toNullableIso(data.deletedAt),
          createdAt: toIso(data.createdAt),
        };
      })
      .filter((m) => !m.deletedAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'media');
  }
}

export async function saveMediaItem(
  item: Omit<MediaItem, 'createdAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    await setDoc(doc(db, 'media', item.id), {
      id: item.id,
      filename: item.filename,
      url: item.url,
      mimeType: item.mimeType,
      sizeBytes: item.sizeBytes,
      width: item.width ?? 0,
      height: item.height ?? 0,
      altText: item.altText.trim(),
      caption: item.caption?.trim() || null,
      uploadedByUid: actor.uid,
      deletedAt: null,
      createdAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'MEDIA_UPLOAD',
      targetType: 'media',
      targetId: item.id,
      summary: `Unggah media: ${item.filename}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `media/${item.id}`);
  }
}

export async function updateMediaMetadata(
  itemId: string,
  input: { altText: string; caption?: string },
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  const cleanAlt = input.altText.trim();
  const cleanCaption = input.caption?.trim() || null;
  if (!cleanAlt || cleanAlt.length > 250) {
    throw new Error('Alt text wajib diisi (1–250 karakter).');
  }
  if (cleanCaption && cleanCaption.length > 300) {
    throw new Error('Caption foto maksimal 300 karakter.');
  }
  try {
    await updateDoc(doc(db, 'media', itemId), {
      altText: cleanAlt,
      caption: cleanCaption,
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'MEDIA_METADATA_UPDATE',
      targetType: 'media',
      targetId: itemId,
      summary: `Perbarui metadata media ${itemId}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `media/${itemId}`);
  }
}

export async function deleteMediaItem(
  item: MediaItem,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    if (item.url.startsWith('https://res.cloudinary.com/') && auth.currentUser) {
      try {
        const token = await auth.currentUser.getIdToken();
        await fetch('/api/validate-media', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action: 'destroy', url: item.url }),
        });
      } catch {
        // Non-blocking remote cleanup; proceed with Firestore media catalog delete
      }
    }
    await deleteDoc(doc(db, 'media', item.id));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'MEDIA_DELETE',
      targetType: 'media',
      targetId: item.id,
      summary: `Hapus media: ${item.filename}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `media/${item.id}`);
  }
}

export async function saveContentPage(
  page: Omit<ContentPage, 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    await setDoc(doc(db, 'contentPages', page.slug), {
      slug: page.slug,
      title: page.title.trim(),
      subtitle: page.subtitle?.trim() || null,
      contentHtml: sanitizeArticleHtml(page.contentHtml),
      seoTitle: page.seoTitle?.trim() || null,
      seoDescription: page.seoDescription?.trim() || null,
      updatedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PAGE_UPDATE',
      targetType: 'contentPage',
      targetId: page.slug,
      summary: `Perbarui halaman: ${page.title}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `contentPages/${page.slug}`);
  }
}

export async function saveStaffMember(
  member: Omit<StaffMember, 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    await setDoc(doc(db, 'staffMembers', member.id), {
      ...member,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'STAFF_SAVE',
      targetType: 'staffMember',
      targetId: member.id,
      summary: `Redaksi: ${member.name} (${member.roleTitle})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `staffMembers/${member.id}`);
  }
}

export async function deleteStaffMember(
  id: string,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staffMembers', id));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'STAFF_DELETE',
      targetType: 'staffMember',
      targetId: id,
      summary: `Hapus personel redaksi ${id}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `staffMembers/${id}`);
  }
}

export async function saveAuthor(
  author: Omit<Author, 'createdAt' | 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const ref = doc(db, 'authors', author.id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      id: author.id,
      slug: normalizeSlug(author.slug),
      name: author.name.trim(),
      roleTitle: author.roleTitle.trim(),
      bio: author.bio?.trim() || null,
      avatarUrl: author.avatarUrl?.trim() || null,
      userUid: author.userUid?.trim() || null,
      active: author.active,
      createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'AUTHOR_SAVE',
      targetType: 'author',
      targetId: author.id,
      summary: `Penulis: ${author.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `authors/${author.id}`);
  }
}

export async function deleteAuthor(
  authorId: string,
  name: string,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    const usedSnap = await getDocs(
      query(collection(db, 'articles'), where('authorId', '==', authorId), limit(25))
    );
    const hasActiveUsage = usedSnap.docs.some((d) => !d.data().deletedAt);
    if (hasActiveUsage) {
      throw new Error(
        'Penulis masih digunakan oleh artikel aktif. Pindahkan penulis pada artikel terkait terlebih dahulu.'
      );
    }

    await deleteDoc(doc(db, 'authors', authorId));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'AUTHOR_DELETE',
      targetType: 'author',
      targetId: authorId,
      summary: `Hapus penulis: ${name}`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('masih digunakan')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, `authors/${authorId}`);
  }
}

export async function saveSiteSettings(
  setting: Omit<SiteSetting, 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    await setDoc(doc(db, 'siteSettings', 'global'), {
      id: 'global',
      siteName: setting.siteName.trim(),
      tagline: setting.tagline.trim(),
      description: setting.description.trim(),
      organizationName: setting.organizationName?.trim() || null,
      contactAddress: setting.contactAddress?.trim() || null,
      contactPhone: setting.contactPhone?.trim() || null,
      copyrightText: setting.copyrightText.trim(),
      breakingBannerEnabled: setting.breakingBannerEnabled,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'SETTINGS_UPDATE',
      targetType: 'siteSettings',
      targetId: 'global',
      summary: 'Pembaruan pengaturan global portal',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'siteSettings/global');
  }
}

export async function fetchRedirects(): Promise<RedirectRule[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'redirects'), orderBy('createdAt', 'desc'), limit(200))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        fromSlug: String(data.fromSlug ?? ''),
        toSlug: String(data.toSlug ?? ''),
        statusCode: Number(data.statusCode ?? 301),
        active: Boolean(data.active),
        createdAt: toIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'redirects');
  }
}

export async function saveRedirectRule(
  fromSlug: string,
  toSlug: string,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  const existing = await fetchRedirects();
  if (detectRedirectLoop(existing, fromSlug, toSlug)) {
    throw new Error('Aturan redirect ditolak karena berpotensi menimbulkan loop.');
  }
  const id = `red-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'redirects', id), {
      id,
      fromSlug: normalizeSlug(fromSlug),
      toSlug: normalizeSlug(toSlug),
      statusCode: 301,
      active: true,
      createdAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'REDIRECT_CREATE',
      targetType: 'redirect',
      targetId: id,
      summary: `301: /${normalizeSlug(fromSlug)} -> /${normalizeSlug(toSlug)}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `redirects/${id}`);
  }
}

export async function deleteRedirectRule(
  id: string,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'redirects', id));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'REDIRECT_DELETE',
      targetType: 'redirect',
      targetId: id,
      summary: `Hapus redirect ${id}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `redirects/${id}`);
  }
}

export async function fetchBootstrapStatus(): Promise<{
  claimed: boolean;
  ownerUid?: string;
}> {
  try {
    if (auth.currentUser) {
      const privSnap = await getDoc(doc(db, 'system', 'bootstrap'));
      if (privSnap.exists()) {
        const data = privSnap.data();
        return {
          claimed: Boolean(data.claimed),
          ownerUid: data.ownerUid ? String(data.ownerUid) : undefined,
        };
      }
    }
  } catch {
    // Fall through to public flag / API check
  }

  try {
    const pubSnap = await getDoc(doc(db, 'system', 'bootstrapPublic'));
    if (pubSnap.exists() && pubSnap.data().claimed === true) {
      return { claimed: true };
    }
  } catch {
    // Fall through to server endpoint
  }

  try {
    const res = await fetch('/api/auth/setup-status');
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const payload = (await res.json()) as { bootstrapClaimed?: boolean };
      if (payload.bootstrapClaimed === true) {
        return { claimed: true };
      }
    }
  } catch {
    // Ignore
  }

  return { claimed: false };
}

export async function ensureBootstrapPublicClaimed(): Promise<void> {
  try {
    const pubRef = doc(db, 'system', 'bootstrapPublic');
    const pubSnap = await getDoc(pubRef);
    if (!pubSnap.exists()) {
      await setDoc(pubRef, {
        claimed: true,
        createdAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking backfill for pre-existing databases
  }
}

export async function claimSuperAdminBootstrap(params: {
  uid: string;
  email: string;
  username: string;
  displayName: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'system', 'bootstrap'), {
      claimed: true,
      ownerUid: params.uid,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'system', 'bootstrapPublic'), {
      claimed: true,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'roles', params.uid), {
      uid: params.uid,
      email: params.email.trim().toLowerCase(),
      username: params.username.trim().toLowerCase(),
      displayName: params.displayName.trim(),
      role: 'SUPER_ADMIN',
      active: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await recordAuditLog({
      actorUid: params.uid,
      actorEmail: params.email.trim().toLowerCase(),
      actorRole: 'SUPER_ADMIN',
      action: 'SUPER_ADMIN_BOOTSTRAP',
      targetType: 'system',
      targetId: params.uid,
      summary: `Aktivasi Super Admin pertama (${params.username})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'system/bootstrap');
  }
}

export async function fetchRoleAssignments(): Promise<RoleAssignment[]> {
  try {
    const snap = await getDocs(query(collection(db, 'roles'), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data();
      const email = String(data.email ?? '');
      return {
        uid: d.id,
        email,
        username: data.username
          ? String(data.username)
          : extractUsernameDisplay(email),
        displayName: String(data.displayName ?? ''),
        role: data.role as StaffRole,
        active: Boolean(data.active),
        updatedAt: toIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'roles');
  }
}

export async function saveRoleAssignment(
  assignment: Omit<RoleAssignment, 'updatedAt'>,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  const cleanEmail = assignment.email.trim().toLowerCase();
  const cleanUsername = (
    assignment.username?.trim() || extractUsernameDisplay(cleanEmail)
  ).toLowerCase();
  try {
    await setDoc(doc(db, 'roles', assignment.uid), {
      uid: assignment.uid,
      email: cleanEmail,
      username: cleanUsername,
      displayName: assignment.displayName.trim(),
      role: assignment.role,
      active: assignment.active,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'ROLE_ASSIGN',
      targetType: 'role',
      targetId: assignment.uid,
      summary: `Tetapkan peran ${assignment.role} (${assignment.active ? 'Aktif' : 'Nonaktif'}) untuk ${cleanUsername}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `roles/${assignment.uid}`);
  }
}

export async function deleteRoleAssignment(
  targetUid: string,
  displayName: string,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<void> {
  if (actor.role !== 'SUPER_ADMIN') {
    throw new Error('Hanya Super Admin yang dapat menghapus akses pengguna.');
  }
  if (targetUid === actor.uid) {
    throw new Error('Anda tidak dapat menghapus akses akun Anda sendiri.');
  }
  try {
    await deleteDoc(doc(db, 'roles', targetUid));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'ROLE_DELETE',
      targetType: 'role',
      targetId: targetUid,
      summary: `Hapus akses pengguna: ${displayName}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `roles/${targetUid}`);
  }
}

export async function fetchAuditLogs(): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        actorUid: String(data.actorUid ?? ''),
        actorEmail: String(data.actorEmail ?? ''),
        actorRole: String(data.actorRole ?? ''),
        action: String(data.action ?? ''),
        targetType: String(data.targetType ?? ''),
        targetId: String(data.targetId ?? ''),
        summary: String(data.summary ?? ''),
        createdAt: toIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'auditLogs');
  }
}

export async function submitContactMessage(input: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<void> {
  const id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'contactMessages', id), {
      id,
      name: input.name.trim(),
      email: input.email.trim(),
      subject: input.subject.trim(),
      message: input.message.trim(),
      status: 'NEW',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `contactMessages/${id}`);
  }
}

export async function fetchContactMessages(): Promise<ContactMessage[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'contactMessages'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name ?? ''),
        email: String(data.email ?? ''),
        subject: String(data.subject ?? ''),
        message: String(data.message ?? ''),
        status: (data.status as ContactMessage['status']) ?? 'NEW',
        createdAt: toIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'contactMessages');
  }
}

export async function updateContactMessageStatus(
  id: string,
  status: ContactMessage['status']
): Promise<void> {
  try {
    await updateDoc(doc(db, 'contactMessages', id), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `contactMessages/${id}`);
  }
}

export async function seedInitialDatabase(
  includeDevSamples: boolean,
  actor: { uid: string; email: string; role: StaffRole }
): Promise<{ seededCount: number }> {
  const batch = writeBatch(db);
  let count = 0;

  for (const cat of INITIAL_CATEGORIES) {
    batch.set(doc(db, 'categories', cat.id), {
      id: cat.id,
      name: cat.name,
      slug: cat.slug,
      description: cat.description ?? null,
      parentId: null,
      menuOrder: cat.menuOrder,
      inMoreMenu: cat.inMoreMenu,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  for (const tag of INITIAL_TAGS) {
    batch.set(doc(db, 'tags', tag.id), {
      id: tag.id,
      name: tag.name,
      slug: tag.slug,
      description: tag.description ?? null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  for (const authItem of INITIAL_AUTHORS) {
    batch.set(doc(db, 'authors', authItem.id), {
      id: authItem.id,
      slug: authItem.slug,
      name: authItem.name,
      roleTitle: authItem.roleTitle,
      bio: authItem.bio ?? null,
      userUid: actor.uid,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  for (const page of INITIAL_CONTENT_PAGES) {
    batch.set(doc(db, 'contentPages', page.slug), {
      slug: page.slug,
      title: page.title,
      subtitle: page.subtitle ?? null,
      contentHtml: page.contentHtml,
      seoTitle: page.seoTitle ?? null,
      seoDescription: page.seoDescription ?? null,
      updatedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  for (const staff of INITIAL_STAFF_MEMBERS) {
    batch.set(doc(db, 'staffMembers', staff.id), {
      id: staff.id,
      name: staff.name,
      roleTitle: staff.roleTitle,
      division: staff.division,
      orderIndex: staff.orderIndex,
      active: staff.active,
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  batch.set(doc(db, 'siteSettings', 'global'), {
    id: 'global',
    siteName: DEFAULT_SITE_SETTING.siteName,
    tagline: DEFAULT_SITE_SETTING.tagline,
    description: DEFAULT_SITE_SETTING.description,
    organizationName: DEFAULT_SITE_SETTING.organizationName ?? null,
    contactAddress: DEFAULT_SITE_SETTING.contactAddress ?? null,
    contactPhone: DEFAULT_SITE_SETTING.contactPhone ?? null,
    copyrightText: DEFAULT_SITE_SETTING.copyrightText,
    breakingBannerEnabled: true,
    updatedAt: serverTimestamp(),
  });
  count++;

  for (const prog of INITIAL_SOCIAL_PROGRAMS) {
    batch.set(doc(db, 'socialPrograms', prog.id), {
      id: prog.id,
      title: prog.title,
      slug: prog.slug,
      description: prog.description,
      coverImageUrl: prog.coverImageUrl ?? null,
      coverImageAlt: prog.coverImageAlt ?? null,
      active: prog.active,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  if (includeDevSamples) {
    for (const art of SAMPLE_ARTICLES) {
      batch.set(doc(db, 'articles', art.id), {
        id: art.id,
        title: art.title,
        slug: art.slug,
        subtitle: art.subtitle ?? null,
        excerpt: art.excerpt,
        contentHtml: art.contentHtml,
        categoryId: art.categoryId,
        categorySlug: art.categorySlug,
        categoryName: art.categoryName,
        tagSlugs: art.tagSlugs,
        tagNames: art.tagNames,
        authorId: art.authorId,
        authorUid: actor.uid,
        authorName: art.authorName,
        authorSlug: art.authorSlug,
        featuredImageUrl: art.featuredImageUrl ?? null,
        featuredImageAlt: art.featuredImageAlt ?? null,
        featuredImageCaption: art.featuredImageCaption ?? null,
        sourceAttribution: art.sourceAttribution ?? null,
        seoTitle: art.seoTitle ?? null,
        seoDescription: art.seoDescription ?? null,
        focusKeyword: art.focusKeyword ?? null,
        contentOrigin: art.contentOrigin,
        status: art.status,
        isBreaking: art.isBreaking,
        breakingUntil: art.breakingUntil
          ? Timestamp.fromDate(new Date(art.breakingUntil))
          : null,
        isFeatured: art.isFeatured,
        isHeadline: art.isHeadline,
        isSample: true,
        readingTimeMinutes: art.readingTimeMinutes,
        publishedAt: serverTimestamp(),
        deletedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count++;
    }

    for (const act of SAMPLE_SOCIAL_ACTIVITIES) {
      batch.set(doc(db, 'socialActivities', act.id), {
        id: act.id,
        programId: act.programId,
        programTitle: act.programTitle,
        title: act.title,
        slug: act.slug,
        assistanceType: act.assistanceType,
        activityDate: act.activityDate,
        region: act.region,
        descriptionHtml: act.descriptionHtml,
        reportSummary: act.reportSummary ?? null,
        beneficiaryCount: act.beneficiaryCount ?? null,
        beneficiaryVerified: act.beneficiaryVerified,
        publicationConsentConfirmed: act.publicationConsentConfirmed,
        coverImageUrl: act.coverImageUrl ?? null,
        coverImageAlt: act.coverImageAlt ?? null,
        status: act.status,
        isSample: true,
        deletedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count++;
    }
  }

  await batch.commit();

  await recordAuditLog({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DATABASE_SEED',
    targetType: 'system',
    targetId: 'global',
    summary: `Inisialisasi database (${count} dokumen, contoh=${includeDevSamples})`,
  });

  return { seededCount: count };
}
