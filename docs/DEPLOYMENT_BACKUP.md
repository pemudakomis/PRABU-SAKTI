# Panduan Deployment, Operasional Redaksi, dan Backup — PRABU SAKTI

## 1. Variabel Lingkungan (Environment Variables)
Salin `.env.example` ke `.env` pada environment produksi / Secrets panel (jangan pernah menaruh secret di repository Git):
- `APP_URL` — URL kanonis situs produksi (mis. `https://prabusakti.vercel.app`).
- `VITE_SITE_URL` — URL publik untuk canonical link & OpenGraph.
- `ADMIN_SETUP_CODE` (opsional) — Kode rahasia aktivasi awal pada server Express untuk mengunci pendaftaran Super Admin pertama di `/admin/login`.
- `CRON_SECRET` — Token acak minimal 32 karakter untuk otorisasi endpoint `/api/cron/publish-scheduled` melalui header `Authorization: Bearer <CRON_SECRET>`.
- `VITE_GA_ID` (opsional) — ID pengukuran Google Analytics 4.
- `VITE_GOOGLE_SITE_VERIFICATION` (opsional) — Kode verifikasi Google Search Console.
- `VITE_CLOUDINARY_CLOUD_NAME` & `VITE_CLOUDINARY_UPLOAD_PRESET` (opsional) — Untuk penyimpanan media berskala besar.

## 2. Konfigurasi Firebase & Deployment Vercel
1. **Aktifkan Email/Password di Firebase Console**:
   - Buka `https://console.firebase.google.com/project/ai-studio-applet-webapp-db9c0/authentication/providers`
   - Pilih **Email/Password**, aktifkan (Enable), lalu simpan (**Save**).
2. **Daftarkan Domain Vercel di Firebase**:
   - Buka **Authentication → Settings → Authorized domains** di Firebase Console.
   - Tambahkan domain deployment Anda (mis. `prabusakti.vercel.app`).
3. **Build & Jalankan Produksi**:
```bash
npm install
npm test          # Menjalankan unit test helper editorial, RBAC, sanitasi, dan magic-bytes
npm run build     # Mengemas bundle frontend produksi ke folder dist/ (untuk Vercel via vercel.json)
NODE_ENV=production npm start
```

## 3. Panduan Operasional Redaksi & Manajemen Akun
1. **Aktivasi Super Admin Pertama**: Buka `/admin/login` saat sistem baru dipasang. Jika belum ada Super Admin terdaftar, formulir **Aktivasi Akun Super Admin Pertama** akan muncul otomatis untuk menentukan **Username/Email** dan **Password** Super Admin Anda sendiri (hanya dapat diklaim satu kali).
2. **Menambah Pengguna & Tingkatan Peran**: Masuk sebagai `SUPER_ADMIN` atau `ADMINISTRATOR`, buka menu **Pengguna & RBAC** (`/admin/pengguna`), lalu buat akun staf dengan **Username/Email**, **Nama Lengkap**, **Password Awal**, dan tingkatan peran (`AUTHOR`, `EDITOR`, `ADMINISTRATOR`, atau `SUPER_ADMIN`).
3. **Mengubah Password Sendiri**: Setiap pengelola dapat mengganti password akunnya melalui menu **Akun & Password** (`/admin/akun`).
4. **Inisialisasi Awal Konten**: Setelah login pertama Super Admin, buka **Dashboard** lalu klik **Muat Struktur Produksi** untuk mengisi kategori, tag, program sosial, dan halaman kebijakan ke Firestore.
5. **Menulis & Menerbitkan Berita**:
   - Buka **Tulis Berita**, isi judul, ringkasan, isi berita pada editor Tiptap, pilih kategori, penulis, serta **Asal Konten** (`NEWSROOM` untuk liputan redaksi atau `ORGANIZATION` untuk rilis internal).
   - Isi **Alt Text** apabila mencantumkan gambar utama.
   - Penulis (`AUTHOR`) menyimpan sebagai **Draft** atau mengirim ke **Kirim Review**. Editor / Administrator / Super Admin dapat meninjau lalu menekan **Terbitkan**.
6. **Mengubah Judul/Slug Berita Terbit**: Mengubah slug artikel berstatus `PUBLISHED` secara otomatis mencatat aturan redirect `301` agar tautan lama tetap mengarah ke halaman baru.
7. **Publikasi PRABU SAKTI PEDULI**: Pada menu **Program Sosial**, publikasi kegiatan hanya dapat diset ke `PUBLISHED` apabila kotak **Persetujuan publikasi terdokumentasi telah dikonfirmasi** dicentang.
8. **Mengisi Profil & Kebijakan Resmi**: Buka menu **Halaman** untuk mengganti seluruh bagian bertanda `[ISI OLEH PENGELOLA]` pada `/tentang-kami`, `/redaksi`, `/pedoman-pemberitaan`, `/kebijakan-koreksi`, `/kebijakan-privasi`, dan `/disclaimer`.

## 4. Prosedur Backup & Pemulihan Firestore
- Jadwalkan ekspor otomatis harian Cloud Firestore ke Cloud Storage bucket terenkripsi melalui Google Cloud Console (`gcloud firestore export gs://<BACKUP_BUCKET>/$(date +%F)`).
- Simpan aturan keamanan di `firestore.rules` dan arsitektur di `firebase-blueprint.json` dalam kontrol versi Git.
- Untuk memulihkan kondisi tertentu, jalankan `gcloud firestore import gs://<BACKUP_BUCKET>/<TIMESTAMP>` pada project `ai-studio-applet-webapp-db9c0` (database `ai-studio-b51a873a-56e9-476c-a859-1a23f17fcccf`).

## 5. Pengajuan Sitemap ke Google Search Console
Setelah domain aktif:
1. Verifikasi kepemilikan domain di Google Search Console.
2. Daftarkan kedua peta situs berikut pada menu **Sitemaps**:
   - `https://<domain-anda>/sitemap.xml`
   - `https://<domain-anda>/news-sitemap.xml`
3. Verifikasi `https://<domain-anda>/robots.txt` dan `https://<domain-anda>/feed.xml` mengembalikan status HTTP `200`.
