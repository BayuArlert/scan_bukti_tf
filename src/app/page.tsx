import Link from "next/link";
import styles from "./home.module.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Rekap Pendapatan Bulanan Toploker",
  description: "Dashboard rekap pendapatan bulanan Toploker. Scan bukti transfer dan record mutasi secara otomatis menggunakan AI.",
};

export default function HomePage() {
  return (
    <div className={styles.container}>
      {/* Background decorations */}
      <div className={styles.bgOrb1} />
      <div className={styles.bgOrb2} />
      <div className={styles.bgOrb3} />

      <main className={styles.main}>
        {/* Header */}
        <header className={styles.header}>
          <div className={styles.logoWrapper}>
            <span className={styles.logoEmoji}>💰</span>
          </div>
          <h1 className={styles.title}>Rekap Pendapatan Bulanan</h1>
          <p className={styles.brand}>Toploker</p>
          <p className={styles.subtitle}>
            Pilih fitur yang ingin kamu gunakan untuk mengelola dan memverifikasi data pendapatan
          </p>
        </header>

        {/* Cards Grid */}
        <section className={styles.cardGrid}>
          {/* Card 1: Scan Bukti TF */}
          <Link href="/scan-bukti-tf" className={styles.card} id="card-scan-bukti-tf">
            <div className={styles.cardGlow} />
            <div className={styles.cardIcon}>
              <span className={styles.iconEmoji}>📋</span>
            </div>
            <div className={styles.cardContent}>
              <h2 className={styles.cardTitle}>Scan Bukti Transfer</h2>
              <p className={styles.cardDesc}>
                Validasi otomatis bukti transfer menggunakan AI. Verifikasi nama penerima, nominal, dan tanggal dari folder atau file ZIP.
              </p>
              <div className={styles.cardTags}>
                <span className={styles.tag}>📂 Folder / ZIP</span>
                <span className={styles.tag}>🤖 AI Powered</span>
                <span className={styles.tag}>📊 Export Excel</span>
              </div>
            </div>
            <div className={styles.cardArrow}>
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                <path d="M4 10h12M10 4l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
          </Link>

          {/* Card 2: Scan Record Mutasi */}
          <Link href="/scan-record-mutasi" className={styles.card} id="card-scan-mutasi">
            <div className={styles.cardGlowPurple} />
            <div className={`${styles.cardIcon} ${styles.cardIconPurple}`}>
              <span className={styles.iconEmoji}>📑</span>
            </div>
            <div className={styles.cardContent}>
              <h2 className={styles.cardTitle}>Scan Record Mutasi</h2>
              <p className={styles.cardDesc}>
                Upload video rekaman mutasi rekening, AI akan mengekstrak dan merekap semua transaksi secara otomatis.
              </p>
              <div className={styles.cardTags}>
                <span className={`${styles.tag} ${styles.tagPurple}`}>🎬 Video Upload</span>
                <span className={`${styles.tag} ${styles.tagPurple}`}>🤖 AI Powered</span>
                <span className={`${styles.tag} ${styles.tagPurple}`}>📊 Export Excel</span>
              </div>
            </div>
            <div className={styles.cardArrow}>
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                <path d="M4 10h12M10 4l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
          </Link>
        </section>

        {/* Footer */}
        <footer className={styles.footer}>
          <p>© 2025 Toploker · Ditenagai AI untuk efisiensi maksimal</p>
        </footer>
      </main>
    </div>
  );
}
