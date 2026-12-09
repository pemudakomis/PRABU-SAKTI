# Incident Response Runbook & Disaster Recovery Plan (DRP) — PRABU SAKTI

Dokumen ini menjadi panduan operasional bagi pengelola teknis dan pemimpin redaksi saat terjadi gangguan layanan, kehilangan data, atau pergantian pemegang akses.

---

## 1. Target Pemulihan Resmi (RPO & RTO)

| Komponen | Target RPO (Batas Maks. Kehilangan Data) | Target RTO (Batas Maks. Waktu Pemulihan) | Mekanisme Utama |
| --- | --- | --- | --- |
| **Aplikasi Frontend & API Serverless (Vercel)** | 0 (kode sumber di GitHub `main`) | **< 15 menit** | *Instant Rollback* di Vercel Dashboard atau `git revert` + deploy ulang |
| **Database Konten & RBAC (Cloud Firestore)** | **≤ 24 jam** | **< 2 jam** | `gcloud firestore export/import` harian ke GCS Bucket + snapshot `.github/workflows/firestore-backup.yml` |
| **Aturan Keamanan (`firestore.rules`)** | 0 (tersimpan di Git) | **< 15 menit** | Deploy ulang aturan dari commit terakhir yang teruji via Firebase CLI / console |
| **Aset Media Eksternal (Cloudinary)** | Bergantung retensi Cloudinary | **< 1 jam** | Backup Cloudinary / arsip redaksi lokal; artikel penting tetap dapat memakai URL cadangan |

---

## 2. Klasifikasi Tingkat Insiden

| Tingkat | Kondisi | Target Respons Awal | Eskalasi |
| --- | --- | --- | --- |
| **SEV-1 (Kritis)** | Portal publik down total (`5xx`), `/api/health` mengembalikan `503`, atau indikasi kebocoran/perusakan data Firestore | **< 15 menit** | Administrator + Super Admin + Penanggung Jawab Teknis |
| **SEV-2 (Tinggi)** | Login CMS (`/admin/login`) gagal, unggah media/kontak error, atau cron publikasi gagal berturut-turut | **< 1 jam** | Administrator / Pemimpin Redaksi |
| **SEV-3 (Sedang)** | Satu kategori/fitur non-kritis terganggu, redirect `301` salah sasaran, atau peringatan build CI gagal | **< 4 jam** | Editor / Pengelola Teknis |
| **SEV-4 (Rendah)** | Masalah tampilan minor, typo halaman statis, atau pembaruan dokumentasi | Hari kerja berikutnya | Tim Redaksi |

---

## 3. Prosedur Penanganan Gangguan (Playbook)

### A. `/api/health` Mengembalikan `503` atau Website Kosong (`SEV-1`)
1. Periksa halaman status layanan Google Cloud / Firebase dan Vercel Status.
2. Uji kueri REST Firestore secara langsung dan cek kuota harian di Firebase Console (Spark/Blaze quota read units).
3. Apabila kuota baca harian terlampaui atau trafik melonjak: pastikan endpoint `/api/seo?type=bootstrap` mengembalikan `Cache-Control: public, s-maxage=20, stale-while-revalidate=300` agar CDN Edge Vercel menahan beban pembacaan.
4. Jika gangguan disebabkan oleh rilis terbaru, lakukan **Instant Rollback** di Vercel Dashboard ke deployment stabil sebelumnya.

### B. Kerusakan Data, Penghapusan Salah, atau Perubahan Massal Firestore (`SEV-1`)
1. **Jangan menimpa data tambahan** sebelum kondisi dicatat; hentikan perubahan admin sementara waktu.
2. Untuk artikel terhapus lembut (*soft delete*), cek dahulu folder **Sampah / Arsip** di Dashboard CMS untuk pemulihan instan (`deletedAt = null`).
3. Jika kerusakan massal pada database, pulihkan ekspor terbaru dari Google Cloud Storage ke database staging lebih dulu untuk verifikasi, lalu jalankan pemulihan produksi:
   ```bash
   gcloud firestore import gs://<BACKUP_BUCKET>/<TIMESTAMP> \
     --project=ai-studio-applet-webapp-db9c0 \
     --database=ai-studio-b51a873a-56e9-476c-a859-1a23f17fcccf
   ```
4. Cocokkan jumlah dokumen artikel terbit, kategori, dan akun staf sebelum membuka akses redaksi kembali.

### C. Gagal Login / Akun Super Admin Terkunci (`SEV-2`)
1. Gunakan akun `SUPER_ADMIN` atau `ADMINISTRATOR` cadangan kedua melalui `/admin/login`.
2. Jika lupa password, gunakan alur reset password Firebase Authentication dari Firebase Console (`Authentication → Users`) atau menu **Akun & Password** setelah masuk.
3. Audit daftar peran di koleksi `roles` serta catatan `auditLogs` apabila ada aktivitas login mencurigakan; segera nonaktifkan UID terkait (`active: false`) dan rotasi `ADMIN_SETUP_CODE`, `CRON_SECRET`, serta `FIREBASE_SERVICE_ACCOUNT_JSON`.

### D. Kegagalan Unggah Media / Cloudinary (`SEV-2`)
1. Verifikasi variabel `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, dan `CLOUDINARY_API_SECRET` di Vercel Environment Variables serta kuota akun Cloudinary.
2. Sementara Cloudinary pulih, editor tetap dapat mengunggah gambar artikel terkompresi (≤ 140 KB WebP) karena portal mendukung penyimpanan kompak aman tervalidasi; hanya unggahan PDF laporan sosial yang menunggu layanan object storage pulih.

### E. Gangguan Domain / DNS (`SEV-1`)
1. Cek status domain dan sertifikat TLS di panel registrar DNS serta Vercel Domains.
2. Pastikan record `A` / `CNAME` belum berubah tanpa otorisasi dan aktifkan 2FA berbasis aplikasi autentikator/hardware key di seluruh akun GitHub, Vercel, Google/Firebase, dan registrar domain.

---

## 4. Latihan Uji Pemulihan Berkala (Quarterly Restore Drill)
Minimal **1 kali setiap 3 bulan**:
1. Eksekusi `npm run backup:export` (atau `gcloud firestore export`) dan pastikan file arsip valid.
2. Lakukan uji *import* ke proyek/database Firestore **staging terpisah** (bukan produksi).
3. Catat waktu mulai hingga database staging dapat dibaca kembali oleh aplikasi, lalu perbarui tabel RPO/RTO di Bagian 1 bila diperlukan.

---

## 5. Template Catatan Pasca-Insiden (Post-Mortem)

```markdown
# Laporan Pasca-Insiden — [Tanggal] — [Judul Singkat]
- **Tingkat Keparahan:** SEV-1 / SEV-2 / SEV-3
- **Durasi Gangguan:** [Waktu mulai] – [Waktu pulih] WIB (Total: X menit)
- **Dampak Pengguna/Redaksi:** [Halaman atau layanan yang terdampak]
- **Akar Masalah (Root Cause):** [Penjelasan singkat penyebab teknis]
- **Deteksi:** [Bagaimana gangguan pertama kali diketahui]
- **Langkah Pemulihan:** [Tindakan yang mengembalikan layanan]
- **Tindakan Pencegahan Lanjutan (Action Items):**
  1. [ ] [Perbaikan kode/konfigurasi] — PIC — Tenggat
  2. [ ] [Penambahan alert/test] — PIC — Tenggat
```
