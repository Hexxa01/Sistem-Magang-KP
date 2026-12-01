# API dan data Tahap 1

[Kontrak OpenAPI 3.1](../packages/contracts/openapi.json) memuat metode, parameter, payload, response, dan kode error. Server juga menyajikannya pada `GET /v3/openapi.json`. Regenerasi artefak TypeScript dengan `npm run contract`.

| Area | Endpoint utama | Akses |
|---|---|---|
| Kesehatan | `GET /v3/health`, `GET /v3/health/ready` | Publik |
| Akun | `/v3/auth/register`, `login`, `refresh`, `logout`, `verify`, `reset/request`, `reset`, `mfa`, `me`, `role`, `sessions` | Sesuai akses akun |
| Katalog | `GET /v3/public/master/{resource}`, `/destinations`, `/destinations/{id}`, `/recommendations`, `/map`, `/media/{media}/{variant}` | Publik, versi terbit |
| Kontak/laporan | `POST /v3/public/destinations/{id}/events`, `/reports` | Publik, hanya destinasi terbit |
| Pengajuan | `/v3/partner/applications`, `/profile`, `/invitations/accept` pada prefiks `/v3/partner` | Akun aktif, sumber daya milik akun |
| Lokasi dan konten | `/v3/partner/destinations/{id}`, `/versions/{version}`, `/draft`, `/submit`, `/status`, `/media` relatif terhadap destinasi | Pokdarwis pemilik dan admin untuk koreksi |
| Admin | `/v3/admin/users`, `/organizations`, `/verifications`, `/content`, `/master`, `/reports`, `/audit`, `/invitations` | Super Admin dengan sesi MFA |
| Kerja operasional | `/v3/notifications`, `/v3/analytics/summary` | Pemilik notifikasi dan peran dengan scope statistik |

Jam terjadwal menggunakan waktu dinding WIB. Timestamp kejadian menggunakan ISO 8601 UTC. Harga adalah IDR integer nonnegatif atau null. Klien native menyatakan `X-Rancak-Client: native`, mengirim access token sebagai Bearer, dan mengirim refresh token terbaru pada refresh atau logout. Web menggunakan cookie dan mengirim Origin terdaftar pada permintaan mutasi. Tautan email menempatkan token pada fragment URL agar token tidak ikut pada request awal atau log akses HTTP. Upload menggunakan body biner dan Content-Type yang tepat. Video memerlukan WebVTT dan media baru harus diproses serta diputuskan sebelum dapat terbit.

```mermaid
erDiagram
  USERS ||--o{ USER_ROLES : has
  ROLES ||--o{ USER_ROLES : grants
  USERS ||--o{ SESSIONS : opens
  ROLES ||--o{ SESSIONS : activates
  USERS ||--o{ ACCOUNT_TOKENS : verifies_or_resets
  USERS ||--o{ INVITATIONS : creates
  USERS ||--o{ ORGANIZATION_MEMBERS : joins
  ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : has
  ORGANIZATIONS ||--o| VERIFICATION_REQUESTS : applies
  USERS ||--o{ VERIFICATION_REQUESTS : submits
  VERIFICATION_REQUESTS ||--o{ VERIFICATION_DOCUMENTS : proves
  ORGANIZATIONS ||--o{ DESTINATIONS : owns
  DESTINATIONS ||--|{ CONTENT_VERSIONS : versions
  DESTINATIONS o|--o| CONTENT_VERSIONS : points_to_published
  REGIONS o|--o{ REGIONS : parents
  REGIONS ||--o{ CONTENT_VERSIONS : locates
  CATEGORIES ||--o{ CONTENT_VERSIONS : classifies
  CONTENT_VERSIONS ||--o{ DESTINATION_FACILITIES : has
  FACILITIES ||--o{ DESTINATION_FACILITIES : describes
  CONTENT_VERSIONS ||--o{ OPENING_HOURS : schedules
  CONTENT_VERSIONS ||--o{ DESTINATION_MEDIA : illustrates
  DESTINATIONS ||--o{ OPERATION_STATUS_HISTORY : records
  USERS ||--o{ NOTIFICATIONS : receives
  USERS o|--o{ REPORTS : files
  DESTINATIONS ||--o{ REPORTS : concerns
  DESTINATIONS ||--o{ ANALYTICS_EVENTS : aggregates
  USERS o|--o{ AUDIT_LOGS : acts
  FAQ {
    uuid id PK
    text question
    boolean visible
  }
  BANNERS {
    uuid id PK
    text title
    boolean visible
  }
```

Migrasi SQL dipasang satu kali melalui advisory lock dan dicatat di tabel `migrations`. PostgreSQL memverifikasi foreign key, unique, enum berbasis CHECK, dan longitude/latitude. PostGIS mengindeks lokasi publik. Versi yang disetujui terdahulu disimpan untuk histori. Sumber publik memakai pointer versi yang aktif dan mengabaikan arsip.
