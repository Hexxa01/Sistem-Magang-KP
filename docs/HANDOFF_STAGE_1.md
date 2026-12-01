# Handoff Tahap 1 — Rancak Trip 3.0

**Keputusan akhir Tahap 1 — BLOCKED.** APK terpasang dan aplikasi terbuka di emulator Android 8.1 (API 27, x86_64) tanpa KVM. Pada pengujian melalui alamat emulator dan melalui ADB reverse, layar eksplorasi terus menampilkan “Layanan belum dapat diakses” setelah dicoba ulang. Profil HTTP Dart mencatat respons 200 dari API dan diagnostik menemukan timeout pada klien. Penyebab timeout belum terisolasi. Alur memilih destinasi dan membuka detail di perangkat belum lulus. Tahap 2 menunggu perbaikan dan uji ulang. iOS berstatus **NOT VERIFIED**.

Pada uji ulang APK setelah perubahan pemuatan tab, pemeriksaan antarmuka mengalami timeout dan Android menampilkan dialog “Rancak Trip isn't responding” di beranda. Alur eksplorasi hingga detail belum terverifikasi pada APK ini.

## Stack dan struktur

| Lokasi | Tanggung jawab |
|---|---|
| `apps/web` | Next.js TypeScript, katalog dan detail SSR, form akun, dasbor Pokdarwis dan Super Admin, MapLibre |
| `apps/api/src` | NestJS REST `/v3`, sesi, RBAC, validasi Zod, audit, worker Sharp/FFmpeg |
| `apps/api/migrations` | PostgreSQL 16, PostGIS, versi konten, status, media, penerapan migrasi lewat advisory lock |
| `apps/mobile` | Flutter Android/iOS, secure storage, katalog, peta, akun, notifikasi, FAQ, laporan dan onboarding |
| `packages/contracts` | OpenAPI 3.1, generator dan tipe TypeScript untuk klien |
| `infra` | Docker Compose, SeaweedFS kompatibel S3, Mailpit, pengaturan lokal, backup dan recovery drill |
| `tests` dan `apps/mobile/test` | Tes unit, integrasi API, E2E Chromium dan smoke Flutter |

Ikuti [README untuk setup](../README.md), termasuk pembuatan akun Super Admin lokal lewat CLI, TOTP, dan registrasi email wisatawan via Mailpit. CLI membuat akun admin lokal dengan kata sandi yang ditentukan operator. Gunakan alamat uji yang berbeda untuk berperan sebagai Pokdarwis, UMKM, atau pemandu. Seed contoh diaktifkan dengan perintah terpisah dan ditolak jika `NODE_ENV=production`.

Migrasi dicatat di tabel `migrations`. `001_core.sql` membangun model, `002_mfa_replay.sql` menambah proteksi replay TOTP dan indeks, dan `003_draft_revision.sql` menambah versi edit draf dan status batal. [Referensi API dan ERD](API_AND_DATA_STAGE_1.md) mencakup kontrak endpoint, model relasi dan IDR/UTC. [ADR 0001](ADR/0001-stage-1.md) mencatat arsitektur dan default. [Catatan aset](ASSETS_STAGE_1.md) mencatat asal ilustrasi dan peta.

## Status fitur

| Cakupan | Hasil implementasi |
|---|---|
| M01 | Registrasi, verifikasi email, reset satu kali, login, logout, profil, ganti peran, pencabutan sesi, rotasi refresh, MFA admin dan CLI bootstrap |
| M02/M03 | Beranda, rekomendasi dengan alasan, pencarian dan filter, halaman detail SEO. Data contoh berlabel DEMO |
| M04 | MapLibre dari peta dasar Natural Earth, pin dari koordinat terbit, pilihan pin dan daftar, lokasi opsional, tautan Google Maps tervalidasi |
| M07 | Pokdarwis, UMKM, pemandu, undangan kedaluwarsa sekali pakai, bukti privat, antrean, keputusan, penangguhan dan notifikasi |
| M08/M11/M12 | Draf yang dapat disunting/dibatalkan, pratinjau, histori, foto/video/caption, thumbnail, keputusan per media, versi terbit dan status terpisah |
| M16 | Telepon dan WhatsApp dari kontak terbit, pencatatan klik agregat |
| M17 | Notifikasi dibaca/belum, FAQ yang dikelola admin, dan pengaduan informasi destinasi |
| M18 | Akun/role, organisasi, verifikasi, konten/diff, arsip, koreksi dengan audit, master data, banner, laporan, audit |
| M19 | Hitungan DB untuk pengguna, mitra, destinasi, tayangan dan klik, dengan scope organisasi |
| M20 | Otorisasi dan IDOR, rate limit, upload tervalidasi, audit append-only, backup database dan objek serta recovery drill |

Dasbor mitra native membuka dasbor responsif melalui peramban. Pendaftaran dan pemulihan akun native terhubung ke API. Tautan email membuka web, sementara layar native dapat menerima token dari tautan.

## Finalisasi 1 Desember 2026 WIB

