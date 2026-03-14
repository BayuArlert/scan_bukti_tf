import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");

const SCAN_PROMPT = `Kamu adalah sistem OCR khusus untuk membaca bukti transfer bank Indonesia.

Analisa gambar bukti transfer ini dan ekstrak informasi berikut dengan PRESISI TINGGI:
1. PENERIMA: Nama lengkap penerima transfer (bukan pengirim)
2. NOMINAL: Jumlah nominal uang yang dikirimkan/ditransfer (sebisa mungkin JANGAN memasukkan biaya admin atau total keseluruhan jika ada rincian)
3. TANGGAL: Tanggal transaksi dalam format DD/MM/YYYY

Kembalikan HANYA dalam format JSON berikut (tanpa penjelasan tambahan):
{
  "penerima": "nama penerima",
  "nominal": "angka nominal saja",
  "tanggal": "DD/MM/YYYY"
}

Jika informasi tidak dapat terbaca dengan jelas, isi dengan string kosong "".
Pastikan nama PENERIMA adalah nama yang menerima uang, bukan pengirim.`;

function parseJsonFromResponse(text: string): { penerima: string; nominal: string; tanggal: string } {
  // Coba parse JSON langsung
  try {
    const cleaned = text.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    return JSON.parse(cleaned);
  } catch {
    // Fallback: ekstrak dengan regex
    const penerima = text.match(/"penerima"\s*:\s*"([^"]*)"/)?.[1] || "";
    const nominal = text.match(/"nominal"\s*:\s*"([^"]*)"/)?.[1] || "";
    const tanggal = text.match(/"tanggal"\s*:\s*"([^"]*)"/)?.[1] || "";
    return { penerima, nominal, tanggal };
  }
}

export async function POST(request: NextRequest) {
  try {
    const { imageBase64, mimeType } = await request.json();

    if (!imageBase64 || !mimeType) {
      return NextResponse.json({ error: "imageBase64 dan mimeType diperlukan" }, { status: 400 });
    }

    const model = genAI.getGenerativeModel({ model: "gemma-3-27b-it" });

    const result = await model.generateContent([
      {
        inlineData: {
          data: imageBase64,
          mimeType: mimeType,
        },
      },
      SCAN_PROMPT,
    ]);

    const rawResponse = result.response.text();
    const parsed = parseJsonFromResponse(rawResponse);

    return NextResponse.json({
      penerima: parsed.penerima,
      nominal: parsed.nominal,
      tanggal: parsed.tanggal,
      rawResponse,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Scan API error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
