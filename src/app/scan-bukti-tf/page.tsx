"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { parseFromFileList, parseFromZip, ScanItem } from "@/lib/parseStructure";
import { validateResult, ValidationResult } from "@/lib/validator";
import { exportToExcel, exportToHTML } from "@/lib/reporter";
import Link from "next/link";
import styles from "./page.module.css";

type InputMode = "folder" | "zip";

interface ScanProgress {
  current: number;
  total: number;
  currentFile: string;
}

async function fileToBase64(
  file: File | { name: string; arrayBuffer: () => Promise<ArrayBuffer> }
): Promise<{ base64: string; mimeType: string }> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);

  const ext = file.name.toLowerCase().split(".").pop() || "jpg";
  const mimeMap: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    gif: "image/gif",
    bmp: "image/bmp",
    webp: "image/webp",
    heic: "image/heic",
    heif: "image/heif",
  };
  return { base64, mimeType: mimeMap[ext] || "image/jpeg" };
}

async function scanImage(base64: string, mimeType: string) {
  const res = await fetch("/api/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageBase64: base64, mimeType }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || "Scan failed");
  }
  return res.json();
}

export default function ScanBuktiTF() {
  const [inputMode, setInputMode] = useState<InputMode>("folder");
  const [isDragging, setIsDragging] = useState(false);
  const [scanItems, setScanItems] = useState<ScanItem[]>([]);
  const [results, setResults] = useState<ValidationResult[]>([]);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [isMounted, setIsMounted] = useState(false);

  const folderInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setIsMounted(true);
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute("webkitdirectory", "");
      folderInputRef.current.setAttribute("directory", "");
    }
  }, []);

  const handleFolderSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    setResults([]);
    const items = await parseFromFileList(files);
    if (items.length === 0) {
      setError("Tidak ditemukan gambar dalam struktur folder yang valid (mainFolder/tanggal/daerahNominal/gambar)");
      return;
    }
    setScanItems(items);
  };

  const handleZipSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    setResults([]);
    const items = await parseFromZip(files[0]);
    if (items.length === 0) {
      setError("Tidak ditemukan gambar dalam ZIP dengan struktur yang valid");
      return;
    }
    setScanItems(items);
  };

  const startScan = async () => {
    if (scanItems.length === 0) return;
    setIsScanning(true);
    setError(null);
    setResults([]);

    const allResults: ValidationResult[] = [];

    for (let i = 0; i < scanItems.length; i++) {
      const item = scanItems[i];
      setProgress({ current: i + 1, total: scanItems.length, currentFile: item.fileName });

      // Throttle: delay 1 detik antar request agar tidak kena rate limit
      if (i > 0) {
        await new Promise((r) => setTimeout(r, 1000));
      }

      try {
        const { base64, mimeType } = await fileToBase64(item.file);
        const scanResult = await scanImage(base64, mimeType);

        const validated = validateResult(
          item.filePath,
          item.fileName,
          item.daerah,
          item.tanggalFolder,
          item.nominalFolder,
          scanResult
        );
        allResults.push(validated);
        setResults([...allResults]);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        allResults.push(
          validateResult(item.filePath, item.fileName, item.daerah, item.tanggalFolder, item.nominalFolder, {
            penerima: "",
            nominal: "",
            tanggal: "",
            rawResponse: `ERROR: ${message}`,
          })
        );
        setResults([...allResults]);
      }
    }

    setProgress(null);
    setIsScanning(false);
  };


  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      if (inputMode === "zip") {
        const file = e.dataTransfer.files[0];
        if (file && (file.name.endsWith(".zip"))) {
          await handleZipSelect(e.dataTransfer.files);
        }
      }
    },
    [inputMode]
  );

  const filteredResults = results.filter((r) => filterStatus === "ALL" || r.status === filterStatus);
  const totalValid = results.filter((r) => r.status === "VALID").length;
  const totalFuzzy = results.filter((r) => r.status === "FUZZY_MATCH").length;
  const totalInvalid = results.filter((r) => r.status === "INVALID").length;

  const progressPct = progress ? Math.round((progress.current / progress.total) * 100) : 0;

  if (!isMounted) return null;

  return (
    <div className={styles.container}>
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.logo}>
            <Link href="/" className={styles.backBtn} title="Kembali ke Beranda">
              ← Beranda
            </Link>
            <span className={styles.logoIcon}>📋</span>
            <div>
              <h1 className={styles.title}>Scan Bukti Transfer</h1>
              <p className={styles.subtitle}>Validasi otomatis menggunakan AI · gemma-3-27b-it</p>
            </div>
          </div>
        </div>
      </header>

      <main className={styles.main}>
        {/* Upload Section */}
        <section className={styles.card}>
          <h2 className={styles.cardTitle}>📁 Input Bukti Transfer</h2>

          {/* Mode Toggle */}
          <div className={styles.modeToggle}>
            <button
              className={`${styles.modeBtn} ${inputMode === "folder" ? styles.modeBtnActive : ""}`}
              onClick={() => { setInputMode("folder"); setScanItems([]); setResults([]); }}
            >
              📂 Folder
            </button>
            <button
              className={`${styles.modeBtn} ${inputMode === "zip" ? styles.modeBtnActive : ""}`}
              onClick={() => { setInputMode("zip"); setScanItems([]); setResults([]); }}
            >
              🗜️ ZIP
            </button>
          </div>

          {/* Drop Zone */}
          <div
            className={`${styles.dropZone} ${isDragging ? styles.dropZoneActive : ""}`}
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => inputMode === "folder" ? folderInputRef.current?.click() : zipInputRef.current?.click()}
          >
            <div className={styles.dropContent}>
              <span className={styles.dropIcon}>{inputMode === "folder" ? "📂" : "🗜️"}</span>
              <p className={styles.dropText}>
                {inputMode === "folder"
                  ? "Klik atau drag & drop folder di sini"
                  : "Klik atau drag & drop file ZIP di sini"}
              </p>
              <p className={styles.dropHint}>
                Struktur: <code>MainFolder / Tanggal / NamaDaerah_Nominal / gambar.jpg</code>
              </p>
            </div>

            <input
              ref={folderInputRef}
              type="file"
              style={{ display: "none" }}
              {...({ webkitdirectory: "", directory: "" } as any)}
              multiple
              onChange={(e) => handleFolderSelect(e.target.files)}
            />
            <input
              ref={zipInputRef}
              type="file"
              style={{ display: "none" }}
              accept=".zip"
              onChange={(e) => handleZipSelect(e.target.files)}
            />
          </div>

          {/* File Count */}
          {scanItems.length > 0 && (
            <div className={styles.fileCount}>
              <span className={styles.badge}>✅ {scanItems.length} file gambar ditemukan</span>
              <button
                className={styles.scanBtn}
                onClick={startScan}
                disabled={isScanning}
              >
                {isScanning ? "⏳ Scanning..." : "🔍 Mulai Scan"}
              </button>
            </div>
          )}

          {error && <div className={styles.errorBox}>⚠️ {error}</div>}
        </section>

        {/* Progress */}
        {progress && (
          <section className={styles.card}>
            <h2 className={styles.cardTitle}>⏳ Progress Scanning</h2>
            <div className={styles.progressInfo}>
              <span>{progress.current} / {progress.total}</span>
              <span>{progressPct}%</span>
            </div>
            <div className={styles.progressTrack}>
              <div className={styles.progressBar} style={{ width: `${progressPct}%` }} />
            </div>
            <p className={styles.progressFile}>📄 {progress.currentFile}</p>
          </section>
        )}

        {/* Summary */}
        {results.length > 0 && (
          <>
            <section className={styles.summaryGrid}>
              <div className={styles.summaryCard}>
                <div className={styles.summaryNum}>{results.length}</div>
                <div className={styles.summaryLabel}>Total File</div>
              </div>
              <div className={`${styles.summaryCard} ${styles.summaryValid}`}>
                <div className={styles.summaryNum}>{totalValid}</div>
                <div className={styles.summaryLabel}>VALID</div>
              </div>
              <div className={`${styles.summaryCard} ${styles.summaryFuzzy}`}>
                <div className={styles.summaryNum}>{totalFuzzy}</div>
                <div className={styles.summaryLabel}>FUZZY (Review)</div>
              </div>
              <div className={`${styles.summaryCard} ${styles.summaryInvalid}`}>
                <div className={styles.summaryNum}>{totalInvalid}</div>
                <div className={styles.summaryLabel}>INVALID</div>
              </div>
            </section>

            {/* Results Table */}
            <section className={styles.card}>
              <div className={styles.tableHeader}>
                <h2 className={styles.cardTitle}>📊 Hasil Validasi</h2>
                <div className={styles.tableActions}>
                  {/* Filter */}
                  <select
                    className={styles.filterSelect}
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                  >
                    <option value="ALL">Semua ({results.length})</option>
                    <option value="VALID">VALID ({totalValid})</option>
                    <option value="FUZZY_MATCH">FUZZY ({totalFuzzy})</option>
                    <option value="INVALID">INVALID ({totalInvalid})</option>
                  </select>
                  {/* Export Buttons */}
                  <button className={styles.exportBtn} onClick={() => exportToExcel(results)}>
                    📊 Export Excel
                  </button>
                  <button className={styles.exportBtnHtml} onClick={() => exportToHTML(results)}>
                    🌐 Export HTML
                  </button>
                </div>
              </div>

              <div className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>No</th>
                      <th>File</th>
                      <th>Daerah</th>
                      <th>Tgl Folder</th>
                      <th>Tgl Scan</th>
                      <th>Nominal Folder</th>
                      <th>Nominal Scan</th>
                      <th>Penerima Scan</th>
                      <th>Status</th>
                      <th>Keterangan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredResults.map((r, idx) => (
                      <tr key={r.filePath} className={styles[`row${r.status}`]}>
                        <td>{idx + 1}</td>
                        <td>
                          <span className={styles.fileName} title={r.filePath}>{r.fileName}</span>
                        </td>
                        <td>{r.daerah}</td>
                        <td>{r.tanggalFolder}</td>
                        <td>{r.tanggalScanned || <span className={styles.na}>-</span>}</td>
                        <td>{r.nominalFolder.toLocaleString("id-ID")}</td>
                        <td>{r.nominalScanned || <span className={styles.na}>-</span>}</td>
                        <td>
                          <span className={styles.recipient}>{r.penerimaScanned || <span className={styles.na}>-</span>}</span>
                        </td>
                        <td>
                          <span className={`${styles.statusBadge} ${styles[`badge${r.status}`]}`}>
                            {r.status === "VALID" ? "✓ VALID" : r.status === "FUZZY_MATCH" ? "⚠ FUZZY" : "✗ INVALID"}
                          </span>
                        </td>
                        <td>
                          {r.alasan.length === 0 ? (
                            <span className={styles.na}>-</span>
                          ) : (
                            <ul className={styles.alasanList}>
                              {r.alasan.map((a, i) => <li key={i}>{a}</li>)}
                            </ul>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
