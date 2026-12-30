# Stray Study Nihongo — Android APK

Aplikasi Android **Stray Study Nihongo** yang dibangun menggunakan **Capacitor 8 + React 18 + Vite + Tailwind CSS**, bersumber dari konten website [`strayy2000/stray-study-nihongo`](https://github.com/strayy2000/stray-study-nihongo).

## Fitur Utama
- **Tampilan Ocean Clean:** margin rapat (`~14dp`), bottom bar 4 tab (`Beranda · Kotoba · Bunpou · Simulasi`), mendukung 4 tema warna (`Blue`, `Dark`, `Green`, `Purple`).
- **Konten Lengkap JLPT (7.504 Kosakata & 349 Pola Bunpou):**
  - `N4` — **Minna** (`Bab 26–50`, 1.154 kata) & **Egg** (`Hari 1–15`, 757 kata), Bunpou 25 bab (104 pola).
  - `N3` — 22 Hari (2.159 kata), Bunpou 13 bab (110 pola).
  - `N2` — 35 Hari (3.434 kata), Bunpou 15 bab (135 pola).
  - `N5` & `N1` ditampilkan terkunci (*segera hadir* sambil menunggu materi selesai).
- **Target JLPT Otomatis:** hitung mundur otomatis Minggu pertama bulan Juli & Desember (plus opsi tanggal custom), kalkulasi pace harian otomatis, dan **Pengingat Harian** (notifikasi Android).
- **Ketuk Kosakata → Contoh Kalimat:** mengetuk baris kosakata di Daftar Kotoba atau hasil Pencarian Global langsung membuka **sisi belakang Flashcard** (2 contoh kalimat berfurigana + terjemahan Indonesia).
- **Pencarian Global:** cari kosakata & pola bunpou lintas level (`N4 / N3 / N2`).
- **Audio Pengucapan Jepang (`ja-JP`):** tombol speaker untuk kata & contoh kalimat (kecepatan normal `1.0x` atau pelan `0.8x`).
- **Kata Sulit & Riwayat Skor:** kata yang ditandai *Ulangi* atau salah di simulasi otomatis masuk daftar **Kata Sulit**; seluruh hasil Simulasi Resmi & Latihan Otomatis tersimpan di **Riwayat Skor**.
- **Sinkronisasi Firebase 2 Arah:** login menggunakan akun yang sama persis dengan website (`U1`, `U2`, atau akun lain / daftar baru) agar data hafalan lama tetap tersambung. Fitur baru APK disimpan terpisah di cabang `apk_sync/user_data/`.

## Struktur Data
Seluruh data hasil ekstraksi disimpan di `public/data/` sehingga APK dapat dibangun tanpa perlu mengunduh ulang halaman HTML sumber.

## Build Lokal
```bash
npm ci
npm run build
npx cap sync android
cd android
chmod +x gradlew
./gradlew assembleDebug
```
File APK hasil build berada di `android/app/build/outputs/apk/debug/app-debug.apk`.

## Download Langsung APK (Tanpa `.zip`)
Setiap push ke branch `main` (atau dijalankan manual lewat **Run workflow**), workflow **Build Android APK** (`.github/workflows/build-apk.yml`) otomatis meng-compile dan memperbarui file APK langsung di GitHub Releases:

- **Download 1 klik (`.apk` langsung):** https://github.com/strayy2000/stray-study-nihongo-apk/releases/latest/download/StrayStudyNihongo.apk
- **Halaman Releases:** https://github.com/strayy2000/stray-study-nihongo-apk/releases/latest

*(Cadangan: artifact `.zip` juga tetap tersedia di tab **Actions → Build Android APK → Artifacts**.)*
