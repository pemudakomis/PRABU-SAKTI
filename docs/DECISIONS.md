# Catatan Keputusan Teknis (DECISIONS)

## 1. Adaptasi Database & Autentikasi ke Firebase Firestore + Firebase Auth
- **Keputusan**: Menggunakan Firebase Firestore (Enterprise Edition) dan Firebase Authentication metode **Email/Password** (dengan dukungan username redaksi maupun email aktif), disertai aktivasi Super Admin pertama satu kali via `system/bootstrap` dan `ADMIN_SETUP_CODE`, serta validasi RBAC berlapis di `firestore.rules`.
- **Alasan**: Memberikan persistensi cloud real-time dengan kontrol akses berbasis peran (`SUPER_ADMIN`, `ADMINISTRATOR`, `PEMIMPIN_REDAKSI`, `EDITOR`, `AUTHOR`) tanpa membebankan kredensial DB ke klien, sekaligus memungkinkan pembuatan akun staf langsung dari panel `/admin/pengguna`.
- **Alternatif yang ditolak**: Database lokal dalam memori, SQLite peramban, atau ketergantungan penuh pada Google OAuth untuk staf lapangan.

## 2. Rendering SEO Sisi Server & Endpoint Bootstrap Publik
- **Keputusan**: Menggunakan `/api/seo` (serta middleware setara di `server.ts`) untuk melayani `/sitemap.xml`, `/news-sitemap.xml`, `/feed.xml`, `/robots.txt`, kartu bot media sosial (`type=meta`), payload awal beranda (`type=bootstrap` ter-cache Edge `s-maxage=20` tanpa `contentHtml`), dan injeksi `<head>` / JSON-LD (`type=page`) disertai status HTTP `301` (dari `redirects`) dan `404` nyata.
- **Alasan**: Menghilangkan *Soft 404*, menghindari Googlebot menerima `<head>` kosong sebelum JS jalan, serta menekan pembacaan kuota Firestore saat trafik publik meningkat.

## 3. Keamanan Upload Media & Sanitasi HTML
- **Keputusan**: Validasi *magic bytes* dan tanda tangan unggahan **Cloudinary signed upload** (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`) dijalankan di server via `/api/validate-media` dengan verifikasi token Firebase Auth staf. Konten HTML artikel dari Tiptap disanitasi di editor (`sanitizeArticleHtml`) dan diperiksa ulang di klien publik (`sanitizeArticleHtmlClient` ringan tanpa membundel `sanitize-html` ke halaman publik).

## 4. Tipografi & Sistem Warna
- **Keputusan**: Menggunakan `Playfair Display` (headline editorial), `Plus Jakarta Sans` (navigasi & teks isi 17–18px `68ch`), dan `JetBrains Mono` (`tabular-nums` untuk statistik/tanggal WIB) dengan skema Navy (`#081B3A`) dan aksen Emas (`#C8A45D`) yang memenuhi kontras WCAG 2.2 AA.
