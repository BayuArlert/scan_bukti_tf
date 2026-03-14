import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Scan Bukti Transfer | Validasi Otomatis AI",
  description: "Tools validasi bukti transfer otomatis menggunakan AI gemma-3-27b-it. Verifikasi nama penerima, nominal, dan tanggal dari folder struktur.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
