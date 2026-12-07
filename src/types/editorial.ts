export type StaffRole = 'SUPER_ADMIN' | 'ADMINISTRATOR' | 'PEMIMPIN_REDAKSI' | 'EDITOR' | 'AUTHOR';

export type ArticleStatus =
  | 'DRAFT'
  | 'PENDING_REVIEW'
  | 'SCHEDULED'
  | 'PUBLISHED'
  | 'ARCHIVED';

export type ContentOrigin = 'NEWSROOM' | 'ORGANIZATION' | 'PARTNER';

export type SocialStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export interface RoleAssignment {
  uid: string;
  email: string;
  username?: string;
  displayName: string;
  role: StaffRole;
  active: boolean;
  updatedAt: string;
}

export interface Author {
  id: string;
  slug: string;
  name: string;
  roleTitle: string;
  bio?: string;
  avatarUrl?: string;
  userUid?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  parentId?: string;
  menuOrder: number;
  inMoreMenu: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Tag {
  id: string;
  name: string;
  slug: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Article {
  id: string;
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
  contentOrigin: ContentOrigin;
  status: ArticleStatus;
  isBreaking: boolean;
  breakingUntil?: string | null;
  isFeatured: boolean;
  isHeadline: boolean;
  isSample?: boolean;
  readingTimeMinutes: number;
  publishedAt?: string | null;
  scheduledAt?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ArticleRevision {
  id: string;
  articleId: string;
  title: string;
  excerpt?: string;
  contentHtml: string;
  editorUid: string;
  editorName: string;
  summary?: string;
  createdAt: string;
}

export interface MediaItem {
  id: string;
  filename: string;
  url: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif' | 'application/pdf';
  sizeBytes: number;
  width?: number;
  height?: number;
  altText: string;
  caption?: string;
  uploadedByUid: string;
  deletedAt?: string | null;
  createdAt: string;
}

export interface SocialProgram {
  id: string;
  title: string;
  slug: string;
  description: string;
  coverImageUrl?: string;
  coverImageAlt?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SocialActivity {
  id: string;
  programId: string;
  programTitle: string;
  title: string;
  slug: string;
  assistanceType: string;
  activityDate: string;
  region: string;
  descriptionHtml: string;
  reportSummary?: string;
  reportPdfUrl?: string;
  beneficiaryCount?: number | null;
  beneficiaryVerified: boolean;
  publicationConsentConfirmed: boolean;
  coverImageUrl?: string;
  coverImageAlt?: string;
  status: SocialStatus;
  isSample?: boolean;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffMember {
  id: string;
  name: string;
  roleTitle: string;
  division: string;
  orderIndex: number;
  active: boolean;
  updatedAt: string;
}

export interface ContentPage {
  slug: string;
  title: string;
  subtitle?: string;
  contentHtml: string;
  seoTitle?: string;
  seoDescription?: string;
  updatedByUid?: string;
  updatedAt: string;
}

export interface RedirectRule {
  id: string;
  fromSlug: string;
  toSlug: string;
  statusCode: number;
  active: boolean;
  createdAt: string;
}

export interface SiteSetting {
  id: string;
  siteName: string;
  tagline: string;
  description: string;
  organizationName?: string;
  contactAddress?: string;
  contactPhone?: string;
  copyrightText: string;
  breakingBannerEnabled: boolean;
  updatedAt: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'NEW' | 'READ' | 'ARCHIVED';
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface ArticleViewDaily {
  id: string;
  articleId: string;
  dateKey: string;
  count: number;
  updatedAt: string;
}
