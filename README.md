# PRABU SAKTI — Portal Berita & Aksi Sosial

Portal berita digital independen dan publikasi kegiatan sosial (**PRABU SAKTI PEDULI**) yang dibangun dengan **React 19**, **Vite 8**, **TypeScript**, **Tailwind CSS v4**, **Express / Vercel Serverless**, serta **Firebase (Cloud Firestore & Firebase Authentication)**.

## Fitur Utama

- **Portal Publik Editorial**: Beranda berita utama, rubrik kategori, tag topik, pencarian artikel, halaman detail berita dengan tipografi editorial (`Playfair Display`, `Plus Jakarta Sans`, `JetBrains Mono`), dan pencatatan pembacaan via `/api/view`.
- **PRABU SAKTI PEDULI (`/sosial`)**: Publikasi program sosial organisasi yang terpisah dari kanal berita redaksi dan mewajibkan persetujuan publikasi (`publicationConsentConfirmed`).
- **SEO Teknis & Perayapan**:
  - Endpoint `/api/seo` (dan middleware `server.ts`) melayani `/sitemap.xml`, `/news-sitemap.xml`, `/feed.xml`, `/robots.txt`, metadata bot sosial, bootstrap beranda (`/api/seo?type=bootstrap`), serta injeksi `<head>` SSR + JSON-LD + HTTP `301` redirect & HTTP `404` nyata.
  - Dukungan Google Analytics 4 (`VITE_GA_ID`) dan Google Search Console (`VITE_GOOGLE_SITE_VERIFICATION`) yang CSP-safe tanpa inline script.
- **Dashboard Redaksi (`/admin`)**: Editor artikel Tiptap, pustaka media Cloudinary (*signed upload* & validasi *magic bytes* di `/api/validate-media`), penjadwalan artikel, pengelolaan redirect `301`, pesan kontak, serta kontrol akses 5 peran (`SUPER_ADMIN`, `ADMINISTRATOR`, `PEMIMPIN_REDAKSI`, `EDITOR`, `AUTHOR`) dan *audit trail*.
- **Keandalan & Keamanan**: Pemeriksaan kesehatan database `/api/health`, aturan keamanan Firestore (`firestore.rules`), CSP ketat di `vercel.json`, GitHub Actions CI (`.github/workflows/ci.yml`), serta skrip backup terenkripsi AES-256-GCM (`scripts/firestore-backup.mjs`).

## Prasyarat

- **Node.js** v22 LTS atau lebih baru dan **npm**
- Proyek **Firebase** (Firestore Enterprise & Authentication Email/Password)
- Opsional untuk produksi penuh: akun **Cloudinary** (*signed upload*), **Resend** (notifikasi `/kontak`), serta `FIREBASE_SERVICE_ACCOUNT_JSON`

## Memulai Secara Lokal

1. **Instal dependensi**:
   ```bash
   npm ci
   ```

2. **Konfigurasi variabel lingkungan**:
   Salin `.env.example` menjadi `.env` lalu isi nilai yang diperlukan (lihat detail di `docs/DEPLOYMENT_BACKUP.md`):
   ```bash
   cp .env.example .env
   ```

3. **Jalankan server pengembangan (port 3000)**:
   ```bash
   npm run dev
   ```

## Skrip Tersedia

| Perintah | Kegunaan |
| --- | --- |
| `npm run dev` | Menjalankan server Express + Vite middleware pada port `3000` |
| `npm run build` | Membangun aset produksi ke folder `dist/` |
| `npm run start` | Menjalankan server produksi (`NODE_ENV=production`) |
| `npm run lint` | Pengecekan tipe TypeScript untuk aplikasi klien (`tsconfig.json`) dan API (`api/tsconfig.json`) |
| `npm test` | Menjalankan seluruh unit test (`src/lib/editorial.test.ts`) |
| `npm run verify` | Menjalankan `lint`, `test`, dan `build` secara berurutan |
| `npm run backup:export` | Mengekspor snapshot Firestore ke `backups/` (terverifikasi gzip & mendukung enkripsi AES-256-GCM) |

## Endpoint API

- `GET /api/health` — *Deep health check* konektivitas Firestore (`?mode=shallow` untuk pengecekan cepat).
- `GET /api/seo` — Melayani `bootstrap`, `meta` (kartu sosial), `page` (SSR SEO + HTTP `301`/`404`), `sitemap`, `news-sitemap`, `rss`, dan `robots`.
- `POST /api/view` — Pencatatan kunjungan artikel berbasis sesi dengan proteksi *rate limit*.
- `POST /api/contact` — Pengiriman formulir kontak dengan validasi server, honeypot, dan notifikasi Resend opsional.
- `POST /api/validate-media` — Validasi *magic bytes* file serta penandatanganan/penghapusan aset Cloudinary untuk staf terautentikasi.
- `GET /api/auth/setup-status` & `POST /api/auth/verify-setup-code` — Verifikasi aktivasi akun `SUPER_ADMIN` perdana.
- `GET|POST /api/cron/publish-scheduled` — Publikasi artikel berstatus `SCHEDULED` yang sudah jatuh tempo (terlindungi `CRON_SECRET`).

## Dokumentasi Lanjutan

- [Arsitektur Sistem](docs/ARCHITECTURE.md)
- [Panduan Deployment & Backup](docs/DEPLOYMENT_BACKUP.md)
- [Runbook & Pemulihan Bencana (DRP)](docs/RUNBOOK_DRP.md)
- [Keputusan Teknis](docs/DECISIONS.md)
- [Asumsi Implementasi](docs/ASSUMPTIONS.md)
