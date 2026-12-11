# Deploy ke Render (gratis)

1. Buat repo GitHub, upload semua isi folder ini (server.js, package.json, folder public). File `.gitignore` sudah menjaga orders.json dan uploads tidak ikut terupload.
2. Di render.com: New > Web Service > pilih repo kamu.
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance type: Free
3. Isi Environment Variables:
   - `DISCORD_WEBHOOK_URL` = URL webhook Discord
   - `SELLER_USERNAME` = username Roblox kamu
   - `SITE_URL` = alamat situs dari Render (contoh https://nama-kamu.onrender.com)
4. Klik Deploy. Saat server menyala, Discord menerima pesan "Server menyala". Kalau pesan itu tidak muncul, cek tab Logs di Render.
5. Opsional: daftar di UptimeRobot (gratis), buat monitor HTTP ke `https://alamat-kamu/health` tiap 5 menit supaya server tidak tidur.

Catatan: disk di paket gratis bersifat sementara. Pesanan dan bukti bayar bisa hilang saat server restart, redeploy, atau tidur. Karena itu semua order dan bukti bayar juga dikirim ke Discord sebagai arsip.

# Mengelola pesanan lewat Discord (tanpa halaman admin)

1. Buka discord.com/developers/applications, New Application. Catat **Application ID** dan **Public Key** (General Information).
2. Menu Bot: Reset Token, salin tokennya (hanya untuk langkah 5, jangan dibagikan).
3. Undang ke servermu (ganti APP_ID): `https://discord.com/oauth2/authorize?client_id=APP_ID&scope=applications.commands`
4. Di Render tambahkan Environment Variables: `DISCORD_PUBLIC_KEY` (Public Key tadi) dan `SELLER_DISCORD_IDS` (ID akun Discord kamu; aktifkan Developer Mode, klik kanan profilmu, Copy User ID). Deploy ulang.
5. Dari PC kamu, jalankan sekali: `set DISCORD_APP_ID=...`, `set DISCORD_BOT_TOKEN=...`, `set DISCORD_GUILD_ID=...` (ID servermu), lalu `node register-commands.js`.
6. Di Developer Portal, isi **Interactions Endpoint URL** dengan `https://alamat-kamu/discord` lalu Save. Discord akan memverifikasi, jadi server harus sedang menyala.

Perintah: `/pesanan`, `/chat order:1001`, `/balas order:1001 pesan:...`, `/status order:1001 status:...`
