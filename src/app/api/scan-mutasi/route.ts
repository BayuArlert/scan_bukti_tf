import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { parseMutasiResponse } from "@/lib/mutasiParser";

// Kumpulkan semua API key dari env
function getApiKeys(): string[] {
  const keys: string[] = [];
  if (process.env.GEMINI_API_KEY) keys.push(process.env.GEMINI_API_KEY);
  for (let i = 1; i <= 9; i++) {
    const key = process.env[`GEMINI_API_KEY${i}`];
    if (key) keys.push(key);
  }
  return keys;
}

const API_KEYS = getApiKeys();

// Model fallback — hanya model aktif di free tier (Mei 2026)
const MODEL_FALLBACK_CHAIN = [
  "gemini-2.5-flash",      // Model utama free tier — stabil & vision support bagus
  "gemini-2.5-flash-lite", // Fallback — lebih ringan, limit lebih besar
];

// Delay antar retry untuk mengurangi tekanan rate limit
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function is429Error(message: string): boolean {
  return (
    message.includes("429") ||
    message.includes("Too Many Requests") ||
    message.includes("RESOURCE_EXHAUSTED")
  );
}

function is503Error(message: string): boolean {
  return (
    message.includes("503") ||
    message.includes("Service Unavailable") ||
    message.includes("high demand") ||
    message.includes("temporarily unavailable")
  );
}

function is404Error(message: string): boolean {
  return (
    message.includes("404") ||
    message.includes("not found") ||
    message.includes("is not supported")
  );
}

const MUTASI_PROMPT = `Kamu adalah sistem OCR untuk membaca tabel mutasi rekening bank Indonesia dari screenshot.

PENTING — ATURAN UTAMA:
1. Satu baris TRANSAKSI yang valid SELALU memiliki nilai di kolom Mutasi (berisi angka + CR atau DR).
2. Keterangan di layar bank SERING KALI memanjang ke bawah dalam beberapa baris visual — itu TETAP satu transaksi. Gabungkan semua baris keterangan itu menjadi SATU string keterangan.
3. Jika sebuah baris visual TIDAK memiliki nilai Mutasi, itu adalah LANJUTAN keterangan dari baris transaksi sebelumnya — GABUNGKAN ke keterangan baris sebelumnya, JANGAN buat baris baru.
4. Salin nilai Mutasi dan Saldo PERSIS seperti di layar, termasuk format angka dan suffix CR/DR. JANGAN ubah format.

Kolom yang harus diekstrak untuk setiap transaksi:
- tanggal: tanggal persis dari layar (contoh: "02/02")
- keterangan: SELURUH teks keterangan digabung dalam satu baris (contoh: "TRSF E-BANKING CR 0202/FTSCY/WS95271 Loker Aksoro VINCENTIA PRISMA P")
- cabang: kode cabang (cab) jika ada, kosongkan jika tidak ada
- mutasi: PERSIS seperti di layar dengan CR/DR (contoh: "75,000.00 CR", "160,000.00 DR")
- saldo: PERSIS seperti di layar (contoh: "137,141,610.66")

Kembalikan HANYA array JSON, tanpa teks lain:
[
  {
    "tanggal": "02/02",
    "keterangan": "BI-FAST CR TRANSFER DR 009 BABY VALENCIA",
    "cabang": "0000",
    "mutasi": "75,000.00 CR",
    "saldo": "137,141,610.66"
  },
  {
    "tanggal": "02/02",
    "keterangan": "TRSF E-BANKING CR 0202/FTSCY/WS95271 Loker Aksoro VINCENTIA PRISMA P",
    "cabang": "8610",
    "mutasi": "160,000.00 CR",
    "saldo": "137,331,610.66"
  }
]

Jika tidak ada tabel mutasi yang terbaca dengan jelas, kembalikan: []`;

export async function POST(request: NextRequest) {
  try {
    const { imageBase64, mimeType, frameIndex } = await request.json();

    if (!imageBase64 || !mimeType) {
      return NextResponse.json(
        { error: "imageBase64 dan mimeType diperlukan" },
        { status: 400 }
      );
    }

    if (API_KEYS.length === 0) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY tidak ditemukan di environment" },
        { status: 500 }
      );
    }

    let lastError: unknown = null;

    for (let ki = 0; ki < API_KEYS.length; ki++) {
      const genAI = new GoogleGenerativeAI(API_KEYS[ki]);

      for (const modelName of MODEL_FALLBACK_CHAIN) {
        try {
          console.log(`[Mutasi] Key-${ki + 1} × Model: ${modelName}`);
          const model = genAI.getGenerativeModel({ model: modelName });
          const result = await model.generateContent([
            { inlineData: { data: imageBase64, mimeType } },
            MUTASI_PROMPT,
          ]);
          console.log(`[Mutasi] ✅ Berhasil: Key-${ki + 1} × ${modelName}`);

          const rawResponse = result.response.text();
          const rows = parseMutasiResponse(rawResponse, frameIndex ?? 0);
          return NextResponse.json({ rows, rawResponse, modelUsed: modelName });
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error);
          lastError = error;

          if (is429Error(message)) {
            console.warn(`[Mutasi] Key-${ki + 1} × ${modelName} → rate limit (429), delay 2s...`);
            await sleep(2000);
            continue;
          }

          if (is503Error(message)) {
            console.warn(`[Mutasi] Key-${ki + 1} × ${modelName} → overload (503), delay 2s...`);
            await sleep(2000);
            continue;
          }

          if (is404Error(message)) {
            console.warn(`[Mutasi] Key-${ki + 1} × ${modelName} → model tidak tersedia, lanjut...`);
            continue;
          }

          throw error;
        }
      }

      console.warn(`[Mutasi] Semua model untuk Key-${ki + 1} gagal, coba key berikutnya...`);
    }

    const err = lastError instanceof Error ? lastError : new Error("Semua API key dan model gagal.");
    throw err;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Scan Mutasi API error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

