import { validateRecipientName, NameValidationStatus } from "./validNames";

export interface ScanResult {
  penerima: string;
  nominal: string;
  tanggal: string;
  rawResponse: string;
}

export type ValidationStatus = "VALID" | "FUZZY_MATCH" | "INVALID";

export interface ValidationResult {
  filePath: string;
  fileName: string;
  daerah: string;

  // Dari folder
  tanggalFolder: string;
  nominalFolder: number;

  // Dari scan AI
  penerimaScanned: string;
  nominalScanned: string;
  tanggalScanned: string;

  // Validasi per field
  namValid: boolean;
  namStatus: NameValidationStatus;
  namScore: number;
  nominalValid: boolean;
  tanggalValid: boolean;

  // Status keseluruhan
  status: ValidationStatus;
  alasan: string[];

  rawResponse: string;
}

// Normalisasi nominal: hapus Rp, titik, koma, spasi tapi awas desimal IDR
function normalizeNominal(raw: string): number {
  if (!raw) return 0;

  // 1. Ambil hanya karakter angka, titik, koma, dan strip (membuang spasi dan huruf seperti Rp)
  let cleaned = String(raw).replace(/[^\d.,-]/g, "");

  // 2. Jika secara persis diakhiri dengan ,00 atau .00 atau ,- hapus bagian itu (karena itu murni desimal rupiah)
  cleaned = cleaned.replace(/[.,]00$/, "").replace(/[.,]-$/, "");

  // 3. Sekarang angka desimal palsu sudah hilang, sisa string hanya perlu dibuang titik dan komanya saja
  cleaned = cleaned.replace(/[.,-]/g, "");

  return parseInt(cleaned, 10) || 0;
}

// Parse tanggal dari string ke format YYYY-MM-DD
function parseDate(raw: string): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();

  // Coba berbagai format
  const patterns: { regex: RegExp; handler: (m: RegExpMatchArray) => string }[] = [
    {
      // YYYY-MM-DD atau YYYY/MM/DD
      regex: /(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/,
      handler: (m) => `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`,
    },
    {
      // DD-MM-YYYY atau DD/MM/YYYY
      regex: /(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/,
      handler: (m) => `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`,
    },
    {
      // DD Bulan YYYY (e.g. "13 Januari 2024" atau "13 Jan 2024")
      regex: /(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/,
      handler: (m) => {
        const months: Record<string, string> = {
          januari: "01", jan: "01", february: "02", februari: "02", feb: "02",
          maret: "03", mar: "03", march: "03",
          april: "04", apr: "04",
          mei: "05", may: "05",
          juni: "06", jun: "06", june: "06",
          juli: "07", jul: "07", july: "07",
          agustus: "08", aug: "08", august: "08",
          september: "09", sep: "09", sept: "09",
          oktober: "10", oct: "10", october: "10",
          november: "11", nov: "11",
          desember: "12", dec: "12", december: "12",
        };
        const monthNum = months[m[2].toLowerCase()] || "01";
        return `${m[3]}-${monthNum}-${m[1].padStart(2, "0")}`;
      },
    },
  ];

  for (const { regex, handler } of patterns) {
    const match = cleaned.match(regex);
    if (match) {
      try {
        return handler(match);
      } catch {
        continue;
      }
    }
  }
  return null;
}

export function validateResult(
  filePath: string,
  fileName: string,
  daerah: string,
  tanggalFolder: string,
  nominalFolder: number,
  scanResult: ScanResult
): ValidationResult {
  const alasan: string[] = [];

  // Validasi nama penerima
  const nameValidation = validateRecipientName(scanResult.penerima);
  const namValid = nameValidation.status === "VALID";

  if (nameValidation.status === "INVALID") {
    alasan.push(`Nama penerima tidak valid: "${scanResult.penerima}" (score: ${nameValidation.score}%)`);
  } else if (nameValidation.status === "FUZZY_MATCH") {
    alasan.push(`Nama penerima fuzzy match: "${scanResult.penerima}" (score: ${nameValidation.score}%)`);
  }

  // Validasi nominal
  const nominalScannedNum = normalizeNominal(scanResult.nominal);
  const commonAdminFees = [2500, 3000, 4000, 6500, 7500];
  let nominalValid = false;
  let detectedAdminFee = 0;

  if (nominalScannedNum > 0) {
    if (nominalScannedNum === nominalFolder) {
      nominalValid = true;
    } else {
      const diff = nominalScannedNum - nominalFolder;
      if (commonAdminFees.includes(diff)) {
        nominalValid = true;
        detectedAdminFee = diff;
      }
    }
  }

  if (!nominalValid) {
    if (nominalScannedNum === 0) {
      alasan.push(`Nominal tidak terbaca dari bukti transfer`);
    } else {
      alasan.push(`Nominal tidak sesuai: folder=${nominalFolder.toLocaleString("id-ID")}, scan=${nominalScannedNum.toLocaleString("id-ID")}`);
    }
  } else if (detectedAdminFee > 0) {
    alasan.push(`Nominal valid dengan asumsi tambahan admin bank Rp ${detectedAdminFee.toLocaleString("id-ID")}`);
  }

  // Validasi tanggal
  const parsedTanggalFolder = parseDate(tanggalFolder);
  const parsedTanggalScan = parseDate(scanResult.tanggal);
  let tanggalValid = false;

  if (parsedTanggalFolder && parsedTanggalScan) {
    tanggalValid = parsedTanggalFolder === parsedTanggalScan;
    if (!tanggalValid) {
      alasan.push(`Tanggal tidak sesuai: folder=${parsedTanggalFolder}, scan=${parsedTanggalScan}`);
    }
  } else {
    alasan.push(`Tanggal tidak terbaca dari bukti transfer`);
  }

  // Status keseluruhan
  let status: ValidationStatus;
  if (namValid && nominalValid && tanggalValid) {
    status = "VALID";
  } else if (nameValidation.status === "FUZZY_MATCH" && nominalValid && tanggalValid) {
    status = "FUZZY_MATCH";
  } else {
    status = "INVALID";
  }

  return {
    filePath,
    fileName,
    daerah,
    tanggalFolder,
    nominalFolder,
    penerimaScanned: scanResult.penerima,
    nominalScanned: scanResult.nominal,
    tanggalScanned: scanResult.tanggal,
    namValid,
    namStatus: nameValidation.status,
    namScore: nameValidation.score,
    nominalValid,
    tanggalValid,
    status,
    alasan,
    rawResponse: scanResult.rawResponse,
  };
}
