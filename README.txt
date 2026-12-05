REAL PUDAK MEMBER ZONE — STARTER V1
=====================================

ISI
- Website publik V5 di public/index.html
- Member Zone di /member
- Pendaftaran langsung dan login email + password
- Hero acak saat pendaftaran, disimpan permanen di profil
- Absensi rapat satu kali per anggota per rapat
- +100 XP per kehadiran
- Rank: Bronze, Silver, Gold, Platinum, Diamond, Master, Grandmaster
- Leaderboard
- Endpoint admin untuk membuat/menutup rapat dan melihat peserta
- PostgreSQL schema

PENTING
Ini adalah paket aplikasi backend siap dikonfigurasi, bukan layanan yang sudah online.
Belum ada database/hosting yang tersambung karena kredensial server milik organisasi belum tersedia.
Jangan mengumumkan absensi resmi sebelum aplikasi dipasang pada server HTTPS dan diuji.

PERSIAPAN SERVER
1. Siapkan VPS dengan Node.js 20+ dan PostgreSQL.
2. Buat database dan user khusus aplikasi.
3. Jalankan schema.sql pada database.
4. Salin .env.example menjadi .env dan isi DATABASE_URL, JWT_SECRET (acak minimal 32 karakter),
   ADMIN_EMAIL, ADMIN_PASSWORD yang kuat, serta PORT.
5. Jalankan npm install lalu npm start.
6. Pasang reverse proxy HTTPS (misalnya Nginx + Let's Encrypt).
7. Buka https://domain-anda/member untuk Member Zone.

ADMIN
Akun admin pertama dibuat otomatis dari ADMIN_EMAIL dan ADMIN_PASSWORD saat server pertama kali berjalan.
Endpoint:
POST /api/admin/meetings  (buat rapat; admin token)
PATCH /api/admin/meetings/:id (buka/tutup absensi; admin token)
GET /api/admin/meetings/:id/attendees (lihat daftar hadir; admin token)

BATASAN V1 YANG PERLU DIKETAHUI
- Panel UI admin belum dibuat; endpoint admin sudah disediakan.
- Pendaftaran direct berarti akun langsung aktif. Untuk mengurangi akun palsu, gunakan email anggota yang valid
  dan pertimbangkan verifikasi email / kode undangan sebelum penggunaan publik.
- XP V1 hanya diberikan dari kehadiran rapat (+100). Kontribusi lain memerlukan fitur verifikasi admin.
- Foto tidak dikumpulkan.
- Hero yang dipilih acak berupa ID karakter; artwork hero khusus dapat ditambahkan setelah aset final dipilih.
- Password disimpan dalam bentuk hash bcrypt, token login berlaku 7 hari.
