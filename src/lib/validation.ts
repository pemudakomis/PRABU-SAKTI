import { z } from 'zod';
import { isValidCanonicalUrl, validateScheduledPublishAt } from './editorialLite';

export const slugRegex = /^[a-z0-9-]+$/;

export const imageUrlFieldSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (!val) return true;
      if (val.startsWith('/')) return !val.startsWith('//') && val.length <= 600;
      if (/^https:\/\/[^\s]+$/.test(val)) return val.length <= 1000;
      return (
        val.length <= 200000 &&
        /^data:image\/(jpeg|png|webp|avif);base64,[A-Za-z0-9+/=]+$/.test(val)
      );
    },
    'URL gambar harus diawali https://, path lokal (/...), atau berasal dari Media Library (maks ~190 KB).'
  )
  .optional();

export const articleFormSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(5, 'Judul minimal 5 karakter')
      .max(200, 'Judul maksimal 200 karakter'),
    slug: z
      .string()
      .trim()
      .min(3, 'Slug minimal 3 karakter')
      .max(180, 'Slug maksimal 180 karakter')
      .regex(slugRegex, 'Slug hanya boleh huruf kecil, angka, dan tanda hubung'),
    subtitle: z.string().trim().max(300, 'Subjudul maksimal 300 karakter').optional(),
    excerpt: z
      .string()
      .trim()
      .min(10, 'Ringkasan minimal 10 karakter')
      .max(500, 'Ringkasan maksimal 500 karakter'),
    contentHtml: z.string().trim().min(20, 'Isi berita minimal 20 karakter'),
    categoryId: z.string().min(1, 'Kategori wajib dipilih'),
    authorId: z.string().min(1, 'Penulis wajib dipilih'),
    featuredImageUrl: imageUrlFieldSchema,
    featuredImageAlt: z
      .string()
      .trim()
      .max(250, 'Alt text gambar utama maksimal 250 karakter')
      .optional(),
    featuredImageCaption: z
      .string()
      .trim()
      .max(500, 'Keterangan foto (caption) maksimal 500 karakter')
      .optional(),
    sourceAttribution: z
      .string()
      .trim()
      .max(200, 'Sumber / atribusi berita maksimal 200 karakter')
      .optional(),
    seoTitle: z.string().trim().max(120, 'SEO Title maksimal 120 karakter').optional(),
    seoDescription: z
      .string()
      .trim()
      .max(320, 'Meta Description maksimal 320 karakter')
      .optional(),
    focusKeyword: z
      .string()
      .trim()
      .max(100, 'Focus keyword maksimal 100 karakter')
      .optional(),
    canonicalUrl: z
      .string()
      .trim()
      .max(500, 'Canonical URL maksimal 500 karakter')
      .refine(
        (val) => !val || isValidCanonicalUrl(val),
        'Canonical URL harus diawali https:// atau http://'
      )
      .optional(),
    ogImageUrl: imageUrlFieldSchema,
    contentOrigin: z.enum(['NEWSROOM', 'ORGANIZATION', 'PARTNER']),
    status: z.enum(['DRAFT', 'PENDING_REVIEW', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED']),
    isBreaking: z.boolean(),
    breakingUntil: z.string().optional().nullable(),
    isFeatured: z.boolean(),
    isHeadline: z.boolean(),
    scheduledAt: z.string().optional().nullable(),
  })
  .superRefine((data, ctx) => {
    const scheduleError = validateScheduledPublishAt(data.status, data.scheduledAt);
    if (scheduleError) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: scheduleError,
        path: ['scheduledAt'],
      });
    }
  });

export const categoryFormSchema = z.object({
  name: z.string().trim().min(2, 'Nama kategori minimal 2 karakter').max(80),
  slug: z.string().trim().min(2).max(80).regex(slugRegex, 'Format slug tidak valid'),
  description: z.string().trim().max(500).optional(),
  parentId: z.string().trim().max(128).optional(),
  menuOrder: z.number().int().min(0).max(999),
  inMoreMenu: z.boolean(),
});

export const tagFormSchema = z.object({
  name: z.string().trim().min(2, 'Nama tag minimal 2 karakter').max(60),
  slug: z.string().trim().min(2).max(60).regex(slugRegex, 'Format slug tidak valid'),
  description: z.string().trim().max(400).optional(),
});

