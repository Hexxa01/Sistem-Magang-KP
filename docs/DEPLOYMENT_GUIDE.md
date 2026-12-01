# Persiapan deployment

**Deployment produksi menunggu gate aplikasi.** Setup pengembangan memerlukan Node, Flutter, PostgreSQL/PostGIS, storage kompatibel S3, worker media dan SMTP. README memuat perintah Compose, migrasi, seed contoh dan bootstrap admin. [Panduan menjalankan layanan](../README.md)

Untuk staging, gunakan database, bucket privat dan kredensial terpisah. Konfigurasikan origin HTTPS, URL API, SMTP TLS serta kunci MFA sebelum memulai API dan worker. Ambil backup sebelum migrasi dan uji restore ke database serta bucket terisolasi. Jalankan readiness, regresi autentikasi, publikasi dan pembacaan media dengan akun uji. Seed demonstrasi hanya untuk pengembangan.

Jika migrasi atau pemeriksaan integritas gagal, hentikan penulisan dan validasi hasil pemulihan terisolasi sebelum membuka layanan. Build distribusi Android memerlukan signing rilis dan URL backend yang dapat dijangkau perangkat. Build iOS memerlukan validasi macOS/Xcode. [Backup, restore dan build debug](HANDOFF_STAGE_1.md)
