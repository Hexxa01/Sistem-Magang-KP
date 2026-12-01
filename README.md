# Rancak Trip 3.0

Panduan wisata Sumatera Barat dengan katalog publik, pengajuan mitra, dan review destinasi oleh Super Admin. Implementasi ini mencakup Tahap 1.

## Mulai dari checkout bersih

Setup lokal memerlukan Node.js 24, npm, Docker Compose v2, OpenSSL, FFmpeg dan Bash. Aplikasi native menggunakan Flutter 3.38.9.

```bash
npm ci --cache .rancak/npm-cache
bash infra/local-env.sh
docker compose --env-file .env -f infra/compose.yaml up -d --wait db storage mail
bash infra/run.sh migrate
bash infra/run.sh seed
```

Jalankan tiga proses ini di terminal terpisah dari root.

```bash
bash infra/run.sh worker
bash infra/run.sh api
bash infra/run.sh web
```

Buka aplikasi web pada port 3000. API ada pada port 4000, mail lokal pada port 8025, S3 pada port 9000, dan PostgreSQL pada port 5434. Pastikan API, migrasi, serta bucket privat siap dengan `curl -fsS http://127.0.0.1:4000/v3/health/ready`. Untuk menjalankan API dan worker di Compose, gunakan profil `app` setelah membuat `.env`. Web tetap dijalankan dari workspace Node.

Jika build container berada di balik CA organisasi, mount sertifikat tepercaya sebagai secret BuildKit. Sertifikat tidak ikut dalam layer image.

```bash
docker build --secret id=registry_ca,src="$CODEX_PROXY_CERT" \
  -t rancak-trip-api:local -f infra/Dockerfile .
docker compose --env-file .env -f infra/compose.yaml --profile app up -d --no-build api worker
```

Jalankan API hanya sekali pada port host yang sama.

Seed hanya untuk lokal, idempoten, dan memberi label DEMO pada enam contoh. Data harga, kontak, jam, dan koordinat contoh kosong. Pengguna baru harus memverifikasi email melalui Mailpit. Untuk Pokdarwis, UMKM, dan pemandu, gunakan halaman Pengajuan mitra sesudah login atau undangan dari admin.

### Super Admin lokal

Jalankan dari root. Pilih kata sandi unik dengan minimal 12 karakter melalui input tersembunyi.

```bash
read -rsp 'Kata sandi Super Admin: ' admin_password
printf '\n'
printf '%s' "$admin_password" | ADMIN_EMAIL=admin@example.test bash infra/run.sh admin
unset admin_password
```

Simpan kunci autentikator yang ditampilkan sekali ke aplikasi TOTP. Masuk dengan email, kata sandi, dan kode MFA. Buat akun wisatawan dengan daftar mandiri menggunakan alamat berbeda. Contoh email berdomain `.test` hanya untuk Mailpit lokal.

### Mobile

```bash
cd apps/mobile
flutter pub get --enforce-lockfile
flutter run --dart-define=API_URL=http://10.0.2.2:4000/v3 \
  --dart-define=WEB_URL=http://10.0.2.2:3000
```

Alamat di atas untuk emulator Android. Untuk simulator iOS atau perangkat, set alamat yang dapat dijangkau dan gunakan HTTPS untuk build distribusi. Alur dasbor mitra selanjutnya dibuka di peramban dan memakai login web tersendiri. Ubah `MAP_STYLE_URL` untuk penyedia peta yang disetujui, atau biarkan gaya peta dasar lokal. Pengaturan web adalah `NEXT_PUBLIC_MAP_STYLE_URL`. Nilai kosong menonaktifkan peta dan mempertahankan daftar.

### Pemeriksaan

```bash
npm run contract
npm run lint
npm run typecheck
npm run build
set -a
source .env
set +a
npm test
npx playwright install chromium
npx playwright test
```

Pengujian API dan browser memerlukan layanan lokal, seed, FFmpeg dan storage worker. Gunakan database pengujian. Tes menciptakan pengguna, org, dan dokumen fiktif, dan mengarsipkan destinasi yang diterbitkan. Untuk Flutter, jalankan `flutter analyze`, `flutter test`, dan `flutter build apk --debug` dari `apps/mobile`.

- [Handoff Tahap 1](docs/HANDOFF_STAGE_1.md)
- [Laporan tes dan gate](docs/TEST_REPORT_STAGE_1.md)
- [Referensi API dan ERD](docs/API_AND_DATA_STAGE_1.md)
- [Keputusan arsitektur](docs/ADR/0001-stage-1.md)
