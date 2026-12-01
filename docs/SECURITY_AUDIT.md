# Cakupan audit keamanan

Pengujian Tahap 1 mencakup MFA dan replay TOTP, pencabutan sesi, token reset sekali pakai, CSRF, IDOR lintas organisasi, batas unggahan, privasi dokumen, publikasi media, serta isolasi statistik. Audit dependensi produksi npm setelah pembaruan MapLibre, Nodemailer dan Sharp menghasilkan nol temuan pada pemeriksaan 1 Desember 2026. Cakupan ini berlaku pada komponen dan versi yang diuji.

Untuk penerimaan Tahap 2, tambahkan uji akses langsung terhadap itinerary dan favorit milik akun lain, moderasi ulasan, sertifikasi privat, katalog lintas organisasi serta keluaran artikel yang disanitasi. Catat versi dependensi dan hasil uji negatif pada revisi yang akan dirilis.

[Bukti pengujian](TEST_REPORT_STAGE_1.md) · [Kontrak akses dan model data](API_AND_DATA_STAGE_1.md)
