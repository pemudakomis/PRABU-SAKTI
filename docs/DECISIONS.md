# Catatan Keputusan Teknis (DECISIONS)

## 1. Adaptasi Database & Autentikasi ke Firebase Firestore + Firebase Auth
- **Keputusan**: Menggunakan Firebase Firestore (Enterprise Edition) dan Firebase Authentication (Google Sign-In) yang tersedia di lingkungan AI Studio, dengan Express (`server.ts`) untuk endpoint SEO (`/sitemap.xml`, `/news-sitemap.xml`, `/feed.xml`, `/robots.txt`), validasi magic bytes media, dan header keamanan.
- **Alasan**: Pemeriksaan kelayakan Cloud SQL mengembalikan `NO_VALID_PROJECT` pada proyek host saat ini, sehingga protokol platform mengarahkan ke Firebase Firestore + Firebase Auth agar seluruh data tetap persisten secara nyata di cloud dengan kontrol akses RBAC terverifikasi di `firestore.rules`.
- **Alternatif yang ditolak**: Database lokal dalam memori atau SQLite browser yang tidak persisten antarperangkat.

## 2. Pengelolaan Logo Lencana & Keterbacaan Header
- **Keputusan**: Logo resmi (`image_1ff14393.png`) digunakan apa adanya tanpa modifikasi atau pemotongan elemen elang/banner. Karena aset asli berlatar hitam, logo ditempatkan di dalam wadah navy gelap (`#081B3A`) berbentuk bulat agar menyatu rapi tanpa tepi bergerigi. Pada header sticky (tinggi ringkas), lencana ditampilkan berukuran 40x40px berdampingan dengan wordmark HTML `"PRABU SAKTI"` agar terbaca jelas di semua ukuran layar. Lencana berukuran besar ditampilkan penuh pada halaman `/admin/login`, footer, dan `/tentang-kami`.

## 3. Tipografi & Sistem Warna
- **Keputusan**: Menggunakan `Playfair Display` (headline editorial), `Plus Jakarta Sans` (navigasi, UI, dan teks isi artikel 17–18px dengan line-height 1.7 dan lebar 68ch), serta `JetBrains Mono` (`tabular-nums` untuk angka statistik, tanggal WIB, dan tabel admin). Warna aksen emas (`#C8A45D`) digunakan sebagai garis tipis, ikon, dan teks di atas latar navy (`#081B3A`) guna menjaga kontras WCAG 2.2 AA di atas latar putih.

## 4. Penyimpanan Konten Editor Tiptap
- **Keputusan**: Menyimpan `contentHtml` yang sudah disanitasi ketat (`sanitize-html` allowlist H2–H4, daftar, kutipan, tautan aman `rel="noopener noreferrer"`, `figure/figcaption`) bersama `contentJson` Tiptap agar rendering halaman publik cepat tanpa memuat bundle editor Tiptap di rute publik.
