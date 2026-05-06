import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rekap Pendapatan Bulanan Toploker",
  description: "Dashboard rekap pendapatan bulanan Toploker. Scan bukti transfer dan record mutasi secara otomatis menggunakan AI.",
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
