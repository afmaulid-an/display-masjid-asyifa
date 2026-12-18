"use client";

import React, {
  useEffect,
  useMemo,
  useState,
  useCallback,
  useRef,
} from "react";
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
import YouTubeSlidePlayer from "@/components/YouTubeSlidePlayer";
import { Wallet, Megaphone, Maximize } from "lucide-react";

type SlideItem =
  | { kind: "grafik" }
  | { kind: "media"; data: MediaDisplay };

function formatTanggalLokal(date: Date): string {
  const tahun = date.getFullYear();
  const bulan = String(date.getMonth() + 1).padStart(2, "0");
  const hari = String(date.getDate()).padStart(2, "0");
  return tahun + "-" + bulan + "-" + hari;
}

function formatMasehiLengkap(date: Date): string {
  return date.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function bersihkanHijriah(teks?: string): string {
  if (!teks) return "Kalender Hijriah";
  const bersih = teks
    .replace(/\s*\(?\bKHGT\b\)?\s*/gi, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return bersih || "Kalender Hijriah";
}

function Mp4SlidePlayer({
  mediaId,
  url,
  isActive,
}: {
  mediaId: string;
  url: string;
  isActive: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSavedSecRef = useRef(-1);
  const storageKey = "mp4_pos_" + mediaId;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (isActive) {
      video.muted = true;
      video.play().catch(() => {});
    } else {
      if (Number.isFinite(video.currentTime) && video.currentTime > 0) {
        try {
          localStorage.setItem(storageKey, String(video.currentTime));
        } catch {
          // abaikan jika storage tidak tersedia
        }
      }
      video.pause();
    }
  }, [isActive, storageKey]);

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      const saved = Number(localStorage.getItem(storageKey) || "0");
      if (
        Number.isFinite(saved) &&
        saved > 1 &&
        Number.isFinite(video.duration) &&
        saved < video.duration - 1
      ) {
        video.currentTime = saved;
      }
    } catch {
      // abaikan jika storage tidak tersedia
    }
    if (isActive) {
      video.muted = true;
      video.play().catch(() => {});
    }
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video || !isActive) return;
    const sec = Math.floor(video.currentTime);
    if (Number.isFinite(sec) && sec > 0 && sec !== lastSavedSecRef.current) {
      lastSavedSecRef.current = sec;
      try {
        localStorage.setItem(storageKey, String(video.currentTime));
      } catch {
        // abaikan jika storage tidak tersedia
      }
    }
  };

  const wrapperClass =
    "absolute inset-0 w-full h-full bg-[#0B2545] pointer-events-none flex items-center justify-center " +
    (isActive ? "z-20" : "z-0");

  return (
    <div
      aria-hidden={!isActive}
      className={wrapperClass}
      style={{ opacity: isActive ? 1 : 0.001 }}
    >
      <video
        ref={videoRef}
        src={url}
        muted
        loop
        playsInline
        preload="auto"
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        className="w-full h-full object-contain pointer-events-none"
      />
    </div>
  );
}

