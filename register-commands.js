// Jalankan SEKALI dari PC kamu untuk mendaftarkan perintah ke Discord:
//   set DISCORD_APP_ID=...  set DISCORD_BOT_TOKEN=...  set DISCORD_GUILD_ID=...
//   node register-commands.js
const { DISCORD_APP_ID: app, DISCORD_BOT_TOKEN: token, DISCORD_GUILD_ID: guild } = process.env;
const c = (name, value) => ({ name, value });
const order = { type: 4, name: "order", description: "Nomor order", required: true };
const commands = [
  { name: "pesanan", description: "Lihat 10 pesanan terakhir" },
  { name: "chat", description: "Lihat chat sebuah pesanan", options: [order] },
  { name: "balas", description: "Balas chat pembeli", options: [order, { type: 3, name: "pesan", description: "Isi pesan", required: true, max_length: 500 }] },
  { name: "status", description: "Ubah status pesanan", options: [order, { type: 3, name: "status", description: "Status baru", required: true,
    choices: [c("Dibayar, diproses", "processing"), c("Selesai", "done"), c("Dibatalkan", "cancelled"), c("Menunggu pembayaran", "awaiting_payment"), c("Memeriksa pembayaran", "verifying")] }] }
].map(x => ({ ...x, default_member_permissions: "8" })); // 8 = hanya administrator yang melihat perintah

(async () => {
  if (!app || !token) return console.error("Isi DISCORD_APP_ID dan DISCORD_BOT_TOKEN dulu.");
  const base = `https://discord.com/api/v10/applications/${app}`;
  const url = guild ? `${base}/guilds/${guild}/commands` : `${base}/commands`;
  const r = await fetch(url, { method: "PUT", headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(commands) });
  console.log(r.ok ? "Perintah terdaftar." : `Gagal: ${r.status} ${await r.text()}`);
})();
