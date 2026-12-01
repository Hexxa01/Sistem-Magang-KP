# Laporan pengujian Tahap 1

**Keputusan akhir Tahap 1 — BLOCKED.** APK terpasang dan aplikasi terbuka di emulator Android 8.1 (API 27, x86_64) tanpa KVM. Pada pengujian melalui alamat emulator dan melalui ADB reverse, layar eksplorasi terus menampilkan “Layanan belum dapat diakses” setelah dicoba ulang. Profil HTTP Dart mencatat respons 200 dari API dan diagnostik menemukan timeout pada klien. Penyebab timeout belum terisolasi. Alur memilih destinasi dan membuka detail di perangkat belum lulus. Tahap 2 menunggu perbaikan dan uji ulang. iOS berstatus **NOT VERIFIED**.

## Finalisasi 1 Desember 2026 WIB

| Pemeriksaan | Hasil aktual |
|---|---|
| API, PostgreSQL/PostGIS, S3, Mailpit dan worker | `npm test` lulus 12/12. Mencakup MFA, CSRF, verifikasi dan reset, pencabutan sesi, keputusan mitra, IDOR, publikasi bersamaan, isolasi status, penolakan unggahan dan media tinjauan. |
| Web | Build produksi Next.js dan kompilasi NestJS berhasil. Kontrak, lint, dan typecheck lulus. Playwright lulus 3/3, termasuk pemulihan pilihan kategori setelah permintaan master gagal. |
| Aksesibilitas dan layout | Beranda, eksplorasi, detail, masuk dan FAQ diperiksa pada 360, 390, 768 dan 1280 px. Seluruh 20 kombinasi muat tanpa gulir horizontal. Sepuluh pemindaian axe pada 360 dan 1280 px menghasilkan nol temuan pada aturan WCAG A/AA yang diuji. |
| Dependensi | `npm audit --omit=dev` melaporkan 0 kerentanan setelah memperbarui MapLibre GL JS 6.20.0, Nodemailer 10.6.2 dan Sharp 0.35.6. Email SMTP, peta dan transkode diuji pada versi baru. |
| Migrasi, seed dan pemulihan | Migrasi dan seed dijalankan ulang. Kedua checksum arsip cocok. Recovery drill memulihkan 17 destinasi dengan pointer versi terbit, termasuk arsip uji, dan membaca kembali objek media terkait. |
| Flutter | `flutter pub get --enforce-lockfile` berhasil. `flutter analyze` tanpa temuan. `flutter test --dart-define=TEST_LIVE=true --dart-define=API_URL=http://127.0.0.1:4000/v3` lulus 3/3. Dua tes memanggil API nyata. Satu mendaftarkan akun unik, membuka tautan Mailpit, login, memulihkan sesi, lalu memeriksa akses setelah logout. Secure storage pada tes host menggunakan implementasi uji. |
| Diagnostik toolchain | `flutter doctor -v` mendeteksi Flutter 3.38.9, Dart 3.10.8, SDK Android 36 dan emulator 36.3.10. Doctor memberi peringatan kanal SDK pada image, lisensi opsional, alat desktop dan beberapa host jaringan. Endpoint distribusi Android SDK, checksum Gradle dan pub.dev merespons HTTP 200. |
| APK Android debug | `flutter build apk --debug` lulus dalam 442,3 detik dengan repositori mesin SDK lokal. `apksigner verify --verbose` lulus untuk skema v2. `aapt dump badging` mengonfirmasi Rancak Trip 1.0.0+1, minSdk 24, targetSdk 36 dan ABI armeabi-v7a, arm64-v8a, x86_64. |
| iOS | **NOT VERIFIED**. Runner, Podfile, konfigurasi plugin, build simulator dan XCTest startup tersedia untuk CI macOS. Belum ada hasil eksekusi Xcode. |

## Pengujian awal 30 November 2026 WIB

**Status pada pengujian awal: BLOCKED.** Pengujian API, web, dan pemulihan lokal lulus. Build APK memerlukan akses ke artefak mesin Android Flutter. Tahap 2 menunggu gate.

Pengujian dilakukan pada 30 November 2026 (WIB) di Codex Cloud Linux. Stack uji memakai Node 24, Flutter 3.38.9, PostgreSQL 16/PostGIS, SeaweedFS, Mailpit, worker Sharp/FFmpeg, dan Chromium terpasang. Dataset pengembangan berisi enam destinasi DEMO serta fixture sintetis yang terpisah dari data pengelola.

