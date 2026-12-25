import sanitizeHtml from 'sanitize-html';
import type { StaffRole } from '../types/editorial';
import {
  MAX_ARTICLE_PAYLOAD_BYTES,
  MAX_ARTICLE_TAGS,
  buildResponsiveImageProps,
  buildTickerTrackItems,
  computeTickerDurationSeconds,
  getTickerSpeedPxPerSecond,
  canToggleArticleTag,
  computeScaledImageDimensions,
  estimateArticlePayloadBytes,
  estimateDataUrlBytes,
  estimateReadingTimeMinutes,
  estimateUtf8Bytes,
  findSlugConflictId,
  formatSeoTitle,
  formatWibDate,
  getContentOriginLabel,
  getSeoLengthTone,
  getWibDateKey,
  hasViewedArticleToday,
  isBreakingActive,
  isExternalThirdPartyImageUrl,
  isManagerPlaceholderText,
  isSafeEditorImageUrl,
  isSafeHttpUrl,
  isValidCanonicalUrl,
  isValidImageReferenceClient,
  markArticleViewedToday,
  normalizeSlug,
  optimizeCloudinaryOgUrl,
  optimizeCloudinaryUrl,
  parseWibDateTimeLocalInput,
  resolveArticleSeoFlags,
  selectTickerArticles,
  stripHtmlTags,
  stripManagerPlaceholderHtml,
  toWibDateTimeLocalInput,
  validateArticlePayloadForFirestore,
  validateScheduledPublishAt,
} from './editorialLite';

export {
  MAX_ARTICLE_PAYLOAD_BYTES,
  MAX_ARTICLE_TAGS,
  buildResponsiveImageProps,
  buildTickerTrackItems,
  computeTickerDurationSeconds,
  getTickerSpeedPxPerSecond,
  canToggleArticleTag,
  computeScaledImageDimensions,
  estimateArticlePayloadBytes,
  estimateDataUrlBytes,
  estimateReadingTimeMinutes,
  estimateUtf8Bytes,
  findSlugConflictId,
  formatSeoTitle,
  formatWibDate,
  getContentOriginLabel,
  getSeoLengthTone,
  getWibDateKey,
  hasViewedArticleToday,
  isBreakingActive,
  isExternalThirdPartyImageUrl,
  isManagerPlaceholderText,
  isSafeEditorImageUrl,
  isSafeHttpUrl,
  isValidCanonicalUrl,
  isValidImageReferenceClient,
  markArticleViewedToday,
  normalizeSlug,
  optimizeCloudinaryOgUrl,
  optimizeCloudinaryUrl,
  parseWibDateTimeLocalInput,
  resolveArticleSeoFlags,
  selectTickerArticles,
  stripHtmlTags,
  stripManagerPlaceholderHtml,
  toWibDateTimeLocalInput,
  validateArticlePayloadForFirestore,
  validateScheduledPublishAt,
};

export type RbacAction =
  | 'manage_users'
  | 'manage_settings'
  | 'manage_redirects'
  | 'manage_categories_tags'
  | 'publish_article'
  | 'edit_any_article'
  | 'create_edit_own_article'
  | 'manage_social_programs'
  | 'view_audit_logs'
  | 'manage_staff_pages';

const ROLE_CAPABILITIES: Record<StaffRole, Set<RbacAction>> = {
  SUPER_ADMIN: new Set<RbacAction>([
    'manage_users',
    'manage_settings',
    'manage_redirects',
    'manage_categories_tags',
    'publish_article',
    'edit_any_article',
    'create_edit_own_article',
    'manage_social_programs',
    'view_audit_logs',
    'manage_staff_pages',
  ]),
  ADMINISTRATOR: new Set<RbacAction>([
    'manage_users',
    'manage_settings',
    'manage_redirects',
    'manage_categories_tags',
    'publish_article',
    'edit_any_article',
    'create_edit_own_article',
    'manage_social_programs',
    'view_audit_logs',
    'manage_staff_pages',
  ]),
  PEMIMPIN_REDAKSI: new Set<RbacAction>([
    'manage_categories_tags',
    'publish_article',
    'edit_any_article',
    'create_edit_own_article',
    'manage_social_programs',
    'view_audit_logs',
    'manage_staff_pages',
  ]),
  EDITOR: new Set<RbacAction>([
    'manage_categories_tags',
    'publish_article',
    'edit_any_article',
    'create_edit_own_article',
    'manage_social_programs',
    'manage_staff_pages',
  ]),
  AUTHOR: new Set<RbacAction>(['create_edit_own_article']),
};

export function canPerformAction(
  role: StaffRole | null | undefined,
  action: RbacAction,
  options?: { resourceOwnerUid?: string; actorUid?: string; targetRole?: StaffRole }
): boolean {
  if (!role) return false;
  const capabilities = ROLE_CAPABILITIES[role];
  if (!capabilities || !capabilities.has(action)) return false;

  if (action === 'manage_users' && role === 'ADMINISTRATOR' && options?.targetRole) {
    return (
      options.targetRole === 'PEMIMPIN_REDAKSI' ||
      options.targetRole === 'EDITOR' ||
      options.targetRole === 'AUTHOR'
    );
  }

  if (action === 'create_edit_own_article' && role === 'AUTHOR') {
    if (options?.resourceOwnerUid && options?.actorUid) {
      return options.resourceOwnerUid === options.actorUid;
    }
  }

  return true;
}



