# Deployment & Submission Playbook — FisherLab (GitHub: AlnovVoldigod)

Ikuti langkah berurutan ini setelah seluruh tes lokal & Stage 1 Chrome lulus:

## 1. Push ke GitHub (`https://github.com/AlnovVoldigod/fisherlab`)
```powershell
cd "C:\Users\NOVAL SAPUTRA\.gemini\antigravity\scratch\fisherlab"
git add .
git commit -m "feat: FisherLab Bench + Protocol Registry + doe-repair-core (MVP 0.3)"
git remote add origin https://github.com/AlnovVoldigod/fisherlab.git
git push -u origin main
```

## 2. Daftar 2 Akun Gratis (Estimasi 5 Menit)
1. **Cloudflare Pages** (`https://dash.cloudflare.com/` — login via GitHub) **ATAU** kombinasi **GitHub Pages (Origin A)** + **Vercel/Netlify (Origin B)** agar kedua situs punya **2 origin HTTPS yang benar-benar berbeda** (wajib untuk *Consent Card* lintas-origin!).
   - **Penting:** Jika memakai Cloudflare, **jangan nyalakan Bot Fight Mode / Under Attack Mode** agar mesin Chrome `check_site.mjs` panitia tidak terblokir `"Just a moment"`.
   - File `_headers` (Cloudflare Pages / Netlify) dan `vercel.json` (Vercel) sudah otomatis menyiapkan `Access-Control-Allow-Origin: *` dan `Content-Security-Policy` untuk `runtime/sandbox-worker.js`.
2. **Mozilla Otari** (`https://otari.ai/dashboard`):
   - Daftar akun gratis, buat 1 API key ber-batas *spending* rendah, dan catat 1–2 kalimat *feedback* teknis jujur tentang pengalaman memakai Otari (wajib diisi pada form Devpost jika memakai Otari + bernilai di mata juri Mozilla).

## 3. Deploy 2 Origin HTTPS Berbeda
- **Project 1 (Origin A — Bench):** Root directory `sites/fisherlab-bench`, tanpa build command (statis murni). Contoh hasil: `https://fisherlab-bench.pages.dev` (atau `https://fisherlab-bench.vercel.app`).
- **Project 2 (Origin B — Registry):** Root directory `sites/protocol-registry`, tanpa build command (statis murni). Contoh hasil: `https://fisherlab-registry.pages.dev` (atau `https://fisherlab-registry.vercel.app`).

## 4. Kunci Production Origins & Rebuild Otomatis (1 Perintah)
Setelah mendapat dua URL HTTPS publik, jalankan perintah ini agar seluruh URL `localhost` terganti bersih ke HTTPS lalu `git push` ulang:
```powershell
node scripts/configure_origins.mjs `
  --bench https://fisherlab-bench.pages.dev `
  --registry https://fisherlab-registry.pages.dev
```
*(Opsional: jika Anda juga men-deploy `worker/publisher-router.js` di Cloudflare Workers agar juri bisa chat tanpa API key, tambahkan `--publisher-router https://fisherlab-router.<subdomain>.workers.dev/v1`.)*

## 5. Audit Final Stage 1 Dengan Kunci Otari Asli (Pada URL HTTPS Live)
```powershell
$env:CONFORMANCE_OTARI_API_KEY="otk_..."
node ..\agentic-web-ref\conformance\check_site.mjs https://fisherlab-bench.pages.dev/
node ..\agentic-web-ref\conformance\check_site.mjs https://fisherlab-registry.pages.dev/
node ..\agentic-web-ref\skills\agentify-website\scripts\check_partner.mjs https://fisherlab-registry.pages.dev/protocol_registry --origin https://fisherlab-bench.pages.dev
```
Pastikan keduanya berakhir dengan **`Result: PASS`** (termasuk `P2 page.model` dan `P4 page.asks`!).

## 6. Buka PR ke Direktori Resmi Lebih Awal (Target 5–7 Jan 2027)
Fork `cognizant-ai-labs/agentic-web` dan tambahkan 2 baris (`FisherLab Bench` dan `FisherLab Protocol Registry`) ke `docs/agentic_websites.md`, serta daftarkan di `https://nandaindex.org/`.

## 7. Rekam Video Demo YouTube (< 1 Menit 55 Detik, Suara Asli Bahasa Inggris)
Struktur skrip paling kuat (tanpa musik berhak cipta, tampilkan bilah URL browser asli):
- **0:00–0:20 (Hook + Masalah):** Tunjukkan benchmark `doe-paper` `2^(7-3)` Res IV (relasi 8 kata eksak di browser) & Glitch Run #11 (`t = 28.86`, `Cook's D = 0.99`) tanpa halusinasi LLM.
- **0:20–0:55 (Momen "Aha!" #1 — Partial Run Repair):** Di preset *Coffee 2^3 Blocked*, klik **Simulate Crisis: Spoil R03 + Shift R07**. Heatmap SVG langsung menyala merah/kuning dan D-efficiency anjlok → klik **Switch to Repair Comparison Table** → bandingkan *Exact Re-run* vs *Minimum D-Optimal Rescue* → klik **Apply Rescue Runs** → heatmap langsung kembali hijau/bersih tanpa mengulang 8 run dari awal!
- **0:55–1:30 (Momen "Aha!" #2 — Cross-Origin Audit + Privasi `sly_data`):** Tunjukkan *Privacy Vault* (label rahasia "Aceh Gayo" tetap di browser). Kirim prompt audit ke **Protocol Registry (Origin B)** → **Consent Card** muncul (<140 karakter, tanpa label rahasia) → klik **Allow** → Origin B mendeteksi `MISSING_RUNS_DETECTED` pada `R03` + deviasi blok `R07`!
- **1:30–1:50 (Irreversible Seal + Paket Komunitas):** Tunjukkan dialog konfirmasi DOM untuk *SHA-256 Preregistration Seal* + paket zero-dependency `doe-repair-core` yang bisa diinstal komunitas.
