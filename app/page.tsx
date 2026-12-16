"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  supabase,
  PengaturanMasjid,
  Pengumuman,
  RunningText,
  MediaDisplay,
  TransaksiKas,
  formatRupiah,
} from "@/lib/supabase";
import { fetchJadwalKHGT, JadwalSholatHarian } from "@/lib/khgt";
import KasChart from "@/components/KasChart";
import { MapPin, Wallet, Megaphone, Maximize } from "lucide-react";

type SlideItem =
  | { kind: "grafik" }
  | { kind: "media"; data: MediaDisplay };

function ubahKeYouTubeEmbed(url: string): string {
  const regExp =
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
  const match = url.match(regExp);
  if (match && match[1]) {
    return `https://www.youtube.com/embed/${match[1]}?autoplay=1&mute=1&loop=1&playlist=${match[1]}&controls=0&rel=0`;
  }
  return url;
}

function formatTanggalLokal(date: Date): string {
  const tahun = date.getFullYear();
  const bulan = String(date.getMonth() + 1).padStart(2, "0");
  const hari = String(date.getDate()).padStart(2, "0");
  return `${tahun}-${bulan}-${hari}`;
}

export default function MasjidDisplayPage() {
  const [settings, setSettings] = useState<PengaturanMasjid>({
    id: 1,
    nama_masjid: "Masjid Asyifa",
    alamat: "Kota Lamongan, Kab. Lamongan, Jawa Timur",
    lokasi_nama: "Kota Lamongan, Jawa Timur",
    lat: -7.1190,
    lng: 112.4172,
    iqomah_subuh: 12,
    iqomah_dzuhur: 10,
    iqomah_ashar: 10,
    iqomah_maghrib: 7,
    iqomah_isya: 10,
    durasi_slide_detik: 15,
  });

  const [pengumuman, setPengumuman] = useState<Pengumuman[]>([]);
  const [runningTexts, setRunningTexts] = useState<RunningText[]>([]);
  const [mediaList, setMediaList] = useState<MediaDisplay[]>([]);
  const [transaksi, setTransaksi] = useState<TransaksiKas[]>([]);
  const [jadwal, setJadwal] = useState<JadwalSholatHarian | null>(null);

  const [now, setNow] = useState<Date | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [iqomahMode, setIqomahMode] = useState<{
    aktif: boolean;
    sholat: string;
    sisaDetik: number;
  }>({ aktif: false, sholat: "", sisaDetik: 0 });

  const loadSemuaData = useCallback(async () => {
    const [resSet, resPeng, resRun, resMed, resKas] = await Promise.all([
      supabase.from("pengaturan_masjid").select("*").eq("id", 1).single(),
      supabase
        .from("pengumuman")
        .select("*")
        .eq("aktif", true)
        .order("created_at", { ascending: false }),
      supabase
        .from("running_text")
        .select("*")
        .eq("aktif", true)
        .order("urutan", { ascending: true }),
      supabase
        .from("media_display")
        .select("*")
        .eq("aktif", true)
        .order("created_at", { ascending: false }),
      supabase
        .from("transaksi_kas")
        .select("*")
        .order("tanggal", { ascending: false }),
    ]);

    if (resSet.data) setSettings(resSet.data);
    if (resPeng.data) setPengumuman(resPeng.data);
    if (resRun.data) setRunningTexts(resRun.data);
    if (resMed.data) setMediaList(resMed.data);
    if (resKas.data) setTransaksi(resKas.data);
  }, []);

  useEffect(() => {
    loadSemuaData();

    const channel = supabase
      .channel("display-masjid-asyifa-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public" },
        () => {
          loadSemuaData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadSemuaData]);

  const tanggalHariIni = now ? formatTanggalLokal(now) : "";
  useEffect(() => {
    if (!tanggalHariIni) return;
    fetchJadwalKHGT(settings.lat, settings.lng, tanggalHariIni).then((data) => {
      if (data) setJadwal(data);
    });
  }, [settings.lat, settings.lng, tanggalHariIni]);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => {
      const current = new Date();
      setNow(current);

      setIqomahMode((prev) => {
        if (prev.aktif) {
          if (prev.sisaDetik <= 1) {
            return { aktif: false, sholat: "", sisaDetik: 0 };
          }
          return { ...prev, sisaDetik: prev.sisaDetik - 1 };
        }

        if (jadwal && current.getSeconds() === 0) {
          const jamMenit = current.toTimeString().slice(0, 5);
          const mapSholat: { nama: string; waktu: string; jeda: number }[] = [
            { nama: "Subuh", waktu: jadwal.subuh, jeda: settings.iqomah_subuh },
            { nama: "Dzuhur", waktu: jadwal.dzuhur, jeda: settings.iqomah_dzuhur },
            { nama: "Ashar", waktu: jadwal.ashar, jeda: settings.iqomah_ashar },
            { nama: "Maghrib", waktu: jadwal.maghrib, jeda: settings.iqomah_maghrib },
            { nama: "Isya", waktu: jadwal.isya, jeda: settings.iqomah_isya },
          ];

          const cocok = mapSholat.find((s) => s.waktu === jamMenit);
          if (cocok && cocok.jeda > 0) {
            return {
              aktif: true,
              sholat: cocok.nama,
              sisaDetik: cocok.jeda * 60,
            };
          }
        }
        return prev;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [jadwal, settings]);

  const daftarSlide: SlideItem[] = useMemo(() => {
    const slides: SlideItem[] = [{ kind: "grafik" }];
    mediaList.forEach((m) => slides.push({ kind: "media", data: m }));
    return slides;
  }, [mediaList]);

  useEffect(() => {
    if (daftarSlide.length <= 1) return;
    const currentSlide = daftarSlide[slideIndex % daftarSlide.length];
    const isVideo =
      currentSlide?.kind === "media" &&
      (currentSlide.data.tipe === "youtube" ||
        currentSlide.data.tipe === "video_mp4");

    const durasiMs =
      (isVideo
        ? Math.max(settings.durasi_slide_detik, 30)
        : settings.durasi_slide_detik) * 1000;
    const interval = setTimeout(() => {
      setSlideIndex((prev) => (prev + 1) % daftarSlide.length);
    }, durasiMs);

    return () => clearTimeout(interval);
  }, [slideIndex, daftarSlide, settings.durasi_slide_detik]);

  const ringkasanKas = useMemo(() => {
    let totalMasuk = 0;
    let totalDebet = 0;
    transaksi.forEach((t) => {
      if (t.jenis === "pemasukan") totalMasuk += Number(t.nominal);
      else totalDebet += Number(t.nominal);
    });
    return {
      totalMasuk,
      totalDebet,
      saldoAkhir: totalMasuk - totalDebet,
    };
  }, [transaksi]);

  const sholatBerikutnya = useMemo(() => {
    if (!jadwal || !now || jadwal.subuh === "--:--") {
      return { nama: "Memuat", waktu: "--:--" };
    }
    const jam = String(now.getHours()).padStart(2, "0");
    const menit = String(now.getMinutes()).padStart(2, "0");
    const jamMenit = `${jam}:${menit}`;

    const list = [
      { nama: "Subuh", waktu: jadwal.subuh },
      { nama: "Syuruq", waktu: jadwal.syuruq },
      { nama: "Dzuhur", waktu: jadwal.dzuhur },
      { nama: "Ashar", waktu: jadwal.ashar },
      { nama: "Maghrib", waktu: jadwal.maghrib },
      { nama: "Isya", waktu: jadwal.isya },
    ].filter((item) => /^\d{2}:\d{2}$/.test(item.waktu));

    if (list.length === 0) return { nama: "Memuat", waktu: "--:--" };
    return list.find((item) => item.waktu > jamMenit) || list[0];
  }, [jadwal, now]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const activeSlide = daftarSlide[slideIndex % daftarSlide.length] || {
    kind: "grafik",
  };

  const teksBerjalanGabungan =
    runningTexts.length > 0
      ? runningTexts.map((r) => r.teks).join("   ✦   ")
      : `Selamat datang di ${settings.nama_masjid} — Luruskan dan rapatkan shaf sebelum sholat berjamaah dimulai.`;

  if (iqomahMode.aktif) {
    const menit = String(Math.floor(iqomahMode.sisaDetik / 60)).padStart(2, "0");
    const detik = String(iqomahMode.sisaDetik % 60).padStart(2, "0");
    return (
      <div className="min-h-screen w-screen bg-gradient-to-br from-emerald-950 via-slate-950 to-emerald-900 flex flex-col items-center justify-center p-8 text-center">
        <p className="text-2xl uppercase tracking-widest text-emerald-400 font-semibold mb-3">
          Menuju Iqomah Sholat {iqomahMode.sholat} — {settings.nama_masjid}
        </p>
        <div className="text-8xl md:text-9xl font-mono font-extrabold text-white tracking-wider my-6 bg-slate-900/70 px-10 py-6 rounded-3xl border border-emerald-500/40 shadow-2xl">
          {menit}:{detik}
        </div>
        <p className="text-xl text-slate-300 max-w-2xl">
          Mohon nonaktifkan atau senyapkan nada dering ponsel Anda demi kekhusyukan ibadah berjamaah.
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen w-full flex flex-col justify-between bg-slate-950 lg:overflow-hidden">
      {/* HEADER */}
      <header className="flex flex-col md:flex-row items-center justify-between px-6 py-3 bg-gradient-to-r from-emerald-950 via-slate-900 to-slate-950 border-b border-emerald-800/40 gap-2">
        <div className="flex items-center gap-3 text-center md:text-left">
          <div>
            <h1 className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
              {settings.nama_masjid}
            </h1>
            <p className="text-xs lg:text-sm text-emerald-300 flex items-center justify-center md:justify-start gap-1.5">
              <MapPin className="w-4 h-4 shrink-0" />
              <span>
                {settings.alamat} ({settings.lokasi_nama})
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-5">
          <div className="text-right">
            <div className="text-lg lg:text-xl font-bold text-amber-400">
              {jadwal?.hijriah || "Kalender Hijriah KHGT"}
            </div>
            <div className="text-xs lg:text-sm text-slate-300">
              {jadwal?.masehi ||
                (now
                  ? now.toLocaleDateString("id-ID", {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })
                  : "Memuat tanggal...")}
            </div>
          </div>

          <div className="bg-slate-900 border border-emerald-500/40 px-4 py-1.5 rounded-xl text-center">
            <div className="text-3xl lg:text-4xl font-mono font-extrabold text-emerald-400 leading-none">
              {now ? now.toTimeString().slice(0, 8) : "--:--:--"}
            </div>
            <div className="text-[0.65rem] uppercase tracking-wider text-slate-400 mt-1">
              Berikutnya:{" "}
              <span className="text-white font-semibold">
                {sholatBerikutnya.nama} ({sholatBerikutnya.waktu})
              </span>
            </div>
          </div>

          <button
            onClick={toggleFullscreen}
            title="Layar Penuh TV"
            className="hidden lg:flex p-2.5 rounded-xl bg-slate-800/80 hover:bg-emerald-700 text-slate-300 hover:text-white transition"
          >
            <Maximize className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* KONTEN UTAMA (TENGAH) */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 min-h-0">
        {/* AREA MEDIA & GRAFIK (8 KOLOM) */}
        <section className="lg:col-span-8 flex flex-col min-h-[20rem] lg:min-h-0 relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-800 shadow-xl">
          {activeSlide.kind === "grafik" ? (
            <KasChart transaksi={transaksi} />
          ) : activeSlide.data.tipe === "gambar" ? (
            <div className="relative w-full h-full flex items-center justify-center bg-black">
              <img
                src={activeSlide.data.url_media}
                alt={activeSlide.data.judul}
                className="max-h-full max-w-full object-contain"
              />
              <div className="absolute bottom-3 left-3 bg-slate-950/80 backdrop-blur px-3 py-1 rounded-lg text-sm font-medium text-white">
                {activeSlide.data.judul}
              </div>
            </div>
          ) : activeSlide.data.tipe === "youtube" ? (
            <iframe
              src={ubahKeYouTubeEmbed(activeSlide.data.url_media)}
              title={activeSlide.data.judul}
              className="w-full h-full border-0"
              allow="autoplay; encrypted-media"
              allowFullScreen
            />
          ) : (
            <video
              src={activeSlide.data.url_media}
              autoPlay
              muted
              loop
              playsInline
              className="w-full h-full object-contain bg-black"
            />
          )}

          {daftarSlide.length > 1 && (
            <div className="absolute top-3 right-3 flex gap-1.5 bg-slate-950/70 px-2.5 py-1.5 rounded-full">
              {daftarSlide.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => setSlideIndex(idx)}
                  className={`h-2 rounded-full transition-all ${
                    idx === slideIndex % daftarSlide.length
                      ? "w-6 bg-emerald-400"
                      : "w-2 bg-slate-600"
                  }`}
                />
              ))}
            </div>
          )}
        </section>

        {/* PANEL KANAN: SALDO KAS & PENGUMUMAN TEKS (4 KOLOM) */}
        <aside className="lg:col-span-4 flex flex-col gap-4 min-h-0">
          <div className="bg-gradient-to-br from-emerald-900/50 to-slate-900 border border-emerald-700/40 rounded-2xl p-4 shadow-lg">
            <div className="flex items-center justify-between text-emerald-300 mb-1">
              <span className="text-xs uppercase tracking-wider font-semibold flex items-center gap-1.5">
                <Wallet className="w-4 h-4" /> Saldo Kas {settings.nama_masjid}
              </span>
            </div>
            <div className="text-2xl lg:text-3xl font-extrabold text-white my-1">
              {formatRupiah(ringkasanKas.saldoAkhir)}
            </div>
            <div className="grid grid-cols-2 gap-2 mt-3 pt-2.5 border-t border-slate-700/60 text-xs">
              <div>
                <span className="text-slate-400 block">Total Pemasukan</span>
                <span className="text-emerald-400 font-bold text-sm">
                  + {formatRupiah(ringkasanKas.totalMasuk)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Total Debet / Keluar</span>
                <span className="text-rose-400 font-bold text-sm">
                  - {formatRupiah(ringkasanKas.totalDebet)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex-1 bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col min-h-0 overflow-hidden">
            <h2 className="text-sm uppercase tracking-wider font-bold text-amber-400 flex items-center gap-2 mb-3">
              <Megaphone className="w-4 h-4" /> Informasi & Pengumuman
            </h2>
            <div className="flex-1 space-y-3 overflow-y-auto pr-1">
              {pengumuman.length === 0 ? (
                <p className="text-sm text-slate-400">
                  Belum ada pengumuman aktif.
                </p>
              ) : (
                pengumuman.map((item) => (
                  <div
                    key={item.id}
                    className="bg-slate-800/70 border-l-4 border-emerald-500 rounded-r-xl p-3"
                  >
                    <h3 className="font-bold text-white text-base leading-snug">
                      {item.judul}
                    </h3>
                    <p className="text-xs lg:text-sm text-slate-300 mt-1 whitespace-pre-line">
                      {item.isi}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </main>

      {/* BAR JADWAL SHOLAT KHGT */}
      <section className="px-4 pb-3">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            { nama: "Subuh", waktu: jadwal?.subuh || "--:--" },
            { nama: "Syuruq", waktu: jadwal?.syuruq || "--:--" },
            { nama: "Dzuhur", waktu: jadwal?.dzuhur || "--:--" },
            { nama: "Ashar", waktu: jadwal?.ashar || "--:--" },
            { nama: "Maghrib", waktu: jadwal?.maghrib || "--:--" },
            { nama: "Isya", waktu: jadwal?.isya || "--:--" },
          ].map((item) => {
            const isNext = sholatBerikutnya.nama === item.nama;
            return (
              <div
                key={item.nama}
                className={`rounded-xl px-4 py-2.5 text-center border transition ${
                  isNext
                    ? "bg-emerald-600 border-emerald-300 text-white shadow-lg shadow-emerald-950"
                    : "bg-slate-900 border-slate-800 text-slate-200"
                }`}
              >
                <div
                  className={`text-xs uppercase tracking-wider font-semibold ${
                    isNext ? "text-emerald-100" : "text-slate-400"
                  }`}
                >
                  {item.nama}
                </div>
                <div className="text-2xl lg:text-3xl font-mono font-extrabold mt-0.5">
                  {item.waktu}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* FOOTER RUNNING TEXT */}
      <footer className="bg-emerald-950 border-t border-emerald-700/50 py-2 overflow-hidden">
        <div className="animate-marquee text-base lg:text-lg font-medium text-emerald-100">
          {teksBerjalanGabungan}
        </div>
      </footer>
    </div>
  );
}
