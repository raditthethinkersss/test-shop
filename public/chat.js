// Dipakai oleh index.html, chat.html (pembeli), dan admin.html (penjual).
const STATUS = {
  awaiting_payment: "Menunggu pembayaran",
  verifying: "Memeriksa pembayaran",
  processing: "Dibayar, sedang diproses",
  done: "Selesai",
  cancelled: "Dibatalkan"
};
const rupiah = n => "Rp" + n.toLocaleString("id-ID");

// me = "buyer" atau "seller": menentukan sisi mana yang tampil sebagai "saya".
function mountChat({ box, form, input, me, load, send, onData }) {
  let lastCount = -1;

  async function refresh() {
    try {
      const data = await load();
      if (onData) onData(data);
      if (data.messages.length !== lastCount) {
        lastCount = data.messages.length;
        box.replaceChildren(...data.messages.map(m => {
          const bubble = document.createElement("div");
          bubble.className = "bubble " + (m.from === me ? "me" : "them");
          const text = document.createElement("div");
          text.textContent = m.text; // textContent, bukan innerHTML, supaya aman dari injeksi HTML
          const time = document.createElement("small");
          time.textContent = new Date(m.at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
          bubble.append(text, time);
          return bubble;
        }));
        box.scrollTop = box.scrollHeight;
      }
    } catch { /* abaikan, coba lagi di polling berikutnya */ }
  }

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    await send(text);
    lastCount = -1;
    refresh();
  });

  refresh();
  setInterval(refresh, 3000); // cek pesan baru tiap 3 detik
  return { refresh: () => { lastCount = -1; return refresh(); } };
}

// Tampilkan pesan error beserta tombol kontak Discord dan TikTok penjual.
function showError(el, message) {
  el.className = "msg err";
  el.replaceChildren();
  const m = document.createElement("div");
  m.textContent = message;
  const help = document.createElement("div");
  help.className = "contact";
  const t = document.createElement("span");
  t.textContent = "Masih gagal? Hubungi penjual langsung:";
  help.appendChild(t);
  [["Discord", SITE.discord], ["TikTok", SITE.tiktok]].forEach(([name, url]) => {
    const a = document.createElement("a");
    a.href = url; a.target = "_blank"; a.rel = "noopener"; a.textContent = name;
    help.appendChild(a);
  });
  el.append(m, help);
}
