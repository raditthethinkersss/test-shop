// Jalankan (Windows cmd):
//   set DISCORD_PUBLIC_KEY=public-key-aplikasi-discord
//   set SELLER_DISCORD_IDS=id-akun-discord-kamu
//   set DISCORD_WEBHOOK_URL=url-webhook-kamu
//   node server.js
// Butuh: npm install express  dan Node.js 18 ke atas.
const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const app = express();
app.use(express.json({ limit: "3mb", verify: (req, res, buf) => { req.rawBody = buf; } })); // 3 MB supaya bukti bayar (maks 2 MB) muat
// Hanya isi folder "public" yang bisa dibuka dari browser. Jangan taruh file rahasia di sana.
app.use(express.static(path.join(__dirname, "public")));

const WEBHOOK_URL = process.env.DISCORD_WEBHOOK_URL;
// Dari Discord Developer Portal > General Information > Public Key
const DISCORD_PUBLIC_KEY = process.env.DISCORD_PUBLIC_KEY;
// ID akun Discord yang boleh memakai perintah (pisahkan dengan koma kalau lebih dari satu)
const SELLER_DISCORD_IDS = (process.env.SELLER_DISCORD_IDS || "").split(",").map(x => x.trim()).filter(Boolean);
const SITE_URL = process.env.SITE_URL || "http://localhost:3000";

// ===== GANTI DI SINI: username Roblox kamu (akun pengirim gift) =====
// Ditampilkan ke pembeli dan dikirim otomatis sebagai pesan pertama di chat.
const SELLER_USERNAME = process.env.SELLER_USERNAME || "UsernameRobloxKamu";

// ===== GANTI DI SINI: item dan harga =====
const TRAINS = [
  "Cattle Car", "Gold Rush", "Armored Train", "Passenger Train", "Wooden Train",
  "Ghost Train", "Presidential Train", "Dracula's Train", "Christmas Train", "Frost Train"
];
const CLASSES = [
  "The Alamo", "Ironclad", "Miner", "Cowboy", "Knight", "Munitions Expert", "Doctor",
  "Arsonist", "Priest", "High Roller", "Conductor", "Vampire", "Survivalist", "Zombie",
  "Musician", "Necromancer", "Packmaster", "Werewolf", "Milkman", "President",
  "Demolitionist", "Hunter", "Tycoon", "King", "Corrosioneer", "Frankenstein", "Ghost",
  "Elf", "Alien", "Cursed", "Krampus"
];
const DEFAULT_PRICE = { train: 50000, class: 30000 }; // harga contoh
const PRICE_OVERRIDE = { "Christmas Train": 60000 };
// Diskon paket "Semua Kereta" dan "Semua Class". 0 = tanpa diskon, 0.1 = diskon 10%.
const BUNDLE_DISCOUNT = 0;

// ===== GANTI DI SINI: metode pembayaran (data di bawah hanya contoh) =====
// Untuk QRIS, taruh gambar QR kamu di public/qris.png
const PAYMENT_METHODS = [
  { id: "qris",  name: "QRIS",         image: "qris.png", note: "Scan QR dengan aplikasi bank atau e-wallet apa pun." },
  { id: "bca",   name: "Transfer BCA", account: "1234567890",   holder: "NAMA KAMU" },
  { id: "dana",  name: "DANA",         account: "081234567890", holder: "NAMA KAMU" },
  { id: "gopay", name: "GoPay",        account: "081234567890", holder: "NAMA KAMU" }
];
// =========================================================================

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const ITEMS = [
  ...TRAINS.map(name => ({ type: "train", name })),
  ...CLASSES.map(name => ({ type: "class", name }))
].map(i => ({ id: slug(i.name), ...i, price: PRICE_OVERRIDE[i.name] ?? DEFAULT_PRICE[i.type] }));

const BUNDLES = [
  { id: "all-train", type: "train", name: "Semua Kereta" },
  { id: "all-class", type: "class", name: "Semua Class" }
].map(b => {
  const inType = ITEMS.filter(i => i.type === b.type);
  const sum = inType.reduce((s, i) => s + i.price, 0);
  return { ...b, count: inType.length, price: Math.round(sum * (1 - BUNDLE_DISCOUNT)) };
});