- **API dan keamanan.** MapLibre GL JS, Nodemailer dan Sharp diperbarui setelah audit. Audit dependensi produksi melaporkan nol temuan. Sebanyak 12 tes API dan integrasi lulus dengan PostgreSQL, S3, SMTP serta worker aktif. Backup dikembalikan ke database terpisah dan objek media hasil restore terbaca.
- **Web.** Filter kategori dari tautan tetap terpilih saat opsi dimuat atau dicoba ulang. Kolom pencarian mendapat satu baris penuh pada layar sempit, dan tautan formulir akun lebih mudah disentuh. Tiga alur Playwright lulus pada build produksi. Audit lima halaman mencakup empat lebar layar. Identitas gonjong, palet hutan–krem–emas, judul editorial, label ilustrasi dan label DEMO terlihat pada tangkapan layar. [Eksplorasi 360 px](screenshots/eksplorasi-360.png) · [Detail 1280 px](screenshots/detail-1280.png)
- **Flutter.** Batas waktu HTTP mencakup pengiriman permintaan sampai penerimaan badan respons. Pilihan filter dapat dimuat ulang setelah gangguan. Tiga tes lulus, termasuk katalog dari API dan sesi akun baru yang diverifikasi melalui Mailpit. Enam entri DEMO berasal dari database pengembangan. Klien produksi menggunakan API yang dikonfigurasi melalui `API_URL`.
- **iOS — NOT VERIFIED.** Konfigurasi CocoaPods dan CI macOS menyiapkan build simulator serta XCTest yang memastikan Runner memuat FlutterViewController. Hasil XCTest akan disimpan sebagai artefak CI. Linux ini tidak memiliki Xcode.

## Operasi dan penerimaan

**APK debug berhasil dibangun dan tanda tangan v2 terverifikasi.** Berkas berukuran 219.304.347 byte. Paket Android bernama `id.rancaktrip.rancak_trip` dengan versi 1.0.0+1, minSdk 24 dan targetSdk 36. [Unduh app-debug.apk](../apps/mobile/build/app/outputs/flutter-apk/app-debug.apk)

SHA-256:
```text
1fe04336a507c24d93d6a3ed5a6ce6f7d1d5b8c1a877609500d72bb9588db066
```

Gradle menggunakan Java, Android SDK, NDK 28.2.13676358 dan CMake 3.22.1. Akses langsung ke POM di `storage.googleapis.com` masih ditolak proxy. SDK Flutter 3.38.9 yang terpasang sudah berisi bytecode dan pustaka native untuk ketiga ABI. Skrip lokal memverifikasi kesamaan 417 kelas embedding di tiap ABI, mengemas kembali pustaka asli, dan menggunakan generator POM dari sumber engine revisi `587c18f873` untuk mempertahankan dependensi AndroidX. TLS dan validasi tanda tangan tetap aktif. CI dengan akses ke Google Storage memakai distribusi Maven standar.

Untuk mereproduksi build dari cache SDK yang telah diisi dengan `flutter precache --android`, jalankan dari root checkout Linux. `FLUTTER_ROOT` menunjuk ke SDK Flutter 3.38.9 dengan sumber engine dan tiga JAR debug. Gunakan direktori keluaran baru. APK terakhir memakai loopback perangkat melalui ADB reverse. Build awal memakai 10.0.2.2.

```bash
cache_dir=$(mktemp -d)
python3 infra/flutter-debug-cache.py "$FLUTTER_ROOT" "$cache_dir"
cd apps/mobile
flutter pub get --enforce-lockfile
adb reverse tcp:4000 tcp:4000
adb reverse tcp:3000 tcp:3000
FLUTTER_STORAGE_BASE_URL="file://$cache_dir" flutter build apk --debug --dart-define=API_URL=http://127.0.0.1:4000/v3 --dart-define=WEB_URL=http://127.0.0.1:3000
```



Jalankan `bash infra/backup.sh .rancak/backup-lokal` setelah transaksi aplikasi berhenti dan worker idle. Skrip menyimpan dump kustom PostgreSQL, snapshot volume S3 dan checksum. `bash infra/restore-drill.sh .rancak/backup-lokal` memulihkan arsip ke database kosong dan storage Compose sementara, lalu memeriksa baris serta objek media yang dirujuk. Gunakan arsip yang dibuat dari lingkungan nonproduksi setelah tes integrasi untuk memastikan ada media terproses. Simpan konfigurasi dan kunci MFA produksi di penyimpanan rahasia yang terpisah dari arsip.

- [Tangkapan layar beranda 1280 px](screenshots/beranda-1280.png)
- [Tangkapan layar beranda 390 px](screenshots/beranda-390.png)
- [Laporan pengujian, gate, dan blocker](TEST_REPORT_STAGE_1.md)

## Backlog dan kontrak

- Lengkapi master kabupaten/kota dan hirarki di Sumatera Barat dari dataset pemerintah yang diverifikasi sebelum publikasi. Lengkapi tarif, jam, alamat, koordinat, status, kontak dan media hanya dari pengelola/sumber yang berwenang.
- Validasi TalkBack/VoiceOver, izin perangkat, pemutar video, intent eksternal dan signing pada perangkat Android/iOS. Gunakan origin HTTPS, SMTP TLS, S3 produksi, pembatasan akses bucket, logging dan retensi, serta backup terjadwal sebelum rilis. Evaluasi p95 pada beban representatif.
- Pertahankan otorisasi di server, scope organisasi, token tunggal/rotasi dan MFA admin. Detail publik harus melewati pointer versi terbit dan filter arsip. Status operasional selalu memiliki revision tersendiri dan tidak berubah karena review konten.
- Pertahankan respons versioned `/v3`, IDR integer, timestamp UTC, dan pembatasan media/dokumen. Jangan ubah respons rating atau aktifkan menu Tahap 2 sebelum gate menerima hasil pengujian.