| Perintah atau pemeriksaan | Hasil |
|---|---|
| `npm run contract`, `npm run lint`, `npm run typecheck`, `npm run build` | Lulus. OpenAPI dan tipe terbangkitkan, TypeScript API dan build produksi web berhasil. |
| `bash infra/run.sh migrate`, `bash infra/run.sh seed` | Lulus. Migrasi diterapkan dan dijalankan ulang serta seed lokal dimuat. |
| `curl -fsS http://127.0.0.1:4000/v3/health/ready` | Lulus. Akses DB dan bucket privat berhasil. `/v3/openapi.json` juga merespons. |
| `npm test` dengan DB, S3, SMTP, dan worker berjalan | 12 lulus, 0 gagal, 0 dilewati. |
| `TEST_CHROMIUM=/usr/bin/chromium TEST_SCREENSHOTS=docs/screenshots npx playwright test` | 2 lulus, 0 gagal, 0 dilewati. Pengujian meliputi viewport 360/390/768/1280 px, fokus keyboard, axe WCAG A/AA pada beranda, pencarian, FAQ, laporan, alur login/pengajuan, publikasi, pin, dan atribut tautan kontak eksternal. |
| Image Docker dan profil `app` | Build lulus. API container mencapai kesiapan dan mengembalikan destinasi. Worker container berjalan sebagai pengguna `node` dengan FFmpeg tersedia. Keduanya diperiksa bergantian karena kapasitas VFS Docker di lingkungan uji. |
| `bash infra/run.sh admin` | Lulus, CLI membuat enrolmen TOTP untuk akun uji dengan kata sandi dari stdin. MFA diperlukan dan replay ditolak dalam tes API. |
| `bash infra/backup.sh .rancak/recovery-stage-1` dan `bash infra/restore-drill.sh .rancak/recovery-stage-1` | Lulus. Dua checksum cocok, 10 destinasi dengan pointer versi terbit termasuk arsip uji dipulihkan ke database kosong, dan objek media yang dirujuk dapat dibaca dari storage hasil restore. |
| Verifikasi file Git | `.env`, berkas bootstrap uji, dan properti SDK diabaikan. Pemindaian file kandidat Git tidak menemukan nilai PostgreSQL, S3, atau kunci MFA yang dibuat untuk pengujian. |
| `flutter analyze --no-pub` dan `dart format --set-exit-if-changed lib test` | Lulus. Analyzer tidak menemukan masalah dan format sesuai. |
| `flutter test --no-pub --dart-define=TEST_LIVE=true --dart-define=API_URL=http://127.0.0.1:4000/v3` | 2 lulus. Widget smoke memakai HTTP fixture, dan tes terpisah membaca katalog serta detail dari API yang berjalan. |
| `flutter build apk --debug --no-pub` | Terblokir pada `:app:checkDebugAarMetadata`. Proxy memberi HTTP 403 untuk `io.flutter:flutter_embedding_debug` dan artefak ABI mesin di `storage.googleapis.com`. |
| Build dan perangkat iOS | Belum dijalankan. Lingkungan Linux tidak memiliki macOS/Xcode. CI memuat job simulator iOS untuk runner macOS. |
| Uji perangkat Android/iOS, TalkBack/VoiceOver, intent dan signing | Belum dijalankan. Pengujian browser menangani semantik dasar, nama kontrol dan keyboard. Uji browser memeriksa URL telepon dan WhatsApp menggunakan data pengujian. |

## Cakupan API dan data

- Publikasi. Tamu hanya melihat versi terbit, hasil filter stabil, rekomendasi mengecualikan lokasi tutup, draf dan media menunggu tetap privat. Persetujuan bersamaan menghasilkan satu respons 201 dan satu 409.
- Akun. Verifikasi SMTP, email unik, reset sekali pakai, sesi lama dicabut, refresh berotasi, sesi dapat dicabut, MFA anti-replay, CSRF cookie Origin, dan 429 untuk percobaan reset berlebih.
- Mitra. Pengajuan mandiri, undangan dan penggunaan ulang ditolak, ketiga jenis mitra, mulai tinjauan, revisi, penolakan, persetujuan, penangguhan, dan akses privat untuk bukti.
- Destinasi. IDOR lintas Pokdarwis, koordinat dan tautan Google Maps yang tidak valid, konflik edit draf, riwayat dan pembatalan, status tutup membutuhkan alasan dan langsung terlihat. Review revisi tidak menimpa status baru.
- Media. Signature palsu dan ukuran berlebih ditolak. Worker menghasilkan thumbnail WebP, transkode MP4, serta akses range dan caption setelah review.
- Statistik dan laporan. Tayangan dan klik berasal dari data uji yang dikirim ke API. Pengguna dari organisasi lain tidak mendapat statistik atau notifikasi privat.

Sampel kinerja lokal untuk `GET /v3/public/destinations?limit=20` menghasilkan p95 **220,9 ms** pada 60 permintaan, konkurensi empat, dan tujuh baris terbit pada saat ukur. Angka ini adalah pengukuran lokal dengan data kecil.

## Kendala pada pengujian awal

Pembatasan jaringan cloud teramati aktif, dan domain resmi Flutter belum ada dalam allowlist berjalan. Penambahan `storage.googleapis.com` telah disimpan sebagai draft pengaturan environment. Tinjau dan simpan perubahan untuk lingkungan uji, lalu ulangi build APK setelah akses aktif. Publikasi environment diperlukan agar konfigurasi tersebut tersedia untuk tugas berikutnya. Pengujian aplikasi di perangkat dan pengisian dataset resmi tetap menjadi prasyarat rilis.