const STATUSES = ["awaiting_payment", "verifying", "processing", "done", "cancelled"];

// Penyimpanan sederhana di orders.json (di luar folder public, jadi tidak bisa dibuka dari browser)
// DATA_DIR: folder penyimpanan. Di hosting dengan disk permanen, arahkan ke folder disk itu.
const DATA_DIR = process.env.DATA_DIR || __dirname;
const DB_FILE = path.join(DATA_DIR, "orders.json");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
let orders = [];
try { orders = JSON.parse(fs.readFileSync(DB_FILE, "utf8")); } catch {}
const save = () => fs.writeFileSync(DB_FILE, JSON.stringify(orders, null, 2));
const nextId = () => orders.reduce((m, o) => Math.max(m, o.id), 1000) + 1;
const rupiah = n => "Rp" + n.toLocaleString("id-ID");
const short = s => (s.length > 1000 ? s.slice(0, 997) + "..." : s);

async function notify(embed, file) {
  if (!WEBHOOK_URL) return console.warn("DISCORD_WEBHOOK_URL belum diatur.");
  try {
    const payload = { embeds: [{ color: 0xd9a441, timestamp: new Date().toISOString(), ...embed }] };
    let init;
    if (file) { // lampirkan bukti bayar langsung ke Discord (juga jadi arsip)
      payload.embeds[0].image = { url: `attachment://${file.name}` };
      const form = new FormData();
      form.append("payload_json", JSON.stringify(payload));
      form.append("files[0]", new Blob([file.data], { type: file.type }), file.name);
      init = { method: "POST", body: form };
    } else {
      init = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
    }
    const r = await fetch(WEBHOOK_URL, init);
    if (!r.ok) console.error("Discord menolak webhook:", r.status, await r.text());
  } catch (err) { console.error("Gagal kirim ke Discord:", err); }
}

const validText = t => typeof t === "string" && t.trim().length > 0 && t.length <= 500;

function saveProof(order, dataUrl) {
  const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || "");
  if (!m) return false;
  const buf = Buffer.from(m[2], "base64");
  if (buf.length === 0 || buf.length > 2 * 1024 * 1024) return false;
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const file = `${order.id}.${m[1] === "png" ? "png" : "jpg"}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, file), buf);
  order.proof = file;
  return true;
}

// Pembatas permintaan sederhana per IP (penting setelah web dibuka ke publik)
app.set("trust proxy", 1); // di belakang proxy hosting, supaya IP asli pengunjung terbaca
const hits = new Map();
app.use("/api", (req, res, next) => {
  const now = Date.now();
  const list = (hits.get(req.ip) || []).filter(t => now - t < 60000);
  list.push(now);
  hits.set(req.ip, list);
  if (hits.size > 5000) hits.clear();
  if (list.length > 150) return res.status(429).json({ error: "Terlalu banyak permintaan. Tunggu sebentar." });
  next();
});
app.get("/health", (req, res) => res.send("ok")); // untuk layanan ping agar server tidak tidur

// ----- Publik -----
app.get("/api/shop", (req, res) => res.json({ items: ITEMS, bundles: BUNDLES, methods: PAYMENT_METHODS }));

app.post("/api/order", (req, res) => {
  const { itemIds, bundleIds, username, methodId } = req.body || {};
  const ids = Array.isArray(itemIds) ? itemIds : [];
  const bids = Array.isArray(bundleIds) ? bundleIds : [];
  const method = PAYMENT_METHODS.find(m => m.id === methodId);
  if (ids.length > 60 || bids.length > 5) return res.status(400).json({ error: "Pilihan terlalu banyak." });
  if (!method) return res.status(400).json({ error: "Pilih metode pembayaran." });
  if (typeof username !== "string" || !/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    return res.status(400).json({ error: "Username Roblox tidak valid." });
  }

  // Harga selalu dihitung ulang di server. Item yang sudah masuk paket tidak dihitung dua kali.
  const lines = [];
  const covered = new Set();
  for (const bid of new Set(bids)) {
    const b = BUNDLES.find(x => x.id === bid);
    if (!b) return res.status(400).json({ error: "Paket tidak ditemukan." });
    lines.push({ name: `${b.name} (${b.count} item)`, price: b.price });
    covered.add(b.type);
  }
  for (const id of new Set(ids)) {
    const it = ITEMS.find(i => i.id === id);
    if (!it) return res.status(400).json({ error: "Item tidak ditemukan." });
    if (!covered.has(it.type)) lines.push({ name: it.name, price: it.price });
  }
  if (lines.length === 0) return res.status(400).json({ error: "Pilih minimal satu item." });

  const subtotal = lines.reduce((s, l) => s + l.price, 0);
  const order = {
    id: nextId(), token: crypto.randomBytes(16).toString("hex"),
    lines, item: lines.map(l => l.name).join(", "),
    total: subtotal + Math.floor(Math.random() * 90) + 10, // kode unik 10 sampai 99 untuk mencocokkan transfer
    username, methodId: method.id, status: "awaiting_payment",
    createdAt: new Date().toISOString(),
    messages: [{
      from: "seller", at: new Date().toISOString(),
      text: `Halo ${username}! Terima kasih sudah order. Setelah pembayaran dikonfirmasi, add friend akun Roblox saya: ${SELLER_USERNAME}. Kabari di chat ini kalau sudah, lalu kita masuk server untuk gift.`
    }]
  };
  orders.push(order);
  save();
  notify({
    title: `Order dibuat (belum bayar): #${order.id}`,
    fields: [
      { name: "Item", value: short(order.item) },
      { name: "Total", value: rupiah(order.total), inline: true },
      { name: "Username Roblox pembeli", value: order.username, inline: true }
    ]
  });
  res.json({ orderId: order.id, token: order.token });
});

