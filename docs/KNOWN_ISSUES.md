# Kendala yang masih terbuka

| Prioritas | Dampak | Bukti penutupan yang diperlukan |
|---|---|---|
| P0 | Katalog Android mengalami timeout di emulator API 27 dengan emulasi perangkat lunak | APK menampilkan nama dari katalog API dan membuka detail ID yang sama. Simpan bukti pada perangkat |
| Validasi platform | Build dan XCTest iOS berstatus NOT VERIFIED | Hasil job macOS dengan Xcode dan simulator |
| Data sebelum rilis | Master wilayah dan informasi destinasi belum lengkap dan terverifikasi | Verifikasi dataset pemerintah serta persetujuan pengelola atas lokasi, kontak, jam dan tarif |
| Environment | Akses langsung ke repositori mesin Flutter mendapat 403 pada pemeriksaan sebelumnya | Build Gradle melalui distribusi resmi atau reproduksi dari SDK lokal sesuai handoff |

[Handoff teknis dan langkah reproduksi](HANDOFF_STAGE_1.md)
