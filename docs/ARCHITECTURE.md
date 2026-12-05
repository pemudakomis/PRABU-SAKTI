# Arsitektur PRABU SAKTI

## Gambaran Umum
PRABU SAKTI adalah platform portal berita digital dan publikasi kegiatan sosial (**PRABU SAKTI PEDULI**) berbasis React 19, TypeScript, Tailwind CSS v4, Express (`server.ts`), dan Firebase (Firestore Enterprise + Firebase Authentication).

## Struktur Direktori
- `server.ts`: Server Express (port 3000) yang melayani Vite middleware di pengembangan, static build di produksi, header keamanan HTTP, endpoint `/robots.txt`, `/sitemap.xml`, `/news-sitemap.xml`, `/feed.xml`, validasi media (`/api/validate-media`), kontak (`/api/contact`), serta endpoint cron terjadwal (`/api/cron/publish-scheduled`).
- `src/types/editorial.ts`: Definisi tipe TypeScript untuk seluruh entitas redaksi, program sosial, RBAC, SEO, dan audit log.
- `src/lib/editorial.ts`: Logika murni (normalisasi slug, estimasi waktu baca, sanitasi HTML allowlist ketat, matriks izin RBAC, deteksi loop redirect 301, validasi magic bytes berkas, dan format tanggal WIB).
- `src/lib/validation.ts`: Skema validasi Zod bersama untuk formulir publik dan CMS.
- `src/lib/firebase.ts`: Inisialisasi SDK Firebase, `testConnection()`, dan helper error terstruktur (`handleFirestoreError`).
- `src/services/firestoreService.ts`: Lapisan akses data Firestore (transaksi perubahan slug + redirect 301, riwayat revisi artikel, append-only audit log, kontrol penghapusan kategori, agregasi kunjungan harian tanpa IP).
- `src/components/public/`: Tata letak publik editorial (Header, Footer, Breaking Ticker, Kartu Berita, Halaman Artikel, Kategori, Pencarian, PRABU SAKTI PEDULI, Halaman Statis & Kontak).
- `src/components/admin/`: Dashboard CMS (Login Navy/Emas, Ringkasan Statistik, Editor Berita Tiptap, Media Library, Kategori & Tag, Program Sosial dengan gerbang persetujuan privasi, Penulis, Redaksi, Halaman Statis, Pengguna & RBAC, SEO & Redirect 301, Pengaturan, Audit Log).
- `firestore.rules` & `firebase-blueprint.json`: Skema koleksi dan aturan keamanan Firestore Eight Pillars.

## Alur Data & Independensi Redaksi
- Berita redaksi (`/berita/:slug`) dan kegiatan sosial organisasi (`/sosial/:slug`) dipisahkan secara model data, koleksi Firestore (`articles` vs `socialActivities`), rute URL, dan label asal konten (`Liputan Redaksi` vs `Rilis Organisasi` vs `Konten Mitra`).
- Publikasi kegiatan sosial diwajibkan melewati konfirmasi persetujuan publikasi terdokumentasi (`publicationConsentConfirmed == true`) baik di UI CMS maupun di aturan keamanan `firestore.rules`.