// ----- Pembeli (pakai token rahasia dari link) -----
function buyerOrder(req, res) {
  const o = orders.find(x => x.id === Number(req.params.id));
  const token = req.query.token || (req.body && req.body.token);
  if (!o || typeof token !== "string" || token !== o.token) {
    res.status(403).json({ error: "Link chat tidak valid." });
    return null;
  }
  return o;
}
const view = o => ({
  order: {
    id: o.id, item: o.item, lines: o.lines || [], username: o.username, status: o.status,
    total: o.total, method: PAYMENT_METHODS.find(m => m.id === o.methodId), hasProof: !!o.proof,
    seller: SELLER_USERNAME
  },
  messages: o.messages
});

app.get("/api/orders/:id/messages", (req, res) => {
  const o = buyerOrder(req, res);
  if (o) res.json(view(o));
});

app.post("/api/orders/:id/messages", (req, res) => {
  const o = buyerOrder(req, res);
  if (!o) return;
  if (!validText(req.body.text)) return res.status(400).json({ error: "Pesan kosong atau terlalu panjang." });
  o.messages.push({ from: "buyer", text: req.body.text.trim(), at: new Date().toISOString() });
  save();
  notify({ title: `Pesan baru di order #${o.id}`, description: `${req.body.text.trim().slice(0, 200)}\n\nBalas dengan /balas order:${o.id}` });
  res.json({ ok: true });
});

// Pembeli menandai sudah bayar (bukti bayar boleh dikosongkan)
app.post("/api/orders/:id/paid", (req, res) => {
  const o = buyerOrder(req, res);
  if (!o) return;
  if (o.status !== "awaiting_payment") return res.status(400).json({ error: "Pesanan ini sudah ditandai dibayar." });
  if (!req.body.proof || !saveProof(o, req.body.proof)) {
    return res.status(400).json({ error: "Bukti bayar wajib dikirim (PNG atau JPG, maksimal 2 MB)." });
  }
  o.status = "verifying";
  save();
  const method = PAYMENT_METHODS.find(m => m.id === o.methodId);
  notify({
    title: `Pembeli mengaku sudah bayar: order #${o.id}`,
    description: `Periksa mutasi, lalu ketik /status order:${o.id} status:Dibayar, diproses`,
    fields: [
      { name: "Item", value: short(o.item) },
      { name: "Total", value: rupiah(o.total), inline: true },
      { name: "Metode", value: method ? method.name : o.methodId, inline: true },
      { name: "Username Roblox pembeli", value: o.username },
      { name: "Bukti bayar", value: "Terlampir di bawah" }
    ]
  }, { name: o.proof, type: o.proof.endsWith("png") ? "image/png" : "image/jpeg", data: fs.readFileSync(path.join(UPLOAD_DIR, o.proof)) });
  res.json({ ok: true });
});

