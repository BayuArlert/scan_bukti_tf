import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

// Kumpulkan semua API key yang tersedia dari env
function getApiKeys(): string[] {
  const keys: string[] = [];
  // Key utama
  if (process.env.GEMINI_API_KEY) keys.push(process.env.GEMINI_API_KEY);
  // Key tambahan: GEMINI_API_KEY1, GEMINI_API_KEY2, ... GEMINI_API_KEY9 (tanpa underscore sebelum angka)
  for (let i = 1; i <= 9; i++) {
    const key = process.env[`GEMINI_API_KEY${i}`];
    if (key) keys.push(key);
  }
  return keys;
}

const API_KEYS = getApiKeys();
console.log(`[Scan] Total API keys tersedia: ${API_KEYS.length}`);


const SCAN_PROMPT = `Kamu adalah sistem OCR khusus untuk membaca bukti transfer bank Indonesia.

Analisa gambar bukti transfer ini dan ekstrak informasi berikut dengan PRESISI TINGGI:
1. PENERIMA: Nama lengkap penerima transfer (bukan pengirim). Jika tidak ada di struk, kosongkan saja.
2. REKENING: Nomor rekening tujuan transfer (jika ada).
3. NOMINAL: Jumlah nominal uang yang dikirimkan/ditransfer.
   - FORMAT RUPIAH INDONESIA: Titik (.) adalah pemisah ribuan, koma (,) adalah tanda desimal/sen.
     Contoh: "30.000,00" berarti TIGA PULUH RIBU rupiah (bukan tiga puluh juta).
     Contoh: "1.500.000,00" berarti SATU JUTA LIMA RATUS RIBU rupiah.
   - ATURAN KRITIS: Abaikan bagian ",00" atau ",50" di akhir angka (itu adalah sen, bukan ribuan).
   - Kembalikan nominal sebagai angka BULAT tanpa titik, koma, atau pemisah apapun.
   - JANGAN sertakan biaya admin/transfer. Hanya nominal yang dikirim ke penerima.
   - JANGAN sertakan "Rp" atau karakter apapun selain digit angka.
4. TANGGAL: Tanggal transaksi dalam format DD/MM/YYYY

Kembalikan HANYA dalam format JSON berikut (tanpa penjelasan tambahan):
{
  "penerima": "nama penerima",
  "rekening": "nomor rekening",
  "nominal": "angka bulat tanpa pemisah apapun",
  "tanggal": "DD/MM/YYYY"
}

Contoh konversi nominal yang BENAR (perhatikan baik-baik):
- Di struk: "30.000,00"   → nominal: "30000"    ← TIGA PULUH RIBU, bukan tiga puluh juta
- Di struk: "75.000,00"   → nominal: "75000"    ← TUJUH PULUH LIMA RIBU
- Di struk: "150.000,00"  → nominal: "150000"   ← SERATUS LIMA PULUH RIBU
- Di struk: "500.000,00"  → nominal: "500000"   ← LIMA RATUS RIBU
- Di struk: "1.500.000,00"→ nominal: "1500000"  ← SATU JUTA LIMA RATUS RIBU
- Di struk: "30.000"      → nominal: "30000"    ← sama saja tanpa koma sen

Jika informasi tidak dapat terbaca dengan jelas, isi dengan string kosong "".
Pastikan nama PENERIMA adalah nama yang menerima uang, bukan pengirim.`;

function parseJsonFromResponse(text: string): { penerima: string; rekening: string; nominal: string; tanggal: string } {
  try {
    const cleaned = text.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    return JSON.parse(cleaned);
  } catch {
    const penerima = text.match(/"penerima"\s*:\s*"([^"]*)"/)?.[1] || "";
    const rekening = text.match(/"rekening"\s*:\s*"([^"]*)"/)?.[1] || "";
    const nominal = text.match(/"nominal"\s*:\s*"([^"]*)"/)?.[1] || "";
    const tanggal = text.match(/"tanggal"\s*:\s*"([^"]*)"/)?.[1] || "";
    return { penerima, rekening, nominal, tanggal };
  }
}

// Urutan model fallback — hanya model yang masih aktif di free tier (Mei 2026)
const MODEL_FALLBACK_CHAIN = [
  "gemini-2.5-flash",      // Model utama free tier — paling stabil saat ini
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

async function generateWithFallback(
  imageBase64: string,
  mimeType: string
): Promise<{ text: string; modelUsed: string; keyIndex: number }> {
  let lastError: unknown = null;

  // Coba setiap kombinasi key × model
  for (let ki = 0; ki < API_KEYS.length; ki++) {
    const apiKey = API_KEYS[ki];
    const genAIInstance = new GoogleGenerativeAI(apiKey);

    for (const modelName of MODEL_FALLBACK_CHAIN) {
      try {
        console.log(`[Scan] Key-${ki + 1} × Model: ${modelName}`);
        const model = genAIInstance.getGenerativeModel({ model: modelName });
        const result = await model.generateContent([
          { inlineData: { data: imageBase64, mimeType } },
          SCAN_PROMPT,
        ]);
        console.log(`[Scan] ✅ Berhasil: Key-${ki + 1} × ${modelName}`);
        return { text: result.response.text(), modelUsed: modelName, keyIndex: ki + 1 };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        lastError = error;

        if (is429Error(message)) {
          console.warn(`[Scan] Key-${ki + 1} × ${modelName} → rate limit (429), delay 2s...`);
          await sleep(2000);
          continue;
        }

        if (is503Error(message)) {
          console.warn(`[Scan] Key-${ki + 1} × ${modelName} → overload (503), delay 2s...`);
          await sleep(2000);
          continue;
        }

        if (is404Error(message)) {
          console.warn(`[Scan] Key-${ki + 1} × ${modelName} → model tidak tersedia, lanjut...`);
          continue;
        }

        // Error lain (auth, network) → lempar langsung
        throw error;
      }
    }

    console.warn(`[Scan] Semua model untuk Key-${ki + 1} kena limit, coba key berikutnya...`);
  }

  // Semua key & model habis
  const err = lastError instanceof Error ? lastError : new Error("Semua API key dan model kena rate limit.");
  throw err;
}


export async function POST(request: NextRequest) {
  try {
    const { imageBase64, mimeType } = await request.json();

    if (!imageBase64 || !mimeType) {
      return NextResponse.json({ error: "imageBase64 dan mimeType diperlukan" }, { status: 400 });
    }

    if (API_KEYS.length === 0) {
      return NextResponse.json({ error: "GEMINI_API_KEY tidak ditemukan di environment" }, { status: 500 });
    }

    const { text: rawResponse, modelUsed, keyIndex } = await generateWithFallback(imageBase64, mimeType);
    const parsed = parseJsonFromResponse(rawResponse);

    return NextResponse.json({
      penerima: parsed.penerima,
      rekening: parsed.rekening,
      nominal: parsed.nominal,
      tanggal: parsed.tanggal,
      modelUsed,
      keyIndex,
      rawResponse,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Scan API error:", message);

    const is429 = is429Error(message);
    return NextResponse.json(
      { error: is429 ? `Semua model kena rate limit. Coba lagi dalam beberapa menit.` : message },
      { status: is429 ? 429 : 500 }
    );
  }
}
