"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import Link from "next/link";
import { MutasiRow, deduplicateMutasi } from "@/lib/mutasiParser";
import styles from "./page.module.css";
import * as XLSX from "xlsx";

type SamplingFps = 0.5 | 1 | 2;

interface ScanProgress {
  currentFrame: number;
  totalFrames: number;
  foundRows: number;
}

// Ekstrak frame dari video menggunakan HTMLVideoElement + Canvas
async function extractFrames(
  file: File,
  fps: SamplingFps,
  onProgress: (frame: number, total: number) => void
): Promise<{ base64: string; mimeType: string; frameIndex: number }[]> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;

    const url = URL.createObjectURL(file);
    video.src = url;

    video.onloadedmetadata = async () => {
      const duration = video.duration;
      if (!duration || !isFinite(duration)) {
        URL.revokeObjectURL(url);
        reject(new Error("Tidak dapat membaca durasi video"));
        return;
      }

      const interval = 1 / fps;
      const timestamps: number[] = [];
      for (let t = 0; t < duration; t += interval) {
        timestamps.push(Math.min(t, duration - 0.1));
      }

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error("Canvas tidak tersedia"));
        return;
      }

      const frames: { base64: string; mimeType: string; frameIndex: number }[] = [];

      for (let i = 0; i < timestamps.length; i++) {
        onProgress(i + 1, timestamps.length);
        await seekVideo(video, timestamps[i]);

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);

        // Kompres sebagai JPEG (80%) untuk efisiensi
        const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
        const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, "");
        frames.push({ base64, mimeType: "image/jpeg", frameIndex: i });
      }

      URL.revokeObjectURL(url);
      resolve(frames);
    };

    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Video tidak dapat dibuka. Pastikan format video didukung browser (MP4/WebM/MOV)"));
    };
  });
}

function seekVideo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve) => {
    const onSeeked = () => {
      video.removeEventListener("seeked", onSeeked);
      // Tunggu sedikit agar frame benar-benar ter-render
      setTimeout(resolve, 50);
    };
    video.addEventListener("seeked", onSeeked);
    video.currentTime = time;
  });
}



