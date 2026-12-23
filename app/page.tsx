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
  RunningText,
  MediaDisplay,
  TransaksiKas,
  formatRupiah,
} from "@/lib/supabase";
import { fetchJadwalKHGT, JadwalSholatHarian } from "@/lib/khgt";
import YouTubeSlidePlayer from "@/components/YouTubeSlidePlayer";
import { Maximize, Wallet } from "lucide-react";

// Kalibrasi geser horizontal (px) agar pinggir kiri huruf l/R (Lazismu) dan B (BSI)
// lurus sejajar tanpa terpengaruh ruang transparan di dalam file PNG masing-masing.
// Angka negatif = geser ke kiri (mendekat ke QR), positif = geser ke kanan.
const GESER_KIRI_LAZISMU = "0px";
const GESER_KIRI_BSI = "0px";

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
    const [resSet, resRun, resMed, resKas] = await Promise.all([
      supabase.from("pengaturan_masjid").select("*").eq("id", 1).single(),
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

  const youtubeVideos = useMemo(
    () => mediaList.filter((m) => m.tipe === "youtube"),
    [mediaList]
  );

  const mp4Videos = useMemo(
    () => mediaList.filter((m) => m.tipe === "video_mp4"),
    [mediaList]
  );

  useEffect(() => {
    if (mediaList.length <= 1) return;
    const currentMedia = mediaList[slideIndex % mediaList.length];
    const isVideo =
      currentMedia?.tipe === "youtube" || currentMedia?.tipe === "video_mp4";

    const durasiMs =
      (isVideo
        ? Math.max(settings.durasi_slide_detik, 30)
        : settings.durasi_slide_detik) * 1000;
    const interval = setTimeout(() => {
      setSlideIndex((prev) => (prev + 1) % mediaList.length);
    }, durasiMs);

    return () => clearTimeout(interval);
  }, [slideIndex, mediaList, settings.durasi_slide_detik]);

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

  const activeIndex = mediaList.length > 0 ? slideIndex % mediaList.length : 0;
  const activeMedia = mediaList.length > 0 ? mediaList[activeIndex] : null;
  const isActiveYouTube = activeMedia?.tipe === "youtube";
  const isActiveMp4 = activeMedia?.tipe === "video_mp4";
  const isActiveVideo = isActiveYouTube || isActiveMp4;

  const menitIqomah = String(Math.floor(iqomahMode.sisaDetik / 60)).padStart(2, "0");
  const detikIqomah = String(iqomahMode.sisaDetik % 60).padStart(2, "0");

  return iqomahMode.aktif ? (
    <div className="relative min-h-screen w-screen flex flex-col items-center justify-center p-8 text-center overflow-hidden font-sans">
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/masjid4.jpeg')" }}
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-[#FFF9D2]/40 backdrop-blur-sm"
      />

      <div className="relative z-10 flex flex-col items-center bg-[#FFEBCC]/80 backdrop-blur-md border-2 border-[#8CC0EB] rounded-3xl px-8 lg:px-14 2xl:px-20 py-8 2xl:py-12 shadow-2xl max-w-4xl">
        <p
          className="text-xl lg:text-2xl 2xl:text-4xl tracking-[0.06em] text-[#1B5E94] font-bold mb-4"
          style={{ fontFamily: "var(--font-lora), Georgia, serif" }}
        >
          Menuju Iqomah Sholat {iqomahMode.sholat} — {settings.nama_masjid}
        </p>
        <div className="text-7xl md:text-9xl 2xl:text-[10rem] font-sans font-bold text-[#FFF9D2] tracking-[0.03em] tabular-nums my-4 bg-[#0B2545]/90 px-10 2xl:px-14 py-6 2xl:py-8 rounded-2xl border border-[#FFF9D2]/50 shadow-xl">
          {menitIqomah}:{detikIqomah}
        </div>
        <p className="text-lg lg:text-xl 2xl:text-3xl text-[#0B2545] font-normal leading-relaxed max-w-3xl mt-2">
          Mohon nonaktifkan atau senyapkan nada dering ponsel Anda demi kekhusyukan ibadah berjamaah.
        </p>
      </div>
    </div>
  ) : (
    <div className="relative min-h-screen lg:h-screen w-full flex flex-col justify-between text-[#0B2545] lg:overflow-hidden font-sans">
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
      <header className="relative z-10 flex items-center justify-between px-4 lg:px-6 pt-2 pb-2 2xl:pb-3 bg-gradient-to-b from-[#8CC0EB]/85 via-[#8CC0EB]/45 to-transparent">
        <div className="flex items-center shrink-0">
          <img
            src="/logo-masjid.png"
            alt="Logo Masjid Asy-Syifa' Muhammadiyah Lamongan"
            className="h-12 sm:h-14 lg:h-16 2xl:h-20 w-auto object-contain mix-blend-multiply"
          />
        </div>

        <button
          onClick={toggleFullscreen}
          title="Layar Penuh TV"
          className="hidden lg:flex p-2 rounded-lg text-[#0B2545]/40 hover:text-[#0B2545] hover:bg-[#FFEBCC]/60 transition"
        >
          <Maximize className="w-5 h-5 2xl:w-6 2xl:h-6" />
        </button>
      </header>

      {/* KONTEN UTAMA */}
      <main className="relative z-10 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 2xl:gap-4 px-4 pt-1 pb-2 min-h-0">
        {/* AREA POSTER & VIDEO (7 KOLOM) */}
        <section className="lg:col-span-7 flex flex-col min-h-[20rem] lg:min-h-0 relative isolate group rounded-2xl overflow-hidden border border-[#8CC0EB]/80 shadow-xl">
          {/* Keep-Alive YouTube */}
          {youtubeVideos.map((yt) => {
            const isYtActive = isActiveYouTube && activeMedia?.id === yt.id;
            return (
              <YouTubeSlidePlayer
                key={yt.id}
                mediaId={String(yt.id)}
                url={yt.url_media}
                judul={yt.judul}
                isActive={isYtActive}
              />
            );
          })}

          {/* Keep-Alive Video MP4 */}
          {mp4Videos.map((mp4) => {
            const isMp4Active = isActiveMp4 && activeMedia?.id === mp4.id;
            return (
              <Mp4SlidePlayer
                key={mp4.id}
                mediaId={String(mp4.id)}
                url={mp4.url_media}
                isActive={isMp4Active}
              />
            );
          })}

          {/* Slide Gambar / Fallback jika belum ada media */}
          {!isActiveVideo && (
            <div className="relative z-10 w-full h-full flex items-center justify-center bg-[#0B2545]/50 backdrop-blur-sm">
              {activeMedia ? (
                <>
                  <img
                    src={activeMedia.url_media}
                    alt={activeMedia.judul}
                    className="max-h-full max-w-full object-contain"
                  />
                  <div className="absolute bottom-3 left-3 bg-[#0B2545]/80 backdrop-blur-md border border-white/30 px-3.5 py-1.5 rounded-lg text-sm xl:text-base 2xl:text-xl font-semibold tracking-[0.01em] text-[#FFF9D2]">
                    {activeMedia.judul}
                  </div>
                </>
              ) : (
                <div className="text-center px-6">
                  <p
                    className="text-lg xl:text-xl 2xl:text-2xl font-bold tracking-[0.01em] text-[#FFF9D2]"
                    style={{
                      fontFamily: "var(--font-lora), Georgia, serif",
                    }}
                  >
                    {settings.nama_masjid}
                  </p>
                  <p className="text-xs xl:text-sm 2xl:text-base font-normal text-white/80 mt-1.5">
                    Belum ada poster atau video aktif. Tambahkan melalui halaman Admin.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Indikator slide hanya tampil saat diarahkan mouse */}
          {mediaList.length > 1 && (
            <div className="absolute top-3 right-3 z-30 flex gap-1.5 bg-[#0B2545]/60 backdrop-blur-sm px-2.5 py-1.5 rounded-full border border-white/30 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
              {mediaList.map((m, idx) => (
                <button
                  key={m.id}
                  onClick={() => setSlideIndex(idx)}
                  className={
                    "h-2 rounded-full transition-all " +
                    (idx === activeIndex ? "w-6 bg-[#8CC0EB]" : "w-2 bg-white/50")
                  }
                />
              ))}
            </div>
          )}
        </section>

        {/* PANEL KANAN: SALDO KAS DIPERLEBAR & QRIS INFAK RINGKAS (5 KOLOM) */}
        <aside className="lg:col-span-5 flex flex-col gap-3 xl:gap-3.5 2xl:gap-4 min-h-0">
          {/* KARTU SALDO KAS MASJID (LEBIH LEGA DENGAN JARAK ANTAR TEKS LEBIH LEBAR) */}
          <div className="flex-none lg:flex-1 min-h-0 flex flex-col justify-center bg-[#FFEBCC]/80 backdrop-blur-md border border-[#8CC0EB] rounded-2xl px-4 py-3.5 sm:px-5 lg:px-5 lg:py-4 xl:px-6 xl:py-3.5 2xl:px-7 2xl:py-6 shadow-xl">
            <div className="flex items-center gap-2.5 2xl:gap-3 text-[#1B5E94]">
              <div className="w-7 h-7 2xl:w-8 2xl:h-8 rounded-lg bg-[#1B5E94]/10 border border-[#1B5E94]/20 flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4 2xl:w-[1.15rem] 2xl:h-[1.15rem]" />
              </div>
              <span className="text-[11px] sm:text-xs lg:text-[11px] xl:text-[0.78rem] 2xl:text-[0.95rem] font-semibold uppercase tracking-[0.08em] leading-snug">
                Saldo Kas Masjid Asy-Syifa Muhammadiyah Lamongan
              </span>
            </div>

            <div className="text-[1.85rem] sm:text-3xl lg:text-[2.1rem] xl:text-[2.35rem] 2xl:text-[3.25rem] font-sans font-bold text-[#0B2545] mt-3 lg:mt-3.5 xl:mt-2.5 2xl:mt-5 leading-none tracking-[-0.025em] tabular-nums break-words">
              {formatRupiah(ringkasanKas.saldoAkhir)}
            </div>

            <div className="w-full h-px bg-[#0B2545]/15 my-3 lg:my-3.5 xl:my-2.5 2xl:my-6" />

            <div className="grid grid-cols-2 gap-4 xl:gap-6 2xl:gap-8">
              <div className="min-w-0">
                <div className="text-xs xl:text-[0.82rem] 2xl:text-[1.02rem] font-medium text-[#334E68] tracking-[0.01em] leading-tight">
                  Total Pemasukan
                </div>
                <div className="text-[1rem] sm:text-base lg:text-[1.1rem] xl:text-[1.25rem] 2xl:text-[1.65rem] font-bold text-[#047857] mt-1.5 xl:mt-1 2xl:mt-2.5 leading-tight tracking-[-0.01em] tabular-nums break-words">
                  + {formatRupiah(ringkasanKas.totalMasuk)}
                </div>
              </div>

              <div className="min-w-0 pl-4 xl:pl-6 2xl:pl-8 border-l border-[#0B2545]/15">
                <div className="text-xs xl:text-[0.82rem] 2xl:text-[1.02rem] font-medium text-[#334E68] tracking-[0.01em] leading-tight">
                  Total Debet / Keluar
                </div>
                <div className="text-[1rem] sm:text-base lg:text-[1.1rem] xl:text-[1.25rem] 2xl:text-[1.65rem] font-bold text-[#B91C1C] mt-1.5 xl:mt-1 2xl:mt-2.5 leading-tight tracking-[-0.01em] tabular-nums break-words">
                  - {formatRupiah(ringkasanKas.totalDebet)}
                </div>
              </div>
            </div>
          </div>

          {/* KARTU QRIS INFAK, LOGO LAZISMU & LOGO BSI (PADDING ATAS-BAWAH RINGKAS, KONTEN TENGAH) */}
          <div className="shrink-0 bg-[#FFEBCC]/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl px-4 py-2.5 sm:px-5 sm:py-3 lg:px-3 lg:py-2.5 xl:px-4 xl:py-3 2xl:px-6 2xl:py-3.5 shadow-xl flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-4">
            {/* Kiri: QR Code + keterangan "Pindai untuk infak" */}
            <div className="shrink-0 max-w-full sm:max-w-[42%] flex flex-col items-center justify-center">
              <div
                className="aspect-square max-w-full bg-white p-2 2xl:p-2.5 rounded-2xl shadow-lg border border-[#8CC0EB]/60 flex items-center justify-center"
                style={{ width: "clamp(7rem, 28vh, 19rem)" }}
              >
                <img
                  src="/qris-infak.png"
                  alt="QRIS Infak Masjid Asy-Syifa'"
                  className="w-full h-full object-contain"
                />
              </div>
              <span className="mt-1.5 2xl:mt-2 text-xs xl:text-[0.8rem] 2xl:text-[1rem] font-semibold text-[#0B2545] tracking-[0.03em] whitespace-nowrap">
                Pindai untuk infak
              </span>
            </div>

            {/* Kanan: Logo Lazismu & Logo BSI rapat ke QR Code, sejajar sisi kiri huruf */}
            <div className="w-fit max-w-full sm:max-w-[54%] sm:shrink-0 min-w-0 flex flex-col items-start justify-center gap-2 xl:gap-2.5 2xl:gap-3">
              <img
                src="/logo-lazismu.png"
                alt="Lazismu RSM Lamongan"
                className="block w-auto h-auto max-w-full object-contain object-left"
                style={{
                  maxHeight: "clamp(3.5rem, 11.5vh, 8.25rem)",
                  maxWidth: "min(100%, 17rem)",
                  transform: "translateX(" + GESER_KIRI_LAZISMU + ")",
                }}
              />

              <img
                src="/logo-bsi.png"
                alt="Bank Syariah Indonesia"
                className="block w-auto h-auto max-w-full object-contain object-left"
                style={{
                  maxHeight: "clamp(4.25rem, 14vh, 10rem)",
                  maxWidth: "min(100%, 22rem)",
                  transform: "translateX(" + GESER_KIRI_BSI + ")",
                }}
              />
            </div>
          </div>
        </aside>
      </main>

      {/* BAR JADWAL SHOLAT */}
      <section className="relative z-10 px-4 pb-2">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 2xl:gap-3">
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
                  "rounded-xl px-4 py-1.5 xl:py-2 2xl:py-2.5 text-center border backdrop-blur-md transition shadow-lg " +
                  (isNext
                    ? "bg-[#1B5E94]/90 border-[#FFF9D2] text-white"
                    : "bg-[#FFEBCC]/70 border-[#8CC0EB]/80 text-[#0B2545]")
                }
              >
                <div
                  className={
                    "text-xs xl:text-sm 2xl:text-base uppercase tracking-[0.1em] font-semibold " +
                    (isNext ? "text-[#FFF9D2]" : "text-[#334E68]")
                  }
                >
                  {item.nama}
                </div>
                <div className="text-2xl lg:text-3xl xl:text-[2.15rem] 2xl:text-[2.75rem] font-sans font-bold tracking-[-0.02em] tabular-nums leading-tight mt-0.5">
                  {item.waktu}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* FOOTER */}
      <footer className="relative z-10 flex items-stretch justify-between bg-gradient-to-t from-[#8CC0EB]/90 via-[#8CC0EB]/70 to-transparent pt-1.5">
        <div className="shrink-0 flex flex-col justify-center bg-gradient-to-t from-[#1B5E94]/35 via-[#1B5E94]/20 to-transparent px-4 sm:px-6 lg:px-8 pt-3 pb-2.5 leading-tight">
          <div className="text-xs sm:text-sm lg:text-base xl:text-lg 2xl:text-[1.35rem] font-semibold tracking-[-0.005em] text-[#0B2545] whitespace-nowrap">
            {now ? formatMasehiLengkap(now) : "Memuat tanggal..."}
          </div>
          <div
            className="text-xs sm:text-sm lg:text-base xl:text-lg 2xl:text-[1.3rem] font-semibold tracking-[0.01em] text-[#103766] whitespace-nowrap mt-0.5"
            style={{ fontFamily: "var(--font-lora), Georgia, serif" }}
          >
            {bersihkanHijriah(jadwal?.hijriah)}
          </div>
        </div>

        <div className="flex-1 min-w-0 overflow-hidden flex items-center px-3 lg:px-5 pt-3 pb-2.5">
          <div className="animate-marquee text-base sm:text-lg lg:text-xl xl:text-2xl 2xl:text-[1.8rem] font-semibold tracking-[0.005em] text-[#0B2545] whitespace-nowrap">
            {runningTexts.length > 0 ? (
              runningTexts.map((r, idx) => (
                <React.Fragment key={r.id}>
                  {idx > 0 && (
                    <span
                      aria-hidden="true"
                      className="inline-block mx-8 lg:mx-10 xl:mx-12 2xl:mx-14 text-[#1B5E94]"
                    >
                      ✦
                    </span>
                  )}
                  <span>{r.teks}</span>
                </React.Fragment>
              ))
            ) : (
              <span>
                Selamat datang di {settings.nama_masjid} — Luruskan dan rapatkan shaf sebelum sholat berjamaah dimulai.
              </span>
            )}
          </div>
        </div>

        <div className="shrink-0 flex flex-col items-end justify-center text-right bg-gradient-to-t from-[#1B5E94]/35 via-[#1B5E94]/20 to-transparent px-4 sm:px-6 lg:px-8 pt-3 pb-2.5">
          <div className="text-xl sm:text-3xl lg:text-4xl xl:text-[2.65rem] 2xl:text-[3.35rem] font-sans font-bold tabular-nums text-[#0B2545] leading-none tracking-[-0.02em]">
            {now ? now.toTimeString().slice(0, 8) : "--:--:--"}
          </div>
          <div className="text-[0.65rem] lg:text-xs xl:text-sm 2xl:text-[0.95rem] uppercase tracking-[0.08em] text-[#103766] mt-1 font-semibold whitespace-nowrap">
            Berikutnya:{" "}
            <span className="text-[#0B2545] font-bold tabular-nums tracking-[0.02em]">
              {sholatBerikutnya.nama} ({sholatBerikutnya.waktu})
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
