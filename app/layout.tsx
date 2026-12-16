import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Display Informasi Masjid Asyifa - Lamongan | KHGT Muhammadiyah",
  description:
    "Dashboard Informasi Masjid Asyifa Kota Lamongan Terintegrasi API KHGT & Supabase",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className="tv-scale">
      <body className="bg-slate-950 text-slate-100 antialiased selection:bg-emerald-500 selection:text-white">
        {children}
      </body>
    </html>
  );
}