export default function ScanRecordMutasi() {
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [fps, setFps] = useState<SamplingFps>(1);
  const [isDragging, setIsDragging] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [phase, setPhase] = useState<"idle" | "extracting" | "scanning" | "done">("idle");
  const [allRows, setAllRows] = useState<MutasiRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isMounted, setIsMounted] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef(false);

  useEffect(() => { setIsMounted(true); }, []);

  const handleFileSelect = (file: File | null) => {
    if (!file) return;
    const allowed = ["video/mp4", "video/webm", "video/quicktime", "video/x-msvideo", "video/avi"];
    if (!allowed.includes(file.type) && !file.name.match(/\.(mp4|webm|mov|avi)$/i)) {
      setError("Format video tidak didukung. Gunakan MP4, WebM, MOV, atau AVI.");
      return;
    }
    setError(null);
    setVideoFile(file);
    setAllRows([]);
    setPhase("idle");

    // Baca durasi video
    const tmp = document.createElement("video");
    tmp.preload = "metadata";
    const url = URL.createObjectURL(file);
    tmp.src = url;
    tmp.onloadedmetadata = () => {
      setVideoDuration(tmp.duration);
      URL.revokeObjectURL(url);
    };
  };

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFileSelect(file);
  }, []);

  const estimatedFrames = videoFile && videoDuration
    ? Math.max(1, Math.floor(videoDuration * fps))
    : null;

  const startScan = async () => {
    if (!videoFile) return;
    abortRef.current = false;
    setIsScanning(true);
    setError(null);
    setAllRows([]);
    setPhase("extracting");
    setProgress({ currentFrame: 0, totalFrames: 0, foundRows: 0 });

    let frames: { base64: string; mimeType: string; frameIndex: number }[] = [];

    try {
      frames = await extractFrames(videoFile, fps, (cur, total) => {
        setProgress({ currentFrame: cur, totalFrames: total, foundRows: 0 });
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membaca frame video");
      setIsScanning(false);
      setPhase("idle");
      return;
    }

    setPhase("scanning");
    let accumulated: MutasiRow[] = [];

    for (let i = 0; i < frames.length; i++) {
      if (abortRef.current) break;

      setProgress({
        currentFrame: i + 1,
        totalFrames: frames.length,
        foundRows: accumulated.length,
      });

      try {
        const res = await fetch("/api/scan-mutasi", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: frames[i].base64,
            mimeType: frames[i].mimeType,
            frameIndex: frames[i].frameIndex,
          }),
        });

        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.rows) && data.rows.length > 0) {
            accumulated = deduplicateMutasi([...accumulated, ...data.rows]);
            setAllRows([...accumulated]);
          }
        }
      } catch {
        // Lanjutkan ke frame berikutnya meskipun satu frame error
      }
    }

    setProgress((prev) => prev ? { ...prev, foundRows: accumulated.length } : null);
    setPhase("done");
    setIsScanning(false);
  };

  const stopScan = () => {
    abortRef.current = true;
  };

  const exportToExcel = () => {
    if (allRows.length === 0) return;
    const data = allRows.map((r, i) => ({
      "No": i + 1,
      "Tanggal": r.tanggal,
      "Keterangan": r.keterangan,
      "Cab.": r.cabang || "",
      "Mutasi": r.mutasi || "",
      "Saldo": r.saldo || "",
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Record Mutasi");
    XLSX.writeFile(wb, `rekap-mutasi-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const progressPct = progress && progress.totalFrames > 0
    ? Math.round((progress.currentFrame / progress.totalFrames) * 100)
    : 0;

  if (!isMounted) return null;

  return (
    <div className={styles.container}>
      <div className={styles.bgOrb1} />
      <div className={styles.bgOrb2} />

      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.logo}>
            <Link href="/" className={styles.backBtn}>← Beranda</Link>
            <span className={styles.logoIcon}>📑</span>
            <div>
              <h1 className={styles.title}>Scan Record Mutasi</h1>
              <p className={styles.subtitle}>Ekstrak & rekap otomatis transaksi dari video rekaman · AI Powered</p>
            </div>
          </div>
        </div>
      </header>

      <main className={styles.main}>

        {/* Upload */}
        <section className={styles.card}>
          <h2 className={styles.cardTitle}>🎬 Upload Video Mutasi</h2>

          <div
            className={`${styles.dropZone} ${isDragging ? styles.dropZoneActive : ""} ${videoFile ? styles.dropZoneHasFile : ""}`}
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => !isScanning && fileInputRef.current?.click()}
          >
            <div className={styles.dropContent}>
              {videoFile ? (
                <>
                  <span className={styles.dropIcon}>🎥</span>
                  <p className={styles.dropFileName}>{videoFile.name}</p>
                  <p className={styles.dropMeta}>
                    {(videoFile.size / 1024 / 1024).toFixed(1)} MB
                    {videoDuration ? ` · ${Math.floor(videoDuration / 60)}m ${Math.floor(videoDuration % 60)}s` : ""}
                    {estimatedFrames ? ` · ~${estimatedFrames} frame` : ""}
                  </p>
                  {!isScanning && (
                    <p className={styles.dropChange}>Klik untuk ganti video</p>
                  )}
                </>
              ) : (
                <>
                  <span className={styles.dropIcon}>🎬</span>
                  <p className={styles.dropText}>Klik atau drag & drop video di sini</p>
                  <p className={styles.dropHint}>Format yang didukung: MP4, WebM, MOV, AVI</p>
                </>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime,video/x-msvideo,.mp4,.webm,.mov,.avi"
              style={{ display: "none" }}
              onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
            />
          </div>

          {error && <div className={styles.errorBox}>⚠️ {error}</div>}
        </section>

        {/* Konfigurasi & Mulai Scan */}
        {videoFile && (
          <section className={styles.card}>
            <h2 className={styles.cardTitle}>⚙️ Konfigurasi Scan</h2>
            <div className={styles.configRow}>
              <div className={styles.configItem}>
                <label className={styles.configLabel}>Sampling Rate (frame per detik)</label>
                <div className={styles.fpsGroup}>
                  {([0.5, 1, 2] as SamplingFps[]).map((f) => (
                    <button
                      key={f}
                      className={`${styles.fpsBtn} ${fps === f ? styles.fpsBtnActive : ""}`}
                      onClick={() => setFps(f)}
                      disabled={isScanning}
                    >
                      {f} fps
                      <span className={styles.fpsSub}>
                        {f === 0.5 ? "hemat" : f === 1 ? "normal" : "detail"}
                      </span>
                    </button>
                  ))}
                </div>
                <p className={styles.configHint}>
                  {estimatedFrames
                    ? `Estimasi: ~${estimatedFrames} frame akan diproses AI`
                    : "Pilih video terlebih dahulu"}
                </p>
              </div>
            </div>

            <div className={styles.actionRow}>
              {!isScanning ? (
                <button className={styles.scanBtn} onClick={startScan}>
                  🔍 Mulai Scan
                </button>
              ) : (
                <button className={styles.stopBtn} onClick={stopScan}>
                  ⏹ Hentikan
                </button>
              )}
            </div>
          </section>
        )}

        {/* Progress */}
        {progress && phase !== "idle" && (
          <section className={styles.card}>
            <div className={styles.progressHeader}>
              <h2 className={styles.cardTitle}>
                {phase === "extracting" ? "🎞️ Membaca Frame Video..." : phase === "scanning" ? "🤖 Scan AI..." : "✅ Selesai"}
              </h2>
              <span className={styles.progressPct}>{progressPct}%</span>
            </div>
            <div className={styles.progressTrack}>
              <div className={styles.progressBar} style={{ width: `${progressPct}%` }} />
            </div>
            <div className={styles.progressMeta}>
              <span>
                {phase === "extracting"
                  ? `Mengekstrak frame ${progress.currentFrame} / ${progress.totalFrames}`
                  : `Frame ${progress.currentFrame} / ${progress.totalFrames}`}
              </span>
              <span className={styles.progressFound}>
                {progress.foundRows > 0 ? `✨ ${progress.foundRows} baris mutasi ditemukan` : "Mencari data mutasi..."}
              </span>
            </div>
          </section>
        )}

        {/* Hasil */}
        {allRows.length > 0 && (
          <section className={styles.card}>
            <div className={styles.tableHeader}>
              <h2 className={styles.cardTitle}>
                📊 Hasil Rekap Mutasi
                <span className={styles.rowCount}>{allRows.length} baris</span>
              </h2>
              <div className={styles.exportBtns}>
                <button className={styles.exportBtn} onClick={exportToExcel}>
                  📊 Export Excel
                </button>
              </div>
            </div>

            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>No</th>
                    <th>Tgl.</th>
                    <th>Keterangan</th>
                    <th>Cab.</th>
                    <th className={styles.mutasiCol}>Mutasi</th>
                    <th>Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {allRows.map((row, idx) => {
                    const isCr = row.mutasi?.toUpperCase().includes("CR");
                    const isDr = row.mutasi?.toUpperCase().includes("DR");
                    return (
                      <tr key={idx} className={isCr ? styles.rowKredit : isDr ? styles.rowDebit : ""}>
                        <td className={styles.noCol}>{idx + 1}</td>
                        <td className={styles.tglCol}>{row.tanggal || <span className={styles.na}>-</span>}</td>
                        <td className={styles.ketCol}>{row.keterangan || <span className={styles.na}>-</span>}</td>
                        <td className={styles.cabCol}>{row.cabang || <span className={styles.na}>-</span>}</td>
                        <td className={isCr ? styles.kreditVal : isDr ? styles.debitVal : styles.saldoVal}>
                          {row.mutasi || <span className={styles.na}>-</span>}
                        </td>
                        <td className={styles.saldoVal}>{row.saldo || <span className={styles.na}>-</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Empty state setelah scan selesai */}
        {phase === "done" && allRows.length === 0 && (
          <section className={styles.card}>
            <div className={styles.emptyState}>
              <span className={styles.emptyIcon}>🔍</span>
              <p className={styles.emptyTitle}>Tidak ada data mutasi ditemukan</p>
              <p className={styles.emptyDesc}>
                Pastikan video berisi tampilan tabel mutasi rekening yang jelas dan terbaca.
                Coba tingkatkan frame rate sampling.
              </p>
            </div>
          </section>
        )}

      </main>
    </div>
  );
}
