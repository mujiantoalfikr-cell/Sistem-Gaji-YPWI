# Panduan Deploy SIMGAJI & ABSENSI YAYASAN ke Vercel (`vercel.app`)

Project ini sudah dikonfigurasi agar dapat langsung di-deploy ke **Vercel** (frontend Vite + React di `dist/` dan backend Express API sebagai Serverless Function di `/api/index.ts`).

## File Konfigurasi yang Disiapkan
- `vercel.json` — Konfigurasi build Vite (`npm run build`), output `dist`, alokasi Serverless Function `api/index.ts`, rewrite `/api/*` ke backend Express, serta SPA routing fallback.
- `api/index.ts` — Entry point Serverless Function Vercel yang menjalankan seluruh endpoint `/api/*` dari `src/serverApp.ts`.
- `.vercelignore` — Mengecualikan file lokal (`data/`, `.playwright-cli/`, `.env*`, dll.) saat upload ke Vercel.
- `.env.example` — Daftar Environment Variables yang perlu diatur di dashboard Vercel.

## Langkah Deploy ke Vercel
1. **Push kode ke GitHub / GitLab / Bitbucket** (atau gunakan Vercel CLI: `npx vercel`).
2. Di dashboard **Vercel** (`vercel.com` → **Add New Project**):
   - Pilih repositori project ini.
   - Framework Preset akan otomatis terdeteksi sebagai **Vite** (sesuai `vercel.json`).
   - Pastikan di **Project Settings → Build & Deployment**:
     - **Framework Preset**: `Vite`
     - **Root Directory**: `./` (kosongkan)
     - **Build Command**: `npm run build`
     - **Output Directory**: `dist` *(penting: jika kosong/salah, halaman akan blank)*
3. **Atur Environment Variables** di Vercel (**Project Settings → Environment Variables**):
   - `SESSION_SECRET`: isi string acak panjang minimal 32 karakter (wajib agar sesi login tetap valid di serverless Vercel).
   - `INITIAL_DEFAULT_PASSWORD` *(opsional)*: password awal akun bawaan (default `123456`).
   - `KV_REST_API_URL` & `KV_REST_API_TOKEN` *(sangat disarankan untuk produksi)*: hubungkan **Upstash Redis** dari Vercel Marketplace / Storage agar data absensi, pegawai, dan gaji tersimpan permanen (tanpa ini, Vercel Serverless hanya menyimpan perubahan sementara di `/tmp` saat instance aktif).
4. Klik **Deploy** (jika deploy ulang setelah update, nonaktifkan *Use existing Build Cache* saat **Redeploy**) dan tunggu hingga aplikasi live di `https://<nama-project>.vercel.app`.
5. **Jika memakai fitur Google Sheets di Vercel**:
   - Buka **Firebase Console → Authentication → Settings → Authorized domains**.
   - Tambahkan domain `<nama-project>.vercel.app` Anda agar popup **Sign in with Google** diizinkan.