export function sanitizeArticleHtml(dirtyHtml: string): string {
  const cleaned = sanitizeHtml(dirtyHtml, {
    allowedTags: [
      'h2',
      'h3',
      'h4',
      'p',
      'br',
      'strong',
      'b',
      'em',
      'i',
      'u',
      'ul',
      'ol',
      'li',
      'blockquote',
      'a',
      'figure',
      'figcaption',
      'img',
      'hr',
    ],
    allowedAttributes: {
      a: ['href', 'rel', 'target', 'title'],
      img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
      figure: ['class'],
      figcaption: ['class'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: {
      img: ['http', 'https', 'data'],
      a: ['http', 'https', 'mailto'],
    },
    allowProtocolRelative: false,
    exclusiveFilter: (frame) => frame.tag === 'img' && !(frame.attribs.src || '').trim(),
    transformTags: {
      h1: 'h2',
      a: (tagName, attribs) => {
        const href = attribs.href || '';
        const isExternal = /^https?:\/\//i.test(href);
        return {
          tagName,
          attribs: {
            ...attribs,
            ...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {}),
          },
        };
      },
      img: (tagName, attribs) => {
        const src = (attribs.src || '').trim();
        if (src.toLowerCase().startsWith('data:') && !isValidImageReferenceClient(src)) {
          return {
            tagName,
            attribs: {
              ...attribs,
              src: '',
              loading: 'lazy',
            },
          };
        }
        return {
          tagName,
          attribs: {
            ...attribs,
            src,
            loading: 'lazy',
          },
        };
      },
    },
  });

  return cleaned;
}



export function isArticleDueForPublish(
  article: { status?: string; scheduledAt?: string | null; deletedAt?: string | null },
  nowMs: number = Date.now()
): boolean {
  if (article.status !== 'SCHEDULED') return false;
  if (article.deletedAt) return false;
  if (!article.scheduledAt) return false;
  const scheduledMs = Date.parse(article.scheduledAt);
  if (!Number.isFinite(scheduledMs)) return false;
  return scheduledMs <= nowMs;
}

export function detectRedirectLoop(
  existingRedirects: Array<{ fromSlug: string; toSlug: string; active: boolean }>,
  fromSlug: string,
  toSlug: string
): boolean {
  const normalizedFrom = normalizeSlug(fromSlug);
  const normalizedTo = normalizeSlug(toSlug);
  if (!normalizedFrom || !normalizedTo || normalizedFrom === normalizedTo) {
    return true;
  }

  const nextMap = new Map<string, string>();
  for (const r of existingRedirects) {
    if (r.active) {
      nextMap.set(normalizeSlug(r.fromSlug), normalizeSlug(r.toSlug));
    }
  }
  nextMap.set(normalizedFrom, normalizedTo);

  const visited = new Set<string>([normalizedFrom]);
  let current: string | undefined = normalizedTo;
  let steps = 0;

  while (current && steps < 50) {
    if (visited.has(current)) return true;
    visited.add(current);
    current = nextMap.get(current);
    steps += 1;
  }

  return false;
}

export function validateImageMagicBytes(
  bytes: Uint8Array,
  declaredMime: string
): { valid: boolean; reason?: string } {
  if (!bytes || bytes.length < 12) {
    return { valid: false, reason: 'File terlalu kecil atau rusak.' };
  }

  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng =
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
  const isWebp =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  const isAvif =
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70 &&
    ((bytes[8] === 0x61 && bytes[9] === 0x76 && bytes[10] === 0x69 && bytes[11] === 0x66) ||
      (bytes[8] === 0x61 && bytes[9] === 0x76 && bytes[10] === 0x69 && bytes[11] === 0x73));
  const isPdf =
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d;

  switch (declaredMime) {
    case 'image/jpeg':
      return isJpeg
        ? { valid: true }
        : { valid: false, reason: 'Signature byte tidak cocok dengan format JPEG.' };
    case 'image/png':
      return isPng
        ? { valid: true }
        : { valid: false, reason: 'Signature byte tidak cocok dengan format PNG.' };
    case 'image/webp':
      return isWebp
        ? { valid: true }
        : { valid: false, reason: 'Signature byte tidak cocok dengan format WebP.' };
    case 'image/avif':
      return isAvif
        ? { valid: true }
        : { valid: false, reason: 'Signature byte tidak cocok dengan format AVIF.' };
    case 'application/pdf':
      return isPdf
        ? { valid: true }
        : { valid: false, reason: 'Signature byte tidak cocok dengan dokumen PDF.' };
    default:
      return { valid: false, reason: 'Tipe file tidak diizinkan.' };
  }
}



export const INTERNAL_USERNAME_DOMAIN = 'users.prabusakti.internal';

export function resolveLoginEmail(usernameOrEmail: string): string {
  const cleaned = usernameOrEmail.trim().toLowerCase();
  if (!cleaned) return '';
  if (cleaned.includes('@')) {
    return cleaned;
  }
  const normalizedUsername = cleaned.replace(/[^a-z0-9._-]/g, '');
  if (!normalizedUsername) return '';
  return `${normalizedUsername}@${INTERNAL_USERNAME_DOMAIN}`;
}

export function isInternalUsernameEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(`@${INTERNAL_USERNAME_DOMAIN}`);
}

export function extractUsernameDisplay(email: string, explicitUsername?: string): string {
  if (explicitUsername && explicitUsername.trim()) {
    return explicitUsername.trim();
  }
  const normalized = email.trim().toLowerCase();
  if (isInternalUsernameEmail(normalized)) {
    return normalized.slice(0, normalized.indexOf('@'));
  }
  return normalized;
}

