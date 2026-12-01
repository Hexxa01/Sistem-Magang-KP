# Matriks modul Rancak Trip

Status pada awal evaluasi Tahap 2, 1 Desember 2026. Kolom bukti merujuk pada pengujian Tahap 1. Modul lanjutan menunggu penerimaan alur Android dan keputusan gate.

| Modul | Status | Bukti atau pekerjaan tersisa |
|---|---|---|
| M01 Akun | Teruji pada API dan web | Registrasi, verifikasi email, reset, MFA dan pencabutan sesi |
| M02 Beranda dan eksplorasi | Terblokir pada Android | API dan web lulus. Layar APK mencapai timeout |
| M03 Detail destinasi | Parsial | Web dan klien Dart host lulus. Navigasi perangkat menunggu M02 |
| M04 Peta | Parsial | Sinkronisasi pin dan daftar teruji pada web |
| M05 Trip Planner | Parsial | Filter rekomendasi tersedia. Itinerary privat multi-hari belum diimplementasikan |
| M06 Favorit | Belum diimplementasikan | Penyimpanan dan otorisasi per wisatawan |
| M07 Verifikasi mitra | Teruji pada API dan web | Pengajuan, keputusan admin, undangan dan penangguhan |
| M08 Pokdarwis | Tersedia pada dasbor web | Draf destinasi, revisi dan publikasi |
| M09 UMKM | Parsial | Onboarding tersedia. Katalog dan profil publik menunggu Tahap 2 |
| M10 Pemandu | Parsial | Onboarding tersedia. Layanan, bahasa dan wilayah menunggu Tahap 2 |
| M11 Galeri | Teruji untuk destinasi | Validasi media, privasi sebelum publikasi, thumbnail dan transkode |
| M12 Operasional | Teruji untuk destinasi | Pembaruan status terpisah dari persetujuan revisi |
| M13 Ulasan | Belum diimplementasikan | Kepemilikan, moderasi dan agregat rating |
| M14 Event | Belum diimplementasikan | Kalender, pembatalan dan persetujuan publikasi |
| M15 Berita dan budaya | Belum diimplementasikan | Artikel bersumber, kategori dan detail |
| M16 Kontak eksternal | Parsial | Tautan destinasi teruji di web. Perlu perluasan untuk UMKM dan pemandu |
| M17 Bantuan | Parsial | Notifikasi, FAQ dan laporan destinasi tersedia |
| M18 Administrasi | Parsial | Antrean dan audit Tahap 1 tersedia. Konten Tahap 2 belum tercakup |
| M19 Analitik | Parsial | Hitungan dan statistik destinasi teruji. Interaksi modul baru menunggu implementasi |
| M20 Keamanan | Parsial | Isolasi organisasi, uji negatif, backup dan restore Tahap 1 teruji. Modul baru memerlukan audit tersendiri |

[Laporan uji Tahap 1](TEST_REPORT_STAGE_1.md) · [Kriteria penerimaan Tahap 2](../TAHAP_2.md)