export const socialProgramFormSchema = z.object({
  title: z.string().trim().min(3, 'Nama program minimal 3 karakter').max(160),
  slug: z.string().trim().min(2).max(120).regex(slugRegex, 'Format slug tidak valid'),
  description: z.string().trim().min(10, 'Deskripsi minimal 10 karakter').max(2000),
  coverImageUrl: imageUrlFieldSchema,
  coverImageAlt: z.string().trim().max(250).optional(),
  active: z.boolean(),
});

export const socialActivityFormSchema = z.object({
  programId: z.string().min(1, 'Program wajib dipilih'),
  title: z.string().trim().min(5, 'Judul kegiatan minimal 5 karakter').max(200),
  slug: z.string().trim().min(3).max(160).regex(slugRegex, 'Format slug tidak valid'),
  assistanceType: z.string().trim().min(2, 'Jenis bantuan wajib diisi').max(120),
  activityDate: z.string().trim().min(8, 'Tanggal kegiatan wajib diisi').max(40),
  region: z.string().trim().min(2, 'Wilayah (Kecamatan/Kabupaten) wajib diisi').max(160),
  descriptionHtml: z.string().trim().min(10, 'Deskripsi kegiatan minimal 10 karakter'),
  reportSummary: z.string().trim().max(2000).optional(),
  reportPdfUrl: z.string().trim().max(600).optional(),
  beneficiaryCount: z.number().int().min(0).nullable().optional(),
  beneficiaryVerified: z.boolean(),
  publicationConsentConfirmed: z.boolean(),
  coverImageUrl: imageUrlFieldSchema,
  coverImageAlt: z.string().trim().max(250).optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']),
});

export const contactMessageSchema = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(120),
  email: z.string().trim().email('Alamat email tidak valid').max(200),
  subject: z.string().trim().min(3, 'Subjek minimal 3 karakter').max(200),
  message: z.string().trim().min(10, 'Pesan minimal 10 karakter').max(3000),
  honeypot: z.string().max(0).optional(),
});

export const siteSettingSchema = z.object({
  siteName: z.string().trim().min(2).max(100),
  tagline: z.string().trim().max(200),
  description: z.string().trim().max(400),
  organizationName: z.string().trim().max(160).optional(),
  contactAddress: z.string().trim().max(300).optional(),
  contactPhone: z.string().trim().max(80).optional(),
  copyrightText: z.string().trim().min(2).max(200),
  breakingBannerEnabled: z.boolean(),
});

const usernamePattern = /^[a-zA-Z0-9._-]{3,50}$/;

export const usernameOrEmailSchema = z
  .string()
  .trim()
  .min(3, 'Username atau email minimal 3 karakter')
  .max(120, 'Username atau email maksimal 120 karakter')
  .refine(
    (val) =>
      val.includes('@')
        ? z.string().email().safeParse(val).success
        : usernamePattern.test(val),
    'Gunakan username (huruf, angka, titik, garis bawah/hubung) atau email valid'
  );

export const staffPasswordSchema = z
  .string()
  .min(8, 'Password minimal 8 karakter')
  .max(128, 'Password maksimal 128 karakter')
  .refine(
    (val) => /[a-zA-Z]/.test(val) && /[0-9]/.test(val),
    'Password harus mengandung minimal 1 huruf dan 1 angka'
  );

export const staffLoginSchema = z.object({
  usernameOrEmail: usernameOrEmailSchema,
  password: z.string().min(1, 'Password wajib diisi'),
});

export const staffSetupSchema = z
  .object({
    usernameOrEmail: usernameOrEmailSchema,
    displayName: z
      .string()
      .trim()
      .min(2, 'Nama lengkap minimal 2 karakter')
      .max(100, 'Nama lengkap maksimal 100 karakter'),
    password: staffPasswordSchema,
    confirmPassword: z.string().min(1, 'Konfirmasi password wajib diisi'),
    setupCode: z.string().trim().max(120).optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Konfirmasi password tidak cocok',
    path: ['confirmPassword'],
  });

export const createStaffUserSchema = z.object({
  usernameOrEmail: usernameOrEmailSchema,
  displayName: z
    .string()
    .trim()
    .min(2, 'Nama lengkap minimal 2 karakter')
    .max(100, 'Nama lengkap maksimal 100 karakter'),
  password: staffPasswordSchema,
  role: z.enum(['SUPER_ADMIN', 'ADMINISTRATOR', 'PEMIMPIN_REDAKSI', 'EDITOR', 'AUTHOR']),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Password saat ini wajib diisi'),
    newPassword: staffPasswordSchema,
    confirmPassword: z.string().min(1, 'Konfirmasi password baru wajib diisi'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Konfirmasi password baru tidak cocok',
    path: ['confirmPassword'],
  });

