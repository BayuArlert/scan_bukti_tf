# 📋 Scan Bukti Transfer

Tools validasi otomatis bukti transfer menggunakan AI **gemma-3-27b-it** (Google Generative AI).

## Fitur
- Input folder atau ZIP dengan struktur `MainFolder/Tanggal/NamaDaerah_Nominal/gambar.*`
- Scan gambar bukti transfer menggunakan AI vision
- Validasi **nama penerima** (whitelist + fuzzy matching)
- Validasi **nominal** dan **tanggal** sesuai struktur folder
- Laporan export ke **Excel (.xlsx)** dan **HTML**
- Status: `VALID` ✅ / `FUZZY` ⚠️ (perlu review) / `INVALID` ❌

## Setup

### 1. Install dependencies
```bash
npm install
```

### 2. Konfigurasi API Key
Buat file `.env.local` di root project:
```
GEMINI_API_KEY=your_gemini_api_key_here
```
Dapatkan API Key di: https://aistudio.google.com/app/apikey

### 3. Jalankan lokal
```bash
npm run dev
```
Buka http://localhost:3000

## Deploy ke Vercel

```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel --prod
```

Setelah deploy, tambahkan environment variable di Vercel Dashboard:
- **Key**: `GEMINI_API_KEY`
- **Value**: `<api_key_anda>`

## Struktur Folder Input

```
MainFolder/
└── 2024-01-15/              ← tanggal (YYYY-MM-DD atau DD-MM-YYYY)
    └── Surabaya_500000/     ← NamaDaerah_Nominal (pemisah _ atau spasi)
        ├── bukti1.jpg
        └── bukti2.png
```

Format tanggal folder yang didukung: `YYYY-MM-DD`, `DD-MM-YYYY`, `DD_MM_YYYY`, `DD/MM/YYYY`

## Nama Penerima Valid

Sistem menggunakan **2 lapis validasi**:
1. **Whitelist exact match** — daftar nama yang sudah diketahui
2. **Fuzzy matching** ≥ 75% similarity terhadap "Joseph Teguh Santoso" → status FUZZY (perlu review manual)

## Struktur Project

```
src/
├── app/
│   ├── api/scan/route.ts   # API endpoint ke Gemini AI
│   ├── page.tsx            # UI utama
│   ├── page.module.css     # Styling
│   ├── layout.tsx
│   └── globals.css
└── lib/
    ├── validNames.ts       # Whitelist & fuzzy validation
    ├── parseStructure.ts   # Parser folder/ZIP
    ├── validator.ts        # Logika validasi 3 field
    └── reporter.ts         # Export Excel & HTML
```
