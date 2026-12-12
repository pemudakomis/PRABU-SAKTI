import { doc, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import type { Article, SocialActivity } from '../../types/editorial';

export function toIso(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (typeof value === 'string') return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const fn = (value as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') return fn().toISOString();
  }
  return new Date().toISOString();
}

export function toNullableIso(value: unknown): string | null {
  if (!value) return null;
  return toIso(value);
}

export function mapArticle(data: Record<string, unknown>, id: string): Article {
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

export function mapSocialActivity(data: Record<string, unknown>, id: string): SocialActivity {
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
