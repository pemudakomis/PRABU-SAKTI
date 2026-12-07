# Panduan Deployment, Operasional Redaksi, dan Backup — PRABU SAKTI

## 1. Variabel Lingkungan (Environment Variables)
Tambahkan variabel berikut di Vercel Project Settings → Environment Variables atau file `.env` lokal (jangan pernah menaruh secret di repository Git):
- `APP_URL` — URL kanonis situs produksi (mis. `https://prabusakti.vercel.app`).
- `VITE_SITE_URL` — URL publik untuk canonical link, JSON-LD, dan OpenGraph.
- `CRON_SECRET` — Token acak minimal 32 karakter untuk otorisasi endpoint `/api/cron/publish-scheduled` melalui header `Authorization: Bearer <CRON_SECRET>`.
- `FIREBASE_SERVICE_ACCOUNT_JSON` (opsional, server-only) — JSON service account Firebase satu baris agar endpoint `/api/cron/publish-scheduled` dapat menerbitkan artikel berstatus `SCHEDULED` yang sudah jatuh tempo secara otomatis via REST API. Jika belum diatur, editor/admin tetap dapat menerbitkan artikel terjadwal jatuh tempo langsung melalui tombol di Dashboard CMS.
- `CONTACT_EMAIL_TO` & `RESEND_API_KEY` (opsional, server-only) — Alamat email tujuan notifikasi redaksi dan API key Resend untuk pengiriman salinan email saat ada pesan masuk di `/kontak`.
- `ADMIN_SETUP_CODE` (opsional, server-only) — Kode rahasia tambahan untuk mengunci pendaftaran Super Admin pertama apabila sistem baru dipasang.
- `VITE_GA_ID` & `VITE_GOOGLE_SITE_VERIFICATION` (opsional) — ID Google Analytics 4 dan kode verifikasi Google Search Console.
- `VITE_CLOUDINARY_CLOUD_NAME` & `VITE_CLOUDINARY_UPLOAD_PRESET` (opsional) — Untuk unggahan gambar langsung ke Cloudinary (unsigned preset) tanpa batas ukuran dokumen Firestore.

## 2. Konfigurasi Firebase & Deployment Vercel
1. **Aktifkan Email/Password di Firebase Console**:
   - Buka `https://console.firebase.google.com/project/ai-studio-applet-webapp-db9c0/authentication/providers`
   - Pilih **Email/Password**, aktifkan (**Enable**), lalu simpan (**Save**).
2. **Daftarkan Domain Vercel di Firebase**:
   - Buka **Authentication → Settings → Authorized domains** di Firebase Console.
   - Tambahkan domain deployment Anda (mis. `prabusakti.vercel.app`).
3. **Vercel Serverless Functions (`/api/*`)**:
   - Seluruh endpoint backend (`/api/contact`, `/api/validate-media`, `/api/health`, `/api/cron/publish-scheduled`, `/api/auth/*`, serta rewrite `/robots.txt`, `/sitemap.xml`, `/news-sitemap.xml`, `/feed.xml`) otomatis berjalan sebagai Vercel Serverless Functions tanpa memerlukan server Express terpisah.
   - Untuk menjadwalkan publikasi otomatis pada Vercel Hobby (atau via cron eksternal seperti GitHub Actions / cron-job.org), jadwalkan request `POST` atau `GET` ke `https://<domain-anda>/api/cron/publish-scheduled` dengan header `Authorization: Bearer <CRON_SECRET>`.
4. **Build & Verifikasi Lokal**:
```bash
npm install
npm test          # Menjalankan unit test helper editorial, RBAC, SEO, dan penjadwalan
npm run lint      # Verifikasi TypeScript
npm run build     # Mengemas bundle frontend produksi ke folder dist/
NODE_ENV=production npm start
```

## 3. Panduan Operasional Redaksi & Manajemen Akun
1. **Login / Aktivasi Super Admin**:
   - Buka `/admin/login`. Jika belum ada Super Admin terdaftar, formulir aktivasi satu kali akan tampil otomatis. Jika sudah ada, masuk menggunakan **Username/Email** dan **Password** Anda.
2. **Menambah Pengguna & Tingkatan Peran**:
   - Masuk sebagai `SUPER_ADMIN` atau `ADMINISTRATOR`, buka menu **Pengguna & RBAC** (`/admin/pengguna`), lalu buat akun staf dengan tingkatan:
     - `AUTHOR`: Menulis draft & mengajukan review berita milik sendiri.
     - `EDITOR`: Menerbitkan/mengedit berita, mengelola kategori, tag, penulis, halaman, & PRABU SAKTI PEDULI.
     - `PEMIMPIN_REDAKSI`: Seluruh kewenangan editorial Editor ditambah akses **Audit Log** untuk pengawasan redaksi.
     - `ADMINISTRATOR`: Pengaturan portal, susunan redaksi, pesan kontak, serta manajemen akun `PEMIMPIN_REDAKSI`, `EDITOR`, dan `AUTHOR`.
     - `SUPER_ADMIN`: Kontrol penuh sistem termasuk seluruh tingkatan peran.
3. **Mengubah Password Sendiri**: Setiap pengelola dapat mengganti password akunnya melalui menu **Akun & Password** (`/admin/akun`).
4. **Inisialisasi Awal Struktur Portal**: Masuk ke **Dashboard** lalu klik **Muat Struktur Produksi** untuk mengisi kategori, tag, program sosial, dan halaman kebijakan standar ke Firestore tanpa konten contoh, atau pilih **Muat + Konten [CONTOH]** khusus untuk uji coba pratinjau.
5. **Artikel Terjadwal (`SCHEDULED`)**: Artikel yang dijadwalkan untuk waktu mendatang dapat diterbitkan otomatis oleh endpoint cron (`/api/cron/publish-scheduled` dengan `FIREBASE_SERVICE_ACCOUNT_JSON`) atau dipublikasikan sekaligus dari panel **Dashboard CMS** ketika sudah melewati waktu tayang.
6. **Publikasi PRABU SAKTI PEDULI**: Publikasi kegiatan sosial hanya dapat diset ke `PUBLISHED` apabila kotak **Persetujuan publikasi terdokumentasi telah dikonfirmasi** dicentang.

## 4. Prosedur Backup & Pemulihan Firestore
- Jadwalkan ekspor otomatis harian Cloud Firestore ke Cloud Storage bucket terenkripsi (`gcloud firestore export gs://<BACKUP_BUCKET>/$(date +%F)`).
- Simpan aturan keamanan di `firestore.rules` dan arsitektur di `firebase-blueprint.json` dalam kontrol versi Git.
- Untuk memulihkan kondisi tertentu, jalankan `gcloud firestore import gs://<BACKUP_BUCKET>/<TIMESTAMP>` pada project `ai-studio-applet-webapp-db9c0` (database `ai-studio-b51a873a-56e9-476c-a859-1a23f17fcccf`).

## 5. Pengajuan Sitemap ke Google Search Console
Setelah domain aktif:
1. Verifikasi kepemilikan domain di Google Search Console.
2. Daftarkan kedua peta situs berikut pada menu **Sitemaps**:
   - `https://<domain-anda>/sitemap.xml`
   - `https://<domain-anda>/news-sitemap.xml`
3. Verifikasi `https://<domain-anda>/robots.txt` dan `https://<domain-anda>/feed.xml` mengembalikan status HTTP `200`.
