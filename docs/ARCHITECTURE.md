# Arsitektur PRABU SAKTI

## Gambaran Umum
PRABU SAKTI adalah portal berita digital dan publikasi kegiatan sosial (**PRABU SAKTI PEDULI**) berbasis React 19, TypeScript, Tailwind CSS v4, Vercel Serverless Functions (`api/*.ts`) + Express (`server.ts`), dan Firebase (Firestore Enterprise + Firebase Authentication Email/Password).

## Struktur Direktori
- `api/_lib/`: Modul backend terpisah (`httpSecurity.ts`, `firebaseRest.ts`, `authAndMedia.ts`, `publicBootstrap.ts`, `contactAndCron.ts`, `seoXml.ts`, `seoHtml.ts`, `seoPageResolver.ts`, dengan barrel `seoServer.ts` dan `serverBackend.ts`) untuk verifikasi token Firebase Auth, signed Cloudinary upload/destroy, validasi formulir `/api/contact`, pencatatan kunjungan `/api/view`, publikasi artikel terjadwal, pembuatan XML SEO (`/sitemap.xml`, `/news-sitemap.xml`, `/feed.xml`), endpoint bootstrap (`/api/seo?type=bootstrap`), injeksi SEO SSR & `301`/`404` (`/api/seo?type=page`), serta pemeriksaan kesehatan database (`/api/health`).
- `api/*.ts`: Handler Vercel Serverless (`health.ts`, `seo.ts`, `contact.ts`, `view.ts`, `validate-media.ts`, `auth/setup-status.ts`, `auth/verify-setup-code.ts`, `cron/publish-scheduled.ts`).
- `server.ts`: Server Express lokal/produksi (port 3000) yang menyinkronkan perilaku Vite SSR `<head>`, endpoint `/api/*`, dan header keamanan dengan konfigurasi `vercel.json`.
- `public/boot.js`: Preloader eksternal CSP-safe untuk memulai fetch `/api/seo?type=bootstrap` dan preload gambar utama LCP sedini mungkin.
- `src/types/editorial.ts` & `src/lib/editorial.ts` / `src/lib/editorialLite.ts`: Tipe data redaksi, RBAC, sanitasi HTML, normalisasi slug, deteksi loop redirect `301`, serta format tanggal WIB.
- `src/services/firestore/` & `src/services/firestoreService.ts`: Layanan data klien Firestore modular (`common.ts`, `articlesService.ts`, `taxonomyMediaService.ts`, `socialService.ts`, `siteAdminService.ts`) dengan barrel `firestoreService.ts`.
- `src/lib/seo.ts`: Pengelolaan `<head>` di SPA, JSON-LD, tag verifikasi Google Search Console, serta inisialisasi Google Analytics 4 eksternal bebas inline script.
- `src/components/public/` & `src/components/admin/`: Antarmuka publik editorial dan Dashboard CMS multi-peran modular berbasis `React.lazy`.
- `scripts/firestore-backup.mjs` & `.github/workflows/`: Skrip ekspor snapshot Firestore (dengan opsi enkripsi AES-256-GCM) serta workflow CI (`ci.yml`) dan jadwal backup harian (`firestore-backup.yml`).
- `firestore.rules` & `firebase-blueprint.json`: Skema koleksi dan aturan keamanan Firestore Eight Pillars.

## Alur Data & Independensi Redaksi
- Berita redaksi (`/berita/:slug`) dan kegiatan sosial organisasi (`/sosial/:slug`) dipisahkan secara model data, koleksi Firestore (`articles` vs `socialActivities`), rute URL, dan label asal konten (`Liputan Redaksi` vs `Rilis Organisasi` vs `Konten Mitra`).
- Publikasi kegiatan sosial mewajibkan konfirmasi persetujuan publikasi (`publicationConsentConfirmed == true`) baik di UI CMS maupun di aturan keamanan `firestore.rules`.
