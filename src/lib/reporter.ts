import * as XLSX from "xlsx";
import { ValidationResult } from "./validator";

function statusLabel(status: string): string {
  if (status === "VALID") return "VALID ✓";
  if (status === "FUZZY_MATCH") return "FUZZY (Review)";
  return "INVALID ✗";
}

export function exportToExcel(results: ValidationResult[], filename = "hasil_scan_bukti_tf.xlsx"): void {
  const rows = results.map((r, idx) => ({
    No: idx + 1,
    File: r.fileName,
    Path: r.filePath,
    Daerah: r.daerah,
    "Tanggal Folder": r.tanggalFolder,
    "Tanggal Scan": r.tanggalScanned,
    "Tanggal Valid": r.tanggalValid ? "Ya" : "Tidak",
    "Nominal Folder": r.nominalFolder,
    "Nominal Scan": r.nominalScanned,
    "Nominal Valid": r.nominalValid ? "Ya" : "Tidak",
    "Penerima Scan": r.penerimaScanned,
    "Rekening Scan": r.rekeningScanned,
    "Status Nama": r.namStatus,
    "Score Nama (%)": r.namScore,
    Status: statusLabel(r.status),
    Alasan: r.alasan.join("; "),
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);

  // Lebar kolom
  ws["!cols"] = [
    { wch: 5 },  // No
    { wch: 30 }, // File
    { wch: 50 }, // Path
    { wch: 20 }, // Daerah
    { wch: 15 }, // Tanggal Folder
    { wch: 15 }, // Tanggal Scan
    { wch: 12 }, // Tanggal Valid
    { wch: 15 }, // Nominal Folder
    { wch: 20 }, // Nominal Scan
    { wch: 12 }, // Nominal Valid
    { wch: 30 }, // Penerima Scan
    { wch: 15 }, // Rekening Scan
    { wch: 15 }, // Status Nama
    { wch: 12 }, // Score Nama
    { wch: 15 }, // Status
    { wch: 60 }, // Alasan
  ];

  XLSX.utils.book_append_sheet(wb, ws, "Hasil Scan");

  // Sheet summary
  const totalValid = results.filter((r) => r.status === "VALID").length;
  const totalFuzzy = results.filter((r) => r.status === "FUZZY_MATCH").length;
  const totalInvalid = results.filter((r) => r.status === "INVALID").length;

  const summaryData = [
    { Keterangan: "Total File", Jumlah: results.length },
    { Keterangan: "VALID", Jumlah: totalValid },
    { Keterangan: "FUZZY (Review Manual)", Jumlah: totalFuzzy },
    { Keterangan: "INVALID", Jumlah: totalInvalid },
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summaryData);
  wsSummary["!cols"] = [{ wch: 25 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, "Summary");

  XLSX.writeFile(wb, filename);
}

export function exportToHTML(results: ValidationResult[]): void {
  const totalValid = results.filter((r) => r.status === "VALID").length;
  const totalFuzzy = results.filter((r) => r.status === "FUZZY_MATCH").length;
  const totalInvalid = results.filter((r) => r.status === "INVALID").length;

  const rows = results
    .map((r, idx) => {
      const rowClass =
        r.status === "VALID" ? "valid" : r.status === "FUZZY_MATCH" ? "fuzzy" : "invalid";
      return `
      <tr class="${rowClass}">
        <td>${idx + 1}</td>
        <td title="${r.filePath}">${r.fileName}</td>
        <td>${r.daerah}</td>
        <td>${r.tanggalFolder}</td>
        <td>${r.tanggalScanned || "-"}</td>
        <td>${r.nominalFolder.toLocaleString("id-ID")}</td>
        <td>${r.nominalScanned || "-"}</td>
        <td>
          ${r.penerimaScanned || "-"}<br>
          <small>${r.rekeningScanned || ""}</small>
        </td>
        <td><span class="badge ${rowClass}">${statusLabel(r.status)}</span></td>
        <td>${r.alasan.join("<br>") || "-"}</td>
      </tr>`;
    })
    .join("");

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<title>Hasil Scan Bukti Transfer</title>
<style>
  body { font-family: 'Segoe UI', sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 20px; }
  h1 { color: #38bdf8; margin-bottom: 4px; }
  .subtitle { color: #94a3b8; margin-bottom: 20px; }
  .summary { display: flex; gap: 16px; margin-bottom: 24px; flex-wrap: wrap; }
  .card { background: #1e293b; border-radius: 12px; padding: 16px 24px; min-width: 120px; }
  .card .num { font-size: 2rem; font-weight: 700; }
  .card .label { font-size: 0.85rem; color: #94a3b8; }
  .card.v .num { color: #4ade80; }
  .card.f .num { color: #fbbf24; }
  .card.i .num { color: #f87171; }
  table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
  th { background: #1e293b; padding: 10px 8px; text-align: left; border-bottom: 2px solid #334155; color: #94a3b8; font-weight: 600; }
  td { padding: 8px; border-bottom: 1px solid #1e293b; vertical-align: top; }
  tr.valid td { background: rgba(74, 222, 128, 0.07); }
  tr.fuzzy td { background: rgba(251, 191, 36, 0.07); }
  tr.invalid td { background: rgba(248, 113, 113, 0.07); }
  .badge { padding: 3px 8px; border-radius: 9999px; font-size: 0.75rem; font-weight: 600; }
  .badge.valid { background: #052e16; color: #4ade80; border: 1px solid #4ade80; }
  .badge.fuzzy { background: #1c1408; color: #fbbf24; border: 1px solid #fbbf24; }
  .badge.invalid { background: #1c0505; color: #f87171; border: 1px solid #f87171; }
</style>
</head>
<body>
<h1>📋 Hasil Scan Bukti Transfer</h1>
<p class="subtitle">Dicetak pada: ${new Date().toLocaleString("id-ID")}</p>
<div class="summary">
  <div class="card"><div class="num">${results.length}</div><div class="label">Total File</div></div>
  <div class="card v"><div class="num">${totalValid}</div><div class="label">VALID</div></div>
  <div class="card f"><div class="num">${totalFuzzy}</div><div class="label">FUZZY (Review)</div></div>
  <div class="card i"><div class="num">${totalInvalid}</div><div class="label">INVALID</div></div>
</div>
<table>
<thead>
  <tr>
    <th>No</th><th>File</th><th>Daerah</th>
    <th>Tgl Folder</th><th>Tgl Scan</th>
    <th>Nominal Folder</th><th>Nominal Scan</th>
    <th>Penerima / Rekening</th><th>Status</th><th>Alasan</th>
  </tr>
</thead>
<tbody>${rows}</tbody>
</table>
</body>
</html>`;

  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank");
}