export default function MasjidDisplayPage() {
  const [settings, setSettings] = useState<PengaturanMasjid>({
    id: 1,
    nama_masjid: "Masjid Asyifa",
    alamat: "Kota Lamongan, Kab. Lamongan, Jawa Timur",
    lokasi_nama: "Kota Lamongan, Jawa Timur",
    lat: -7.119,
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
      .on("postgres_changes", { event: "*", schema: "public" }, () => {
        loadSemuaData();
      })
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

  const youtubeVideos = useMemo(
    () => mediaList.filter((m) => m.tipe === "youtube"),
    [mediaList]
  );

  const mp4Videos = useMemo(
    () => mediaList.filter((m) => m.tipe === "video_mp4"),
    [mediaList]
  );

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
    const jamMenit = jam + ":" + menit;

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

  const activeSlide: SlideItem = daftarSlide[slideIndex % daftarSlide.length] || {
    kind: "grafik",
  };
  const isActiveYouTube =
    activeSlide.kind === "media" && activeSlide.data.tipe === "youtube";
  const isActiveMp4 =
    activeSlide.kind === "media" && activeSlide.data.tipe === "video_mp4";
  const isActiveVideo = isActiveYouTube || isActiveMp4;

  const teksBerjalanGabungan =
    runningTexts.length > 0
      ? runningTexts.map((r) => r.teks).join("   ✦   ")
      : "Selamat datang di " +
        settings.nama_masjid +
        " — Luruskan dan rapatkan shaf sebelum sholat berjamaah dimulai.";

  const menitIqomah = String(Math.floor(iqomahMode.sisaDetik / 60)).padStart(2, "0");
  const detikIqomah = String(iqomahMode.sisaDetik % 60).padStart(2, "0");

  return iqomahMode.aktif ? (
    <div className="relative min-h-screen w-screen flex flex-col items-center justify-center p-8 text-center overflow-hidden">
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/masjid4.jpeg')" }}
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-[#FFF9D2]/40 backdrop-blur-sm"
      />

      <div className="relative z-10 flex flex-col items-center bg-[#FFEBCC]/80 backdrop-blur-md border-2 border-[#8CC0EB] rounded-3xl px-8 lg:px-14 py-8 shadow-2xl max-w-3xl">
        <p
          className="text-xl lg:text-2xl uppercase tracking-widest text-[#1B5E94] font-bold mb-4"
          style={{ fontFamily: "var(--font-roboto-slab), Georgia, serif" }}
        >
          Menuju Iqomah Sholat {iqomahMode.sholat} — {settings.nama_masjid}
        </p>
        <div className="text-7xl md:text-9xl font-mono font-extrabold text-[#FFF9D2] tracking-wider my-4 bg-[#0B2545]/90 px-10 py-6 rounded-2xl border border-[#FFF9D2]/50 shadow-xl">
          {menitIqomah}:{detikIqomah}
        </div>
        <p className="text-lg lg:text-xl text-[#0B2545] font-medium max-w-2xl mt-2">
          Mohon nonaktifkan atau senyapkan nada dering ponsel Anda demi kekhusyukan ibadah berjamaah.
        </p>
      </div>
    </div>
  ) : (
    <div className="relative min-h-screen lg:h-screen w-full flex flex-col justify-between text-[#0B2545] lg:overflow-hidden">
      {/* Lapisan 1: Foto Background Masjid Asyifa */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/masjid4.jpeg')" }}
      />
      {/* Lapisan 2: Overlay Tipis #FFF9D2 */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-[#FFF9D2]/20"
      />

      {/* HEADER */}
      <header className="relative z-10 flex items-center justify-between px-4 lg:px-6 pt-2 pb-4 bg-gradient-to-b from-[#8CC0EB]/85 via-[#8CC0EB]/45 to-transparent">
        <div className="flex items-center shrink-0">
          <img
            src="/logo-masjid.png"
            alt="Logo Masjid Asy-Syifa' Muhammadiyah Lamongan"
            className="h-12 sm:h-14 lg:h-16 w-auto object-contain mix-blend-multiply"
          />
        </div>

        <button
          onClick={toggleFullscreen}
          title="Layar Penuh TV"
          className="hidden lg:flex p-2 rounded-lg text-[#0B2545]/40 hover:text-[#0B2545] hover:bg-[#FFEBCC]/60 transition"
        >
          <Maximize className="w-5 h-5" />
        </button>
      </header>

      {/* KONTEN UTAMA */}
      <main className="relative z-10 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 px-4 pt-1 pb-3 min-h-0">
        {/* AREA MEDIA & GRAFIK (8 KOLOM) */}
        <section className="lg:col-span-8 flex flex-col min-h-[20rem] lg:min-h-0 relative isolate group rounded-2xl overflow-hidden border border-[#8CC0EB]/80 shadow-xl">
          {/* Keep-Alive YouTube (tetap bermain diam-diam agar kontrol sementara tidak muncul ulang) */}
          {youtubeVideos.map((yt) => {
            const ytIdStr = String(yt.id);
            const isYtActive =
              isActiveYouTube &&
              activeSlide.kind === "media" &&
              activeSlide.data.id === yt.id;
            return (
              <YouTubeSlidePlayer
                key={yt.id}
                mediaId={ytIdStr}
                url={yt.url_media}
                judul={yt.judul}
                isActive={isYtActive}
              />
            );
          })}

          {/* Keep-Alive Video MP4 (100% bersih tanpa tombol/logo & lanjut tepat dari detik terakhir) */}
          {mp4Videos.map((mp4) => {
            const isMp4Active =
              isActiveMp4 &&
              activeSlide.kind === "media" &&
              activeSlide.data.id === mp4.id;
            return (
              <Mp4SlidePlayer
                key={mp4.id}
                mediaId={String(mp4.id)}
                url={mp4.url_media}
                isActive={isMp4Active}
              />
            );
          })}

          {/* Slide non-Video (Grafik & Gambar) */}
          {!isActiveVideo && (
            <div className="relative z-10 w-full h-full">
              {activeSlide.kind === "grafik" ? (
                <KasChart transaksi={transaksi} />
              ) : (
                <div className="relative w-full h-full flex items-center justify-center bg-[#0B2545]/50 backdrop-blur-sm">
                  <img
                    src={activeSlide.data.url_media}
                    alt={activeSlide.data.judul}
                    className="max-h-full max-w-full object-contain"
                  />
                  <div className="absolute bottom-3 left-3 bg-[#0B2545]/80 backdrop-blur-md border border-white/30 px-3 py-1 rounded-lg text-sm font-medium text-[#FFF9D2]">
                    {activeSlide.data.judul}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Indikator slide hanya tampil saat diarahkan mouse agar video bersih di TV */}
          {daftarSlide.length > 1 && (
            <div className="absolute top-3 right-3 z-30 flex gap-1.5 bg-[#0B2545]/60 backdrop-blur-sm px-2.5 py-1.5 rounded-full border border-white/30 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
              {daftarSlide.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => setSlideIndex(idx)}
                  className={
                    "h-2 rounded-full transition-all " +
                    (idx === slideIndex % daftarSlide.length
                      ? "w-6 bg-[#8CC0EB]"
                      : "w-2 bg-white/50")
                  }
                />
              ))}
            </div>
          )}
        </section>

        {/* PANEL KANAN: SALDO KAS & PENGUMUMAN */}
        <aside className="lg:col-span-4 flex flex-col gap-4 min-h-0">
          <div className="bg-[#FFEBCC]/70 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-4 shadow-xl">
            <div className="flex items-center justify-between text-[#1B5E94] mb-1">
              <span className="text-xs uppercase tracking-wider font-bold flex items-center gap-1.5">
                <Wallet className="w-4 h-4 text-[#1B5E94]" /> Saldo Kas{" "}
                {settings.nama_masjid}
              </span>
            </div>
            <div
              className="text-2xl lg:text-3xl font-extrabold text-[#0B2545] my-1"
              style={{ fontFamily: "var(--font-roboto-slab), Georgia, serif" }}
            >
              {formatRupiah(ringkasanKas.saldoAkhir)}
            </div>
            <div className="grid grid-cols-2 gap-2 mt-3 pt-2.5 border-t border-[#0B2545]/15 text-xs">
              <div>
                <span className="text-[#334E68] font-medium block">
                  Total Pemasukan
                </span>
                <span className="text-[#047857] font-bold text-sm lg:text-base">
                  + {formatRupiah(ringkasanKas.totalMasuk)}
                </span>
              </div>
              <div>
                <span className="text-[#334E68] font-medium block">
                  Total Debet / Keluar
                </span>
                <span className="text-[#BE123C] font-bold text-sm lg:text-base">
                  - {formatRupiah(ringkasanKas.totalDebet)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex-1 bg-[#FFEBCC]/70 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-4 flex flex-col min-h-0 overflow-hidden shadow-xl">
            <h2
              className="text-sm lg:text-base uppercase tracking-wider font-bold text-[#0B2545] flex items-center gap-2 mb-3"
              style={{ fontFamily: "var(--font-roboto-slab), Georgia, serif" }}
            >
              <Megaphone className="w-4 h-4 text-[#B45309]" /> Informasi & Pengumuman
            </h2>
            <div className="flex-1 space-y-3 overflow-y-auto pr-1">
              {pengumuman.length === 0 ? (
                <p className="text-sm text-[#334E68] font-medium">
                  Belum ada pengumuman aktif.
                </p>
              ) : (
                pengumuman.map((item) => (
                  <div
                    key={item.id}
                    className="bg-white/60 border-l-4 border-[#1B5E94] rounded-r-xl p-3 shadow-sm"
                  >
                    <h3
                      className="font-bold text-[#0B2545] text-base leading-snug"
                      style={{ fontFamily: "var(--font-roboto-slab), Georgia, serif" }}
                    >
                      {item.judul}
                    </h3>
                    <p className="text-xs lg:text-sm text-[#1E3A5F] mt-1 whitespace-pre-line">
                      {item.isi}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </main>

      {/* BAR JADWAL SHOLAT */}
      <section className="relative z-10 px-4 pb-2">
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
                className={
                  "rounded-xl px-4 py-2 text-center border backdrop-blur-md transition shadow-lg " +
                  (isNext
                    ? "bg-[#1B5E94]/90 border-[#FFF9D2] text-white"
                    : "bg-[#FFEBCC]/70 border-[#8CC0EB]/80 text-[#0B2545]")
                }
              >
                <div
                  className={
                    "text-xs uppercase tracking-wider font-bold " +
                    (isNext ? "text-[#FFF9D2]" : "text-[#334E68]")
                  }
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

      {/* FOOTER */}
      <footer className="relative z-10 flex items-stretch justify-between bg-gradient-to-t from-[#8CC0EB]/90 via-[#8CC0EB]/70 to-transparent pt-2">
        <div className="shrink-0 flex flex-col justify-center bg-gradient-to-t from-[#1B5E94]/35 via-[#1B5E94]/20 to-transparent px-4 sm:px-6 lg:px-8 pt-4 pb-2.5 leading-tight">
          <div className="text-xs sm:text-sm lg:text-base font-bold text-[#0B2545] whitespace-nowrap">
            {now ? formatMasehiLengkap(now) : "Memuat tanggal..."}
          </div>
          <div
            className="text-xs sm:text-sm lg:text-base font-semibold text-[#103766] whitespace-nowrap mt-0.5"
            style={{ fontFamily: "var(--font-roboto-slab), Georgia, serif" }}
          >
            {bersihkanHijriah(jadwal?.hijriah)}
          </div>
        </div>

        <div className="flex-1 min-w-0 overflow-hidden flex items-center px-3 lg:px-5 pt-4 pb-2.5">
          <div className="animate-marquee text-base sm:text-lg lg:text-xl font-bold text-[#0B2545] whitespace-nowrap">
            {teksBerjalanGabungan}
          </div>
        </div>

        <div className="shrink-0 flex flex-col items-end justify-center text-right bg-gradient-to-t from-[#1B5E94]/35 via-[#1B5E94]/20 to-transparent px-4 sm:px-6 lg:px-8 pt-4 pb-2.5">
          <div className="text-xl sm:text-3xl lg:text-4xl font-mono font-extrabold text-[#0B2545] leading-none tracking-wide">
            {now ? now.toTimeString().slice(0, 8) : "--:--:--"}
          </div>
          <div className="text-[0.65rem] lg:text-xs uppercase tracking-wider text-[#103766] mt-1 font-bold whitespace-nowrap">
            Berikutnya:{" "}
            <span className="text-[#0B2545] font-extrabold">
              {sholatBerikutnya.nama} ({sholatBerikutnya.waktu})
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
