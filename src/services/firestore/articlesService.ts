import {
  collection,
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
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  detectRedirectLoop,
  estimateReadingTimeMinutes,
  estimateUtf8Bytes,
  findSlugConflictId,
  getWibDateKey,
  hasViewedArticleToday,
  isArticleDueForPublish,
  markArticleViewedToday,
  normalizeSlug,
  sanitizeArticleHtml,
  validateArticlePayloadForFirestore,
} from '../../lib/editorial';
import type { Article, ArticleRevision, StaffRole } from '../../types/editorial';
import { mapArticle, recordAuditLog, toIso, toNullableIso } from './common';

export async function checkArticleSlugConflict(params: {
  slug: string;
  excludeArticleId?: string;
  role: StaffRole;
  uid: string;
}): Promise<string | null> {
  const cleanSlug = normalizeSlug(params.slug);
  if (!cleanSlug) return null;

  try {
    if (params.role === 'AUTHOR') {
      const [pubSnap, ownSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'articles'),
            where('slug', '==', cleanSlug),
            where('status', '==', 'PUBLISHED'),
            limit(5)
          )
        ),
        getDocs(
          query(
            collection(db, 'articles'),
            where('slug', '==', cleanSlug),
            where('authorUid', '==', params.uid),
            limit(5)
          )
        ),
      ]);
      const docs = [...pubSnap.docs, ...ownSnap.docs].map((d) => ({
        id: d.id,
        slug: String(d.data().slug ?? ''),
        deletedAt: toNullableIso(d.data().deletedAt),
      }));
      return findSlugConflictId(docs, cleanSlug, params.excludeArticleId);
    }

    const snap = await getDocs(
      query(collection(db, 'articles'), where('slug', '==', cleanSlug), limit(5))
    );
    const docs = snap.docs.map((d) => ({
      id: d.id,
      slug: String(d.data().slug ?? ''),
      deletedAt: toNullableIso(d.data().deletedAt),
    }));
    return findSlugConflictId(docs, cleanSlug, params.excludeArticleId);
  } catch {
    // Do not block saving on transient network check failures if rules reject; saveArticle will enforce valid writes
    return null;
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

export async function fetchAdminArticleById(
  articleId: string,
  role: StaffRole,
  uid: string
): Promise<Article | null> {
  if (!articleId) return null;
  try {
    const snap = await getDoc(doc(db, 'articles', articleId));
    if (!snap.exists()) return null;
    const mapped = mapArticle(snap.data(), snap.id);
    if (mapped.deletedAt) return null;
    if (role === 'AUTHOR' && mapped.authorUid && mapped.authorUid !== uid) {
      return null;
    }
    return mapped;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `articles/${articleId}`);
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
    let snap;
    try {
      snap = await getDocs(
        query(collection(db, 'articleViewDaily'), orderBy('updatedAt', 'desc'), limit(120))
      );
    } catch {
      snap = await getDocs(query(collection(db, 'articleViewDaily'), limit(120)));
    }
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

  const slugConflictId = await checkArticleSlugConflict({
    slug: cleanSlug,
    excludeArticleId: params.articleId,
    role: params.actor.role,
    uid: params.actor.uid,
  });
  if (slugConflictId) {
    throw new Error(
      `Slug "/${cleanSlug}" sudah digunakan oleh artikel lain. Silakan ubah Slug URL agar unik.`
    );
  }

  const safeBreakingUntil =
    params.input.breakingUntil && Number.isFinite(Date.parse(params.input.breakingUntil))
      ? Timestamp.fromDate(new Date(params.input.breakingUntil))
      : null;
  const safeScheduledAt =
    params.input.scheduledAt && Number.isFinite(Date.parse(params.input.scheduledAt))
      ? Timestamp.fromDate(new Date(params.input.scheduledAt))
      : null;

  let op = 'init';
  let prevPublishedSlug: string | null = null;
  let prevDiag = 'none';
  const ARTICLE_ALLOWED_KEYS = new Set([
    'id', 'title', 'slug', 'subtitle', 'excerpt', 'contentHtml', 'contentJson',
    'categoryId', 'categorySlug', 'categoryName', 'tagSlugs', 'tagNames',
    'authorId', 'authorUid', 'authorName', 'authorSlug',
    'featuredImageUrl', 'featuredImageAlt', 'featuredImageCaption', 'sourceAttribution',
    'seoTitle', 'seoDescription', 'focusKeyword', 'canonicalUrl', 'ogImageUrl',
    'contentOrigin', 'status', 'isBreaking', 'breakingUntil', 'isFeatured', 'isHeadline',
    'isSample', 'readingTimeMinutes', 'publishedAt', 'scheduledAt', 'deletedAt',
    'createdAt', 'updatedAt',
  ]);
  const ARTICLE_REQUIRED_KEYS = [
    'id', 'title', 'slug', 'excerpt', 'contentHtml',
    'categoryId', 'categorySlug', 'categoryName',
    'authorId', 'authorUid', 'authorName', 'authorSlug',
    'contentOrigin', 'status', 'isBreaking', 'isFeatured', 'isHeadline',
    'readingTimeMinutes', 'createdAt', 'updatedAt',
  ];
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
        const prevKeys = Object.keys(prevData);
        const extraKeys = prevKeys.filter((k) => !ARTICLE_ALLOWED_KEYS.has(k));
        const missingKeys = ARTICLE_REQUIRED_KEYS.filter((k) => !(k in prevData));
        const prevCreatedType =
          prevData.createdAt instanceof Timestamp
            ? 'ts'
            : prevData.createdAt === null
              ? 'null'
              : typeof prevData.createdAt;
        const prevPubType =
          prevData.publishedAt instanceof Timestamp
            ? 'ts'
            : prevData.publishedAt === null || prevData.publishedAt === undefined
              ? 'null'
              : typeof prevData.publishedAt;
        prevDiag = `prevStatus=${String(prevData.status ?? '')},prevIdOk=${prevData.id === id},prevAuthUid=${String(prevData.authorUid ?? '')},prevCreated=${prevCreatedType},prevPub=${prevPubType},extra=${extraKeys.join('|') || 'none'},missing=${missingKeys.join('|') || 'none'}`;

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
    const imgScheme = trimmedFeaturedImageUrl
      ? trimmedFeaturedImageUrl.startsWith('data:')
        ? 'data'
        : trimmedFeaturedImageUrl.startsWith('/')
          ? 'path'
          : trimmedFeaturedImageUrl.split(':')[0] || 'other'
      : 'none';
    const capBytes = estimateUtf8Bytes(trimmedFeaturedImageCaption ?? '');
    const altBytes = estimateUtf8Bytes(trimmedFeaturedImageAlt ?? '');
    const diag = `[op=${op}, role=${params.actor.role}, id=${id}, slugLen=${cleanSlug.length}, titleLen=${trimmedTitle.length}, subLen=${trimmedSubtitle?.length ?? 0}, excerptLen=${trimmedExcerpt.length}, htmlLen=${cleanHtml.length}, jsonLen=${safeContentJson?.length ?? 0}, img=${imgScheme}:${trimmedFeaturedImageUrl?.length ?? 0}, ogImgLen=${trimmedOgImageUrl?.length ?? 0}, altLen=${trimmedFeaturedImageAlt?.length ?? 0}/${altBytes}B, captionLen=${trimmedFeaturedImageCaption?.length ?? 0}/${capBytes}B, sourceLen=${trimmedSourceAttribution?.length ?? 0}, seoLen=${trimmedSeoTitle?.length ?? 0}/${trimmedSeoDescription?.length ?? 0}/${trimmedFocusKeyword?.length ?? 0}/${trimmedCanonicalUrl?.length ?? 0}, rt=${readingTimeMinutes}, origin=${params.input.contentOrigin}, catId=${params.input.categoryId}, catSlug=${params.input.categorySlug}, catNameLen=${params.input.categoryName.length}, authId=${params.input.authorId}, authUid=${params.input.authorUid}, authSlug=${params.input.authorSlug}, authNameLen=${params.input.authorName.length}, tags=${boundedTagSlugs.length}(${boundedTagSlugs[0]?.length ?? 0}/${boundedTagNames[0]?.length ?? 0}), breaking=${Boolean(safeBreakingUntil)}, sched=${Boolean(safeScheduledAt)}, status=${params.input.status}, ${prevDiag}]`;
    handleFirestoreError(new Error(`${rawMsg} ${diag}`), OperationType.WRITE, `articles/${id}`);
  }

  if (prevPublishedSlug) {
    let existingRedirects: Array<{ fromSlug: string; toSlug: string; active: boolean }> = [];
    try {
      const existingRedirectsSnap = await getDocs(
        query(collection(db, 'redirects'), where('active', '==', true), limit(200))
      );
      existingRedirects = existingRedirectsSnap.docs.map((d) => ({
        fromSlug: String(d.data().fromSlug ?? ''),
        toSlug: String(d.data().toSlug ?? ''),
        active: Boolean(d.data().active),
      }));
    } catch {
      existingRedirects = [];
    }

    if (!detectRedirectLoop(existingRedirects, prevPublishedSlug, cleanSlug)) {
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
      summary: (
        params.revisionSummary || (params.articleId ? 'Pembaruan artikel' : 'Pembuatan artikel')
      ).slice(0, 240),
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