// ----- Discord: perintah slash dari penjual (menggantikan halaman admin) -----
// Discord mengirim perintah ke alamat /discord. Isi "Interactions Endpoint URL" di Developer Portal.
function verifyDiscord(req) {
  const sig = req.get("x-signature-ed25519"), ts = req.get("x-signature-timestamp");
  if (!sig || !ts || !DISCORD_PUBLIC_KEY || !req.rawBody) return false;
  try {
    const der = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(DISCORD_PUBLIC_KEY, "hex")]);
    const key = crypto.createPublicKey({ key: der, format: "der", type: "spki" });
    return crypto.verify(null, Buffer.concat([Buffer.from(ts), req.rawBody]), key, Buffer.from(sig, "hex"));
  } catch { return false; }
}
const say = text => ({ type: 4, data: { content: String(text).slice(0, 1900), flags: 64 } }); // flags 64: hanya kamu yang melihat
const LABEL = { awaiting_payment: "Menunggu pembayaran", verifying: "Memeriksa pembayaran", processing: "Dibayar, diproses", done: "Selesai", cancelled: "Dibatalkan" };

app.post("/discord", (req, res) => {
  if (!verifyDiscord(req)) return res.status(401).send("signature tidak valid");
  const it = req.body;
  if (it.type === 1) return res.json({ type: 1 }); // ping verifikasi dari Discord
  if (it.type !== 2) return res.json(say("Perintah tidak dikenal."));
  const uid = ((it.member && it.member.user) || it.user || {}).id;
  if (!SELLER_DISCORD_IDS.includes(uid)) return res.json(say("Kamu tidak punya izin memakai perintah ini."));

  const opt = {};
  (it.data.options || []).forEach(o => { opt[o.name] = o.value; });
  const cmd = it.data.name;

  if (cmd === "pesanan") {
    const rows = orders.slice(-10).reverse().map(o => `#${o.id} ${o.item.slice(0, 40)} | ${o.username} | ${rupiah(o.total)} | ${LABEL[o.status]}`);
    return res.json(say(rows.join("\n") || "Belum ada pesanan."));
  }
  const o = orders.find(x => x.id === Number(opt.order));
  if (!o) return res.json(say("Order tidak ditemukan. Cek nomornya dengan /pesanan."));

  if (cmd === "chat") {
    const msgs = o.messages.slice(-10).map(m => `${m.from === "buyer" ? "Pembeli" : "Kamu"}: ${m.text}`);
    return res.json(say(`#${o.id} ${o.item} (${LABEL[o.status]}, ${rupiah(o.total)})\n` + msgs.join("\n")));
  }
  if (cmd === "balas") {
    if (!validText(opt.pesan)) return res.json(say("Pesan kosong atau lebih dari 500 karakter."));
    o.messages.push({ from: "seller", text: opt.pesan.trim(), at: new Date().toISOString() });
    save();
    return res.json(say(`Terkirim ke pembeli order #${o.id}.`));
  }
  if (cmd === "status") {
    if (!STATUSES.includes(opt.status)) return res.json(say("Status tidak valid."));
    o.status = opt.status;
    save();
    return res.json(say(`Order #${o.id} sekarang: ${LABEL[o.status]}.`));
  }
  res.json(say("Perintah tidak dikenal."));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server jalan di http://localhost:${PORT}`);
  notify({ title: "Server menyala", description: `Webhook Discord terhubung. Situs: ${SITE_URL}` });
});
