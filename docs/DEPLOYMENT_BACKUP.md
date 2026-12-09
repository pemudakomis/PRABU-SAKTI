# Panduan Deployment, Operasional Redaksi, dan Backup — PRABU SAKTI

## 1. Variabel Lingkungan (Environment Variables)
Tambahkan variabel berikut di Vercel Project Settings → Environment Variables atau file `.env` lokal (jangan pernah menyimpan secret di repositori Git):
- `APP_URL` — URL kanonis situs produksi (mis. `https://prabusakti.vercel.app`).
- `VITE_SITE_URL` — URL publik untuk canonical link, JSON-LD, dan OpenGraph.
- `CRON_SECRET` — Token acak minimal 32 karakter untuk otorisasi endpoint `/api/cron/publish-scheduled` melalui header `Authorization: Bearer <CRON_SECRET>`.
- `FIREBASE_SERVICE_ACCOUNT_JSON` (server-only) — JSON service account Firebase satu baris agar endpoint `/api/cron/publish-scheduled`, `/api/contact`, `/api/view`, dan status bootstrap dapat mengakses Firestore dengan izin server resmi.
- `ADMIN_SETUP_CODE` (wajib di produksi sebelum aktivasi Super Admin pertama) — Kode rahasia server untuk mengunci pendaftaran Super Admin perdana di `/admin/login`.
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (disarankan, server-only) — Konfigurasi *signed upload* & penghapusan aset media (gambar dan PDF laporan) melalui `/api/validate-media`.
- `VITE_CLOUDINARY_CLOUD_NAME` & `VITE_CLOUDINARY_UPLOAD_PRESET` (fallback opsional) — Fallback preset bila kredensial signed upload belum dipasang.
- `CONTACT_EMAIL_TO` & `RESEND_API_KEY` (opsional, server-only) — Alamat email tujuan notifikasi redaksi dan API key Resend untuk formulir `/kontak`.
- `VITE_GA_ID` & `VITE_GOOGLE_SITE_VERIFICATION` (atau `GA_ID` & `GOOGLE_SITE_VERIFICATION`) — ID pengukuran Google Analytics 4 (`G-...`) dan token meta verifikasi Google Search Console (diinjeksi CSP-safe tanpa inline script).

## 2. Konfigurasi Firebase & Deployment Vercel
1. **Aktifkan Email/Password di Firebase Console**:
   - Buka `https://console.firebase.google.com/project/ai-studio-applet-webapp-db9c0/authentication/providers`
   - Pilih **Email/Password**, aktifkan (**Enable**), lalu simpan (**Save**).
2. **Daftarkan Domain Vercel di Firebase**:
   - Buka **Authentication → Settings → Authorized domains** dan tambahkan domain produksi (mis. `prabusakti.vercel.app`).
3. **Monitoring Kesehatan & Uptime**:
   - Endpoint `/api/health` kini menjalankan *deep check* ke Firestore (`Cache-Control: no-store`), mengembalikan HTTP `200` (`checks.firestore: "ok"`) saat sehat atau HTTP `503` saat database tidak dapat dijangkau.
   - Daftarkan URL `https://<domain-anda>/api/health` dan `https://<domain-anda>/` ke pemantau eksternal (seperti UptimeRobot / Better Stack, interval 1–5 menit) dengan notifikasi email/WhatsApp pengelola.
4. **Build, Audit Kualitas & CI/CD**:
   - GitHub Actions (`.github/workflows/ci.yml`) otomatis menjalankan `npm run verify` (`lint && test && build`) pada setiap `push` dan *Pull Request* ke `main`.
```bash
npm install
npm run verify    # Menjalankan TypeScript lint, 30+ unit test, dan production build
NODE_ENV=production npm start
```

## 3. Panduan Operasional Redaksi & Manajemen Akun
1. **Login / Aktivasi Super Admin**:
   - Buka `/admin/login`. Jika belum ada Super Admin, formulir aktivasi satu kali akan meminta `ADMIN_SETUP_CODE`. Setelah aktif, masuk menggunakan **Username/Email** dan **Password**.
2. **Tingkatan Peran RBAC**:
   - `AUTHOR`: Menulis draft & mengajukan review berita milik sendiri.
   - `EDITOR`: Menerbitkan/mengedit berita, kategori, tag, penulis, halaman statis, dan PRABU SAKTI PEDULI.
   - `PEMIMPIN_REDAKSI`: Seluruh kewenangan Editor ditambah akses baca **Audit Log**.
   - `ADMINISTRATOR`: Pengaturan situs, susunan redaksi, pesan kontak, serta kelola akun staf di bawah Super Admin.
   - `SUPER_ADMIN`: Kontrol penuh termasuk manajemen Administrator.
   - *Rekomendasi ketahanan*: Selalu siapkan minimal **2 akun Super Admin/Administrator aktif** agar tidak terkunci jika salah satu pengelola kehilangan akses.
3. **Artikel Terjadwal (`SCHEDULED`)**: Diterbitkan otomatis oleh cron harian `/api/cron/publish-scheduled` atau kapan saja lewat tombol **Terbitkan Jatuh Tempo** di Dashboard CMS.

## 4. Prosedur Backup & Pemulihan Firestore
1. **Backup Native Terkelola Google Cloud (Utama — Penuh Seluruh Koleksi & Aturan IAM)**:
   - Aktifkan ekspor harian Cloud Firestore ke Cloud Storage bucket dengan *Object Versioning* aktif:
     ```bash
     gcloud firestore export gs://<BACKUP_BUCKET>/$(date +%F) \
       --project=ai-studio-applet-webapp-db9c0 \
       --database=ai-studio-b51a873a-56e9-476c-a859-1a23f17fcccf
     ```
   - Jadwalkan perintah tersebut melalui Cloud Scheduler harian.
   - Pemulihan: `gcloud firestore import gs://<BACKUP_BUCKET>/<TIMESTAMP> --project=ai-studio-applet-webapp-db9c0 --database=ai-studio-b51a873a-56e9-476c-a859-1a23f17fcccf`.
2. **Backup Snapshot JSON Harian via GitHub Actions & Skrip Lokal**:
   - Tersedia perintah lokal `npm run backup:export` (`scripts/firestore-backup.mjs`) dan workflow harian `.github/workflows/firestore-backup.yml` yang langsung memverifikasi integritas arsip `.json.gz`.
   - Pada repositori publik, **wajib** isi secret GitHub `FIREBASE_SERVICE_ACCOUNT_JSON` dan `BACKUP_ENCRYPTION_KEY` (min. 16 karakter) agar seluruh koleksi privat (`contactMessages`, `users`, `roles`, `auditLogs`, `media`, draft) dienkripsi **AES-256-GCM** (`.json.gz.enc`) sebelum disimpan ke artifact. Tanpa `BACKUP_ENCRYPTION_KEY`, workflow hanya mengekspor koleksi publik editorial.

## 5. Pengajuan Sitemap ke Google Search Console
1. Isi `VITE_GOOGLE_SITE_VERIFICATION` pada environment Vercel agar tag `<meta name="google-site-verification">` terinjeksi otomatis di HTML awal.
2. Daftarkan `https://<domain-anda>/sitemap.xml` dan `https://<domain-anda>/news-sitemap.xml` di Google Search Console.
3. Pastikan `/robots.txt` dan `/feed.xml` mengembalikan HTTP `200`, serta URL non-eksisten mengembalikan HTTP `404`.
