export interface MutasiRow {
  tanggal: string;
  keterangan: string;
  cabang: string;
  mutasi: string;   // format asli dari layar, e.g. "75,000.00 CR" atau "160,000.00 DR"
  saldo: string;    // format asli dari layar, e.g. "137,141,610.66"
  frameIndex: number;
}

/**
 * Parse response AI menjadi array MutasiRow.
 */
export function parseMutasiResponse(text: string, frameIndex: number): MutasiRow[] {
  if (!text) return [];

  const cleaned = text
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed)) {
      return parsed
        .filter((r: Record<string, unknown>) => r && typeof r === "object")
        .map((r: Record<string, unknown>) => ({
          tanggal:    String(r.tanggal    || r.date   || r.tgl  || "").trim(),
          keterangan: String(r.keterangan || r.description || r.desc || "").trim(),
          cabang:     String(r.cabang     || r.cab    || r.branch || "").trim(),
          mutasi:     String(r.mutasi     || r.mutation || "").trim(),
          saldo:      String(r.saldo      || r.balance || "").trim(),
          frameIndex,
        }))
        // Hanya ambil baris yang punya keterangan DAN mutasi berisi angka
        .filter((r: MutasiRow) => {
          if (!r.keterangan && !r.tanggal) return false;
          // Baris valid harus punya mutasi berisi angka (bukan kosong atau hanya "-")
          const hasMutasi = /\d/.test(r.mutasi);
          return hasMutasi;
        });
    }
    if (typeof parsed === "object" && parsed !== null) {
      const r = parsed as Record<string, unknown>;
      const row: MutasiRow = {
        tanggal:    String(r.tanggal    || "").trim(),
        keterangan: String(r.keterangan || "").trim(),
        cabang:     String(r.cabang     || "").trim(),
        mutasi:     String(r.mutasi     || "").trim(),
        saldo:      String(r.saldo      || "").trim(),
        frameIndex,
      };
      return row.tanggal || row.keterangan ? [row] : [];
    }
  } catch {
    // fallback ke regex
  }

  // Fallback: cari baris yang mengandung pola tanggal
  const rows: MutasiRow[] = [];
  const lines = cleaned.split("\n");
  const datePattern = /\b(\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?|\d{1,2}\s+\w{3,9}\s+\d{4})\b/i;

  for (const line of lines) {
    const dateMatch = line.match(datePattern);
    if (dateMatch) {
      rows.push({
        tanggal:    dateMatch[1],
        keterangan: line.replace(dateMatch[0], "").trim(),
        cabang:     "",
        mutasi:     "",
        saldo:      "",
        frameIndex,
      });
    }
  }

  return rows;
}

/**
 * Deduplikasi — key utama: mutasi + saldo (paling konsisten antar frame).
 * Jika ada dua baris dengan mutasi+saldo sama, pertahankan yang keterangannya lebih lengkap.
 * Juga forward-fill tanggal kosong dari baris sebelumnya.
 */
export function deduplicateMutasi(rows: MutasiRow[]): MutasiRow[] {
  // 1. Forward-fill tanggal kosong
  let lastDate = "";
  const filled = rows.map((r) => {
    if (r.tanggal) {
      lastDate = r.tanggal;
      return r;
    }
    return { ...r, tanggal: lastDate };
  });

  // 2. Dedup dengan key: normalisasi(mutasi) + normalisasi(saldo)
  //    Prioritaskan baris dengan keterangan paling panjang
  const map = new Map<string, MutasiRow>();

  for (const row of filled) {
    const mutasiNorm = row.mutasi.replace(/\s+/g, "").toLowerCase();
    const saldoNorm  = row.saldo.replace(/[\s,]/g, "");

    // Hanya buat key dedup jika mutasi punya angka
    if (!/\d/.test(mutasiNorm)) continue;

    const key = `${mutasiNorm}|${saldoNorm}`;

    const existing = map.get(key);
    if (!existing) {
      map.set(key, row);
    } else {
      // Ambil yang keterangannya lebih panjang / data lebih lengkap
      const existingScore = (existing.keterangan?.length ?? 0) + (existing.cabang ? 1 : 0);
      const newScore      = (row.keterangan?.length ?? 0) + (row.cabang ? 1 : 0);
      if (newScore > existingScore) {
        map.set(key, row);
      }
    }
  }

  const result = Array.from(map.values())
    // Bersihkan keterangan yang terpotong (diakhiri "-")
    .map((r) => ({
      ...r,
      keterangan: r.keterangan.replace(/-\s*$/, "").trim(),
    }));

  // 3. Urutkan berdasarkan saldo (saldo naik = urutan kronologis transaksi)
  return result.sort((a, b) => {
    const sa = parseSaldoNum(a.saldo);
    const sb = parseSaldoNum(b.saldo);
    if (sa !== sb) return sa - sb;
    return normalizeDateSort(a.tanggal).localeCompare(normalizeDateSort(b.tanggal));
  });
}

function parseSaldoNum(saldo: string): number {
  return parseFloat(saldo.replace(/[^0-9.]/g, "")) || 0;
}

function normalizeDateSort(raw: string): string {
  if (!raw) return "9999-99-99";
  const m1 = raw.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?$/);
  if (m1) {
    const yr = m1[3] ? m1[3].padStart(4, "20") : "9999";
    return `${yr}-${m1[2].padStart(2, "0")}-${m1[1].padStart(2, "0")}`;
  }
  const m2 = raw.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (m2) return `${m2[1]}-${m2[2].padStart(2, "0")}-${m2[3].padStart(2, "0")}`;
  return raw;
}
