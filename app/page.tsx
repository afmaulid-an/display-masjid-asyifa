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
import { Maximize, Wallet, Info } from "lucide-react";

type PengaturanMasjidExt = PengaturanMasjid & {
  kecepatan_running_text?: number | null;
  teks_iqomah?: string | null;
  info_iqomah?: string | null;
};

type MediaDisplayExt = MediaDisplay & {
  durasi_detik?: number | null;
};

const DEFAULT_KECEPATAN_RUNNING_TEXT = 60;
const DEFAULT_TEKS_IQOMAH =
  "Mohon nonaktifkan atau senyapkan nada dering ponsel Anda demi kekhusyukan ibadah berjamaah.";

const CACHE_RUNNING_TEXT_KEY = "cache_running_text_v1";
const CACHE_KECEPATAN_RT_KEY = "cache_kecepatan_rt_v1";
const CACHE_TEKS_IQOMAH_KEY = "cache_teks_iqomah_v1";
const CACHE_INFO_IQOMAH_KEY = "cache_info_iqomah_v1";

// Konfigurasi Cache API lokal untuk video MP4 (hemat egress Supabase)
const VIDEO_CACHE_NAME = "masjid-video-cache-v1";
const MAX_CACHE_FILE_BYTES = 55 * 1024 * 1024; // 55 MB (aman untuk batas upload 50 MB Supabase)
const CACHE_RETRY_COOLDOWN_MS = 5 * 60 * 1000; // jeda 5 menit jika unduhan cache gagal
const VIDEO_STORAGE_PREFIX = "mp4_pos_";

const inFlightVideoDownloads = new Map<string, Promise<boolean>>();
const failedCacheUntil = new Map<string, number>();
const nonCacheableUrls = new Set<string>();

function normalizeCacheKey(url: string): string {
  if (typeof window === "undefined") return url;
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return url;
  }
}

function canUseCacheApi(): boolean {
  return typeof window !== "undefined" && "caches" in window;
}

function requestPersistentStorage(): void {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return;
  navigator.storage.persist().catch(() => {
    // abaikan jika browser tidak mengizinkan
  });
}

async function readCachedVideoResponse(url: string): Promise<Response | null> {
  if (!canUseCacheApi()) return null;
  try {
    const key = normalizeCacheKey(url);
    const cache = await window.caches.open(VIDEO_CACHE_NAME);
    const match = await cache.match(key);
    return match || null;
  } catch {
    return null;
  }
}

async function deleteCachedVideo(url: string): Promise<void> {
  if (!canUseCacheApi()) return;
  try {
    const key = normalizeCacheKey(url);
    const cache = await window.caches.open(VIDEO_CACHE_NAME);
    await cache.delete(key);
  } catch {
    // abaikan
  }
}

async function ensureVideoCached(url: string): Promise<boolean> {
  const cleanUrl = (url || "").trim();
  if (!cleanUrl || !canUseCacheApi()) return false;

  const key = normalizeCacheKey(cleanUrl);
  if (nonCacheableUrls.has(key)) return false;

  const existingHit = await readCachedVideoResponse(key);
  if (existingHit) return true;

  const retryAfter = failedCacheUntil.get(key) || 0;
  if (Date.now() < retryAfter) return false;

  const inFlight = inFlightVideoDownloads.get(key);
  if (inFlight) return inFlight;

  const downloadPromise = (async (): Promise<boolean> => {
    try {
      const res = await fetch(key, { mode: "cors", credentials: "omit" });
      if (res.type === "opaque" || res.status !== 200) {
        res.body?.cancel?.().catch(() => {});
        failedCacheUntil.set(key, Date.now() + CACHE_RETRY_COOLDOWN_MS);
        return false;
      }

      const contentLength = Number(res.headers.get("content-length") || "0");
      if (contentLength > MAX_CACHE_FILE_BYTES) {
        res.body?.cancel?.().catch(() => {});
        nonCacheableUrls.add(key);
        return false;
      }

      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      const isVideoType =
        contentType.startsWith("video/") ||
        contentType.includes("octet-stream") ||
        contentType === "";
      if (!isVideoType) {
        res.body?.cancel?.().catch(() => {});
        nonCacheableUrls.add(key);
        return false;
      }

      if (navigator.storage?.estimate) {
        try {
          const est = await navigator.storage.estimate();
          const quota = est.quota || 0;
          const usage = est.usage || 0;
          const estimatedNeed =
            (contentLength > 0 ? contentLength : 20 * 1024 * 1024) +
            20 * 1024 * 1024;
          if (quota > 0 && quota - usage < estimatedNeed) {
            res.body?.cancel?.().catch(() => {});
            nonCacheableUrls.add(key);
            return false;
          }
        } catch {
          // abaikan jika estimate tidak tersedia
        }
      }

      const cache = await window.caches.open(VIDEO_CACHE_NAME);
      await cache.put(key, res);
      failedCacheUntil.delete(key);
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === "QuotaExceededError") {
        nonCacheableUrls.add(key);
      } else {
        failedCacheUntil.set(key, Date.now() + CACHE_RETRY_COOLDOWN_MS);
      }
      return false;
    } finally {
      inFlightVideoDownloads.delete(key);
    }
  })();

  inFlightVideoDownloads.set(key, downloadPromise);
  return downloadPromise;
}

async function cleanupOldVideoCache(activeUrls: string[]): Promise<void> {
  if (!canUseCacheApi()) return;
  try {
    const keepSet = new Set<string>();
    activeUrls.forEach((u) => {
      const clean = (u || "").trim();
      if (clean) keepSet.add(normalizeCacheKey(clean));
    });
    inFlightVideoDownloads.forEach((_, key) => {
      keepSet.add(key);
    });

    const cache = await window.caches.open(VIDEO_CACHE_NAME);
    const keys = await cache.keys();
    await Promise.all(
      keys
        .filter((req) => !keepSet.has(normalizeCacheKey(req.url)))
        .map((req) => cache.delete(req))
    );
  } catch {
    // abaikan
  }
}

type SocialKey = "instagram" | "facebook" | "youtube" | "tiktok" | "website";

const SOCIAL_MEDIA_LIST: { key: SocialKey; label: string }[] = [
  { key: "instagram", label: "@masjid.asysyifarsml" },
  { key: "facebook", label: "Masjid Asy-Syifa" },
  { key: "youtube", label: "@MasjidAsySyifaRSML" },
  { key: "tiktok", label: "masjid_asysyifarsml" },
  { key: "website", label: "www.masjidasyifalamongan.com" },
];

const SERIF_STYLE: React.CSSProperties = {
  fontFamily: "var(--font-lora), Georgia, serif",
};

function SocialIcon({ type }: { type: SocialKey }) {
  const sizeStyle: React.CSSProperties = {
    width: "1.28em",
    height: "1.28em",
  };

  if (type === "instagram") {
    return (
      <svg
        viewBox="0 0 24 24"
        style={sizeStyle}
        className="shrink-0 drop-shadow-xs"
        aria-label="Instagram"
      >
        <defs>
          <linearGradient
            id="ig-grad-asyifa"
            x1="0%"
            y1="100%"
            x2="100%"
            y2="0%"
          >
            <stop offset="0%" stopColor="#F58529" />
            <stop offset="40%" stopColor="#DD2A7B" />
            <stop offset="75%" stopColor="#8134AF" />
            <stop offset="100%" stopColor="#515BD4" />
          </linearGradient>
        </defs>
        <rect width="24" height="24" rx="6" fill="url(#ig-grad-asyifa)" />
        <rect
          x="5.2"
          y="5.2"
          width="13.6"
          height="13.6"
          rx="4"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.9"
        />
        <circle
          cx="12"
          cy="12"
          r="3.1"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.9"
        />
        <circle cx="16.1" cy="7.9" r="1.05" fill="#FFFFFF" />
      </svg>
    );
  }

  if (type === "facebook") {
    return (
      <svg
        viewBox="0 0 24 24"
        style={sizeStyle}
        className="shrink-0 drop-shadow-xs"
        aria-label="Facebook"
      >
        <rect width="24" height="24" rx="6" fill="#1877F2" />
        <path
          d="M13.6 20v-7h2.4l.4-2.8h-2.8V8.4c0-.8.2-1.4 1.4-1.4h1.5V4.5c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2H8.2V13h2.4v7h3z"
          fill="#FFFFFF"
        />
      </svg>
    );
  }

  if (type === "youtube") {
    return (
      <svg
        viewBox="0 0 24 24"
        style={sizeStyle}
        className="shrink-0 drop-shadow-xs"
        aria-label="YouTube"
      >
        <rect width="24" height="24" rx="6" fill="#FF0000" />
        <path
          d="M19.2 8.7c-.2-.7-.7-1.2-1.4-1.4C16.6 7 12 7 12 7s-4.6 0-5.8.3c-.7.2-1.2.7-1.4 1.4C4.5 9.9 4.5 12 4.5 12s0 2.1.3 3.3c.2.7.7 1.2 1.4 1.4C7.4 17 12 17 12 17s4.6 0 5.8-.3c.7-.2 1.2-.7 1.4-1.4.3-1.2.3-3.3.3-3.3s0-2.1-.3-3.3z"
          fill="#FFFFFF"
        />
        <polygon points="10.4,9.8 14.7,12 10.4,14.2" fill="#FF0000" />
      </svg>
    );
  }

  if (type === "tiktok") {
    const notePath =
      "M12.5 5H14.8C14.8 6.9 16.1 8.2 18 8.3V10.6C16.7 10.5 15.6 10.1 14.8 9.4V14.8A4.5 4.5 0 1 1 10.3 10.3V12.6A2.2 2.2 0 1 0 12.5 14.8Z";
    return (
      <svg
        viewBox="0 0 24 24"
        style={sizeStyle}
        className="shrink-0 drop-shadow-xs"
        aria-label="TikTok"
      >
        <rect width="24" height="24" rx="6" fill="#0F172A" />
        <path d={notePath} fill="#25F4EE" transform="translate(-0.7, -0.5)" />
        <path d={notePath} fill="#FE2C55" transform="translate(0.7, 0.5)" />
        <path d={notePath} fill="#FFFFFF" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      style={sizeStyle}
      className="shrink-0 drop-shadow-xs"
      aria-label="Website"
    >
      <rect width="24" height="24" rx="6" fill="#1B5E94" />
      <circle
        cx="12"
        cy="12"
        r="6.8"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.6"
      />
      <ellipse
        cx="12"
        cy="12"
        rx="3.1"
        ry="6.8"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.5"
      />
      <path d="M5.5 9.8h13M5.5 14.2h13" stroke="#FFFFFF" strokeWidth="1.5" />
    </svg>
  );
}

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

function RunningTextMarquee({
  items,
  fallbackText,
  speedPxPerSec = DEFAULT_KECEPATAN_RUNNING_TEXT,
}: {
  items: RunningText[];
  fallbackText: string;
  speedPxPerSec?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const singleRef = useRef<HTMLDivElement | null>(null);
  const offsetRef = useRef<number>(0);
  const singleWidthRef = useRef<number>(0);
  const speedRef = useRef<number>(speedPxPerSec);
  const [repeatCount, setRepeatCount] = useState<number>(3);

  useEffect(() => {
    speedRef.current = Math.max(15, Math.min(250, Number(speedPxPerSec) || 60));
  }, [speedPxPerSec]);

  const daftarTeks = useMemo(() => {
    const valid = items
      .filter((r) => (r.teks || "").trim().length > 0)
      .map((r) => ({ id: String(r.id), teks: r.teks.trim() }));
    return valid.length > 0 ? valid : [{ id: "default", teks: fallbackText }];
  }, [items, fallbackText]);

  const contentKey = useMemo(
    () => daftarTeks.map((d) => d.id + ":" + d.teks).join("||"),
    [daftarTeks]
  );

  // Ukur lebar 1 set teks & tentukan jumlah duplikasi agar layar selalu penuh tanpa jeda
  useEffect(() => {
    let cancelled = false;

    const ukur = () => {
      if (cancelled) return;
      const container = containerRef.current;
      const single = singleRef.current;
      if (!container || !single) return;

      const containerW = container.getBoundingClientRect().width;
      const singleW = single.getBoundingClientRect().width;
      if (singleW <= 0) return;

      singleWidthRef.current = singleW;
      offsetRef.current = offsetRef.current % singleW;

      if (containerW > 0) {
        const needed = Math.max(2, Math.ceil(containerW / singleW) + 1);
        setRepeatCount((prev) => (prev === needed ? prev : needed));
      }
    };

    ukur();
    const raf = requestAnimationFrame(ukur);
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(ukur).catch(() => {});
    }

    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(ukur)
        : null;
    if (ro) {
      if (containerRef.current) ro.observe(containerRef.current);
      if (singleRef.current) ro.observe(singleRef.current);
    }
    window.addEventListener("resize", ukur);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      window.removeEventListener("resize", ukur);
    };
  }, [contentKey]);

  // Engine scroll requestAnimationFrame: langsung muncul di x=0, loop mulus tanpa jeda
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      const track = trackRef.current;
      const single = singleRef.current;
      if (track && single) {
        let singleW = singleWidthRef.current;
        if (singleW <= 0) {
          singleW = single.getBoundingClientRect().width;
          singleWidthRef.current = singleW;
        }
        if (singleW > 0) {
          offsetRef.current =
            (offsetRef.current + speedRef.current * dt) % singleW;
          track.style.transform =
            "translate3d(" + -offsetRef.current.toFixed(2) + "px, 0, 0)";
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const copies = Array.from({ length: repeatCount }, (_, i) => i);

  return (
    <div
      ref={containerRef}
      className="flex-1 min-w-0 overflow-hidden flex items-center px-3 lg:px-4 pt-3 pb-2.5"
    >
      <div
        ref={trackRef}
        className="flex w-max items-center will-change-transform text-base sm:text-lg lg:text-xl xl:text-2xl 2xl:text-[1.78rem] font-medium tracking-[0.01em] text-[#0B2545]"
        style={{ transform: "translate3d(0, 0, 0)" }}
      >
        {copies.map((copyIdx) => (
          <div
            key={"copy-" + copyIdx}
            ref={copyIdx === 0 ? singleRef : undefined}
            aria-hidden={copyIdx > 0}
            className="flex items-center shrink-0 whitespace-nowrap"
          >
            {daftarTeks.map((item) => (
              <React.Fragment key={"copy-" + copyIdx + "-" + item.id}>
                <span>{item.teks}</span>
                <span
                  aria-hidden="true"
                  className="inline-block mx-5 lg:mx-6 xl:mx-7 2xl:mx-8 text-[#1B5E94]/80 text-[0.8em]"
                >
                  ✦
                </span>
              </React.Fragment>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Mp4SlidePlayer({
  mediaId,
  url,
}: {
  mediaId: string;
  url: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSavedSecRef = useRef(-1);
  const storageKey = VIDEO_STORAGE_PREFIX + mediaId;

  const [videoSrc, setVideoSrc] = useState<string | null>(null);
  const [isBlobSource, setIsBlobSource] = useState<boolean>(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  const savePosition = useCallback(() => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.currentTime) || video.currentTime <= 0) {
      return;
    }
    try {
      localStorage.setItem(storageKey, String(video.currentTime));
    } catch {
      // abaikan jika storage tidak tersedia
    }
  }, [storageKey]);

  useEffect(() => {
    const cleanUrl = (url || "").trim();
    if (!cleanUrl) {
      setStatus("error");
      return;
    }

    let cancelled = false;
    let createdBlobUrl: string | null = null;

    setStatus("loading");
    setVideoSrc(null);
    setIsBlobSource(false);

    const resolveSource = async () => {
      // 1. Cek Cache API lokal terlebih dahulu (0 egress Supabase)
      let cachedRes = await readCachedVideoResponse(cleanUrl);
      if (cancelled) return;

      // 2. Jika belum ada di cache lokal, unduh sekali lalu simpan ke Cache API
      if (!cachedRes) {
        const cachedOk = await ensureVideoCached(cleanUrl);
        if (cancelled) return;
        if (cachedOk) {
          cachedRes = await readCachedVideoResponse(cleanUrl);
          if (cancelled) return;
        }
      }

      if (cachedRes) {
        try {
          const blob = await cachedRes.blob();
          if (cancelled) return;
          createdBlobUrl = URL.createObjectURL(blob);
          setVideoSrc(createdBlobUrl);
          setIsBlobSource(true);
          setStatus("ready");
          return;
        } catch {
          // jika blob gagal dibaca, hapus entri rusak dan lanjut fallback streaming
          await deleteCachedVideo(cleanUrl);
        }
      }

      // 3. Fallback ke streaming langsung jika Cache API tidak tersedia/gagal
      if (!cancelled) {
        setVideoSrc(cleanUrl);
        setIsBlobSource(false);
        setStatus("ready");
      }
    };

    resolveSource();

    return () => {
      cancelled = true;
      savePosition();
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [url, savePosition]);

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
    video.muted = true;
    video.play().catch(() => {});
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    const sec = Math.floor(video.currentTime);
    if (Number.isFinite(sec) && sec > 0 && sec !== lastSavedSecRef.current) {
      lastSavedSecRef.current = sec;
      savePosition();
    }
  };

  const handleVideoError = () => {
    if (isBlobSource) {
      const cleanUrl = (url || "").trim();
      nonCacheableUrls.add(normalizeCacheKey(cleanUrl));
      deleteCachedVideo(cleanUrl);
      setIsBlobSource(false);
      setVideoSrc(cleanUrl);
      setStatus("ready");
    } else {
      setStatus("error");
    }
  };

  return (
    <div className="absolute inset-0 z-20 w-full h-full bg-transparent pointer-events-none flex items-center justify-center rounded-2xl overflow-hidden">
      {status === "loading" && (
        <div className="flex flex-col items-center justify-center gap-2.5 bg-[#FFEBCC]/85 backdrop-blur-md border border-[#8CC0EB]/75 rounded-2xl px-6 py-4 shadow-lg text-[#0B2545]">
          <div className="w-7 h-7 rounded-full border-[3px] border-[#1B5E94]/25 border-t-[#1B5E94] animate-spin" />
          <span className="text-xs sm:text-sm font-medium tracking-[0.01em] text-[#103766]">
            Menyiapkan video ke memori lokal...
          </span>
        </div>
      )}

      {status === "error" && (
        <div className="flex flex-col items-center justify-center gap-1 bg-[#0B2545]/60 backdrop-blur-sm rounded-2xl px-6 py-4 text-center text-[#FFF9D2]">
          <span className="text-sm font-semibold">Video sedang tidak tersedia</span>
          <span className="text-xs text-white/80">
            Menunggu koneksi atau pergantian slide berikutnya.
          </span>
        </div>
      )}

      {status === "ready" && videoSrc && (
        <video
          ref={videoRef}
          src={videoSrc}
          muted
          autoPlay
          loop
          playsInline
          preload="auto"
          onLoadedMetadata={handleLoadedMetadata}
          onTimeUpdate={handleTimeUpdate}
          onPause={savePosition}
          onError={handleVideoError}
          className="w-full h-full object-contain pointer-events-none rounded-2xl"
        />
      )}
    </div>
  );
}

export default function MasjidDisplayPage() {
  const [settings, setSettings] = useState<PengaturanMasjidExt>({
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
    kecepatan_running_text: DEFAULT_KECEPATAN_RUNNING_TEXT,
    teks_iqomah: DEFAULT_TEKS_IQOMAH,
    info_iqomah: "",
  });

  const [runningTexts, setRunningTexts] = useState<RunningText[]>([]);
  const [kecepatanRunningText, setKecepatanRunningText] = useState<number>(
    DEFAULT_KECEPATAN_RUNNING_TEXT
  );
  const [teksIqomah, setTeksIqomah] = useState<string>(DEFAULT_TEKS_IQOMAH);
  const [infoIqomah, setInfoIqomah] = useState<string>("");
  const [mediaList, setMediaList] = useState<MediaDisplayExt[]>([]);
  const [hasLoadedMedia, setHasLoadedMedia] = useState<boolean>(false);
  const [transaksi, setTransaksi] = useState<TransaksiKas[]>([]);
  const [jadwal, setJadwal] = useState<JadwalSholatHarian | null>(null);

  const [now, setNow] = useState<Date | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [lastActiveYtId, setLastActiveYtId] = useState<string | null>(null);
  const [iqomahMode, setIqomahMode] = useState<{
    aktif: boolean;
    sholat: string;
    sisaDetik: number;
  }>({ aktif: false, sholat: "", sisaDetik: 0 });

  // Baca cache lokal segera saat halaman dibuka supaya running text & info iqomah tidak menunggu jaringan
  useEffect(() => {
    try {
      const cachedRun = localStorage.getItem(CACHE_RUNNING_TEXT_KEY);
      if (cachedRun) {
        const parsed = JSON.parse(cachedRun);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRunningTexts(parsed as RunningText[]);
        }
      }
      const cachedSpeed = Number(localStorage.getItem(CACHE_KECEPATAN_RT_KEY));
      if (Number.isFinite(cachedSpeed) && cachedSpeed >= 20 && cachedSpeed <= 200) {
        setKecepatanRunningText(cachedSpeed);
      }
      const cachedTeksIqomah = localStorage.getItem(CACHE_TEKS_IQOMAH_KEY);
      if (cachedTeksIqomah !== null) {
        setTeksIqomah(cachedTeksIqomah);
      }
      const cachedInfoIqomah = localStorage.getItem(CACHE_INFO_IQOMAH_KEY);
      if (cachedInfoIqomah !== null) {
        setInfoIqomah(cachedInfoIqomah);
      }
    } catch {
      // abaikan jika cache tidak valid / storage tidak tersedia
    }
  }, []);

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

    if (resSet.data) {
      const dataSet = resSet.data as PengaturanMasjidExt;
      setSettings(dataSet);
      const rawSpeed = Number(dataSet.kecepatan_running_text);
      if (Number.isFinite(rawSpeed) && rawSpeed >= 20 && rawSpeed <= 200) {
        setKecepatanRunningText(rawSpeed);
        try {
          localStorage.setItem(CACHE_KECEPATAN_RT_KEY, String(rawSpeed));
        } catch {
          // abaikan
        }
      }
      if ("teks_iqomah" in dataSet) {
        const val = dataSet.teks_iqomah ?? "";
        setTeksIqomah(val);
        try {
          localStorage.setItem(CACHE_TEKS_IQOMAH_KEY, val);
        } catch {
          // abaikan
        }
      }
      if ("info_iqomah" in dataSet) {
        const val = dataSet.info_iqomah ?? "";
        setInfoIqomah(val);
        try {
          localStorage.setItem(CACHE_INFO_IQOMAH_KEY, val);
        } catch {
          // abaikan
        }
      }
    }
    if (resRun.data) {
      setRunningTexts(resRun.data);
      try {
        localStorage.setItem(CACHE_RUNNING_TEXT_KEY, JSON.stringify(resRun.data));
      } catch {
        // abaikan
      }
    }
    if (!resMed.error && Array.isArray(resMed.data)) {
      setMediaList(resMed.data as MediaDisplayExt[]);
      setHasLoadedMedia(true);
    }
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

  const mp4CacheKey = useMemo(
    () =>
      mp4Videos
        .map((m) => (m.url_media || "").trim())
        .filter((u) => u.length > 0)
        .join("||"),
    [mp4Videos]
  );

  // Sinkronkan Cache API lokal: bersihkan video lama & pra-unduh berurutan satu per satu
  useEffect(() => {
    if (!hasLoadedMedia) return;
    requestPersistentStorage();

    const activeMp4Urls = mp4CacheKey ? mp4CacheKey.split("||") : [];
    let cancelled = false;

    const syncCache = async () => {
      await cleanupOldVideoCache(activeMp4Urls);
      for (const url of activeMp4Urls) {
        if (cancelled) break;
        await ensureVideoCached(url);
      }
    };

    syncCache();
    return () => {
      cancelled = true;
    };
  }, [hasLoadedMedia, mp4CacheKey]);

  const activeIndex = mediaList.length > 0 ? slideIndex % mediaList.length : 0;
  const activeMedia = mediaList.length > 0 ? mediaList[activeIndex] : null;
  const activeMediaId = activeMedia ? String(activeMedia.id) : "";
  const isActiveYouTube = activeMedia?.tipe === "youtube";
  const isActiveMp4 = activeMedia?.tipe === "video_mp4";
  const isActiveVideo = isActiveYouTube || isActiveMp4;

  const defaultDurasiSlideDetik =
    Number(settings.durasi_slide_detik) > 0
      ? Number(settings.durasi_slide_detik)
      : 15;

  const durasiSlideAktifDetik = useMemo(() => {
    if (!activeMedia) return defaultDurasiSlideDetik;
    const rawCustom = Number(activeMedia.durasi_detik);
    if (Number.isFinite(rawCustom) && rawCustom > 0) {
      return Math.min(3600, Math.max(1, Math.round(rawCustom)));
    }
    return isActiveVideo
      ? Math.max(defaultDurasiSlideDetik, 30)
      : defaultDurasiSlideDetik;
  }, [activeMedia, isActiveVideo, defaultDurasiSlideDetik]);

  useEffect(() => {
    if (mediaList.length <= 1) return;
    const timer = setTimeout(() => {
      setSlideIndex((prev) => (prev + 1) % mediaList.length);
    }, durasiSlideAktifDetik * 1000);

    return () => clearTimeout(timer);
  }, [activeIndex, activeMediaId, mediaList.length, durasiSlideAktifDetik]);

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

  // Catat video YouTube terakhir yang aktif agar maksimal hanya 1 iframe hidup di memori
  useEffect(() => {
    if (isActiveYouTube && activeMedia) {
      setLastActiveYtId(String(activeMedia.id));
    }
  }, [isActiveYouTube, activeMedia]);

  const mountedYouTube = useMemo(() => {
    if (isActiveYouTube && activeMedia) return activeMedia;
    if (!lastActiveYtId) return null;
    return youtubeVideos.find((yt) => String(yt.id) === lastActiveYtId) || null;
  }, [isActiveYouTube, activeMedia, youtubeVideos, lastActiveYtId]);

  const menitIqomah = String(Math.floor(iqomahMode.sisaDetik / 60)).padStart(2, "0");
  const detikIqomah = String(iqomahMode.sisaDetik % 60).padStart(2, "0");
  const tampilTeksIqomah = teksIqomah.trim() || DEFAULT_TEKS_IQOMAH;
  const tampilInfoIqomah = infoIqomah.trim();

  return iqomahMode.aktif ? (
    <div className="relative min-h-screen w-screen flex flex-col items-center justify-center p-6 sm:p-8 2xl:p-12 text-center overflow-hidden font-sans antialiased">
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/masjid4.jpeg')" }}
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-[#FFF9D2]/40 backdrop-blur-sm"
      />

      <div className="relative z-10 w-full max-w-4xl 2xl:max-w-5xl flex flex-col items-center bg-[#FFEBCC]/85 backdrop-blur-md border border-[#8CC0EB]/80 rounded-3xl px-6 sm:px-10 lg:px-14 2xl:px-20 py-7 sm:py-9 2xl:py-12 shadow-2xl">
        <p
          className="text-xl sm:text-2xl lg:text-3xl 2xl:text-4xl tracking-[0.03em] text-[#1B5E94] font-semibold mb-3 sm:mb-4"
          style={SERIF_STYLE}
        >
          Menuju Iqomah Sholat {iqomahMode.sholat} — {settings.nama_masjid}
        </p>

        <div className="text-7xl sm:text-8xl md:text-9xl 2xl:text-[10rem] font-sans font-bold text-[#FFF9D2] tracking-[-0.02em] tabular-nums my-3 sm:my-4 bg-[#0B2545]/92 px-8 sm:px-12 2xl:px-16 py-5 sm:py-6 2xl:py-8 rounded-2xl border border-[#FFF9D2]/40 shadow-xl leading-none">
          {menitIqomah}:{detikIqomah}
        </div>

        <p className="text-base sm:text-lg lg:text-xl 2xl:text-[1.75rem] text-[#0B2545]/95 font-medium leading-relaxed max-w-3xl 2xl:max-w-4xl mt-3 tracking-[0.005em] whitespace-pre-line">
          {tampilTeksIqomah}
        </p>

        {tampilInfoIqomah && (
          <div className="w-full max-w-3xl 2xl:max-w-4xl mt-4 sm:mt-5 2xl:mt-6 bg-[#1B5E94]/10 border border-[#1B5E94]/25 rounded-2xl px-5 py-3.5 sm:px-6 sm:py-4 2xl:px-8 2xl:py-5 shadow-inner flex items-start justify-center gap-3 text-left">
            <div className="w-7 h-7 sm:w-8 sm:h-8 2xl:w-9 2xl:h-9 rounded-full bg-[#1B5E94]/15 border border-[#1B5E94]/25 flex items-center justify-center shrink-0 mt-0.5 text-[#1B5E94]">
              <Info className="w-4 h-4 sm:w-[1.15rem] sm:h-[1.15rem] 2xl:w-5 2xl:h-5" />
            </div>
            <p className="text-sm sm:text-base lg:text-lg 2xl:text-2xl text-[#0B2545] font-medium leading-relaxed tracking-[0.005em] whitespace-pre-line">
              {tampilInfoIqomah}
            </p>
          </div>
        )}
      </div>
    </div>
  ) : (
    <div className="relative min-h-screen lg:h-screen w-full flex flex-col justify-between text-[#0B2545] lg:overflow-hidden font-sans antialiased">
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

      {/* HEADER — posisi logo & ketebalan overlay disesuaikan proporsional untuk mode fullscreen */}
      <header
        className="relative z-10 shrink-0 flex items-center justify-between px-4 lg:px-6 2xl:px-8"
        style={{
          paddingTop: "clamp(0.85rem, 2.5vh, 2.25rem)",
          paddingBottom: "clamp(0.85rem, 2.4vh, 2.1rem)",
          background:
            "linear-gradient(to bottom, rgba(140, 192, 235, 0.88) 0%, rgba(140, 192, 235, 0.56) 55%, rgba(140, 192, 235, 0) 100%)",
        }}
      >
        <div className="flex items-center shrink-0">
          <img
            src="/logo-masjid.png"
            alt="Logo Masjid Asy-Syifa' Muhammadiyah Lamongan"
            className="w-auto object-contain mix-blend-multiply"
            style={{ height: "clamp(3rem, 7vh, 5.25rem)" }}
          />
        </div>

        <button
          onClick={toggleFullscreen}
          title="Layar Penuh TV"
          className="hidden lg:flex p-2 rounded-lg text-[#0B2545]/45 hover:text-[#0B2545] hover:bg-[#FFEBCC]/60 transition"
        >
          <Maximize className="w-5 h-5 2xl:w-6 2xl:h-6" />
        </button>
      </header>

      {/* KONTEN UTAMA — padding bawah lebih lega agar tidak terlalu dekat dengan jadwal sholat */}
      <main
        className="relative z-10 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-4 2xl:gap-5 px-4 lg:px-6 2xl:px-8 min-h-0"
        style={{
          paddingTop: "clamp(0.4rem, 1.2vh, 1.25rem)",
          paddingBottom: "clamp(1.25rem, 3.6vh, 3.25rem)",
        }}
      >
        {/* AREA POSTER & VIDEO (7 KOLOM) — TANPA JUDUL, TANPA BORDER, TANPA BAR ATAS/BAWAH */}
        <section className="lg:col-span-7 flex items-center justify-center min-h-[16rem] lg:min-h-0">
          <div
            className={
              "relative w-full aspect-video max-h-full isolate group rounded-2xl overflow-hidden " +
              (isActiveVideo ? "shadow-xl" : "")
            }
          >
            {/* Keep-Alive YouTube (dibatasi maksimal 1 iframe di memori agar ringan di TV) */}
            {mountedYouTube && (
              <YouTubeSlidePlayer
                key={mountedYouTube.id}
                mediaId={String(mountedYouTube.id)}
                url={mountedYouTube.url_media}
                judul={mountedYouTube.judul}
                isActive={isActiveYouTube && activeMedia?.id === mountedYouTube.id}
              />
            )}

            {/* Video MP4 aktif (diputar dari Cache API lokal; hanya 1 decoder aktif) */}
            {isActiveMp4 && activeMedia && (
              <Mp4SlidePlayer
                key={activeMedia.id}
                mediaId={String(activeMedia.id)}
                url={activeMedia.url_media}
              />
            )}

            {/* Slide Gambar (tanpa teks judul & tanpa bar gelap) / Fallback jika belum ada media */}
            {!isActiveVideo && (
              <div className="relative z-10 w-full h-full flex items-center justify-center">
                {activeMedia ? (
                  <img
                    src={activeMedia.url_media}
                    alt={activeMedia.judul}
                    className="block w-full h-auto max-h-full object-contain rounded-2xl"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-[#0B2545]/50 backdrop-blur-sm rounded-2xl shadow-xl">
                    <div className="text-center px-6">
                      <p
                        className="text-lg xl:text-xl 2xl:text-2xl font-semibold tracking-[0.02em] text-[#FFF9D2]"
                        style={SERIF_STYLE}
                      >
                        {settings.nama_masjid}
                      </p>
                      <p className="text-xs xl:text-sm 2xl:text-base font-normal text-white/85 mt-1.5 tracking-[0.01em]">
                        Belum ada poster atau video aktif. Tambahkan melalui halaman Admin.
                      </p>
                    </div>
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
          </div>
        </section>

        {/* PANEL KANAN (5 KOLOM): SALDO KAS + [QRIS & BSI | SOSIAL MEDIA] */}
        <aside className="lg:col-span-5 flex flex-col justify-center gap-2.5 xl:gap-3 2xl:gap-4 min-h-0">
          {/* KARTU SALDO KAS MASJID */}
          <div className="shrink-0 flex flex-col justify-center bg-[#FFEBCC]/85 backdrop-blur-md border border-[#8CC0EB]/75 rounded-2xl px-4 py-2.5 sm:px-5 sm:py-3 xl:px-6 xl:py-3.5 2xl:px-7 2xl:py-4 shadow-xl">
            <div className="flex items-center gap-2.5 2xl:gap-3 text-[#1B5E94]">
              <div className="w-7 h-7 2xl:w-8 2xl:h-8 rounded-lg bg-[#1B5E94]/10 border border-[#1B5E94]/20 flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4 2xl:w-[1.12rem] 2xl:h-[1.12rem]" />
              </div>
              <span className="text-[11px] sm:text-xs lg:text-[11px] xl:text-[0.76rem] 2xl:text-[0.9rem] font-semibold uppercase tracking-[0.11em] leading-snug">
                Saldo Kas Masjid Asy-Syifa Muhammadiyah Lamongan
              </span>
            </div>

            <div
              className="font-sans font-bold text-[#0B2545] mt-1.5 2xl:mt-2.5 leading-none tracking-[-0.03em] tabular-nums break-words"
              style={{ fontSize: "clamp(1.65rem, 4.4vh, 3.1rem)" }}
            >
              {formatRupiah(ringkasanKas.saldoAkhir)}
            </div>

            <div className="w-full h-px bg-gradient-to-r from-[#1B5E94]/25 via-[#0B2545]/12 to-transparent my-1.5 xl:my-2 2xl:my-3" />

            <div className="grid grid-cols-2 gap-4 xl:gap-6 2xl:gap-8">
              <div className="min-w-0">
                <div className="text-[11px] xl:text-[0.78rem] 2xl:text-[0.95rem] font-medium text-[#334E68] uppercase tracking-[0.08em] leading-tight">
                  Total Pemasukan
                </div>
                <div
                  className="font-semibold text-[#047857] mt-0.5 2xl:mt-1 leading-tight tracking-[-0.015em] tabular-nums break-words"
                  style={{ fontSize: "clamp(0.95rem, 2.2vh, 1.55rem)" }}
                >
                  + {formatRupiah(ringkasanKas.totalMasuk)}
                </div>
              </div>

              <div className="min-w-0 pl-4 xl:pl-6 2xl:pl-8 border-l border-[#0B2545]/12">
                <div className="text-[11px] xl:text-[0.78rem] 2xl:text-[0.95rem] font-medium text-[#334E68] uppercase tracking-[0.08em] leading-tight">
                  Total Debet / Keluar
                </div>
                <div
                  className="font-semibold text-[#B91C1C] mt-0.5 2xl:mt-1 leading-tight tracking-[-0.015em] tabular-nums break-words"
                  style={{ fontSize: "clamp(0.95rem, 2.2vh, 1.55rem)" }}
                >
                  − {formatRupiah(ringkasanKas.totalDebet)}
                </div>
              </div>
            </div>
          </div>

          {/* KARTU GABUNGAN: QRIS INFAK + BSI (KIRI, CENTER) | GARIS TIPIS | INFO SOSIAL MEDIA (KANAN, CENTER) */}
          <div className="shrink-0 w-full bg-[#FFEBCC]/85 backdrop-blur-md border border-[#8CC0EB]/75 rounded-2xl p-3 sm:px-4 sm:py-3 xl:px-5 xl:py-3.5 2xl:px-6 2xl:py-4 shadow-xl flex flex-col sm:flex-row items-stretch">
            {/* KOTAK KIRI: LABEL + QR CODE + LOGO BSI (CENTER HORIZONTAL & VERTIKAL) */}
            <div className="flex flex-col items-center justify-center text-center sm:w-[39%] shrink-0 px-2 sm:pl-0 sm:pr-3.5 xl:pr-5 2xl:pr-6">
              <span
                className="mb-1 2xl:mb-1.5 text-center font-semibold text-[#1B5E94] tracking-[0.025em] whitespace-nowrap leading-tight"
                style={{
                  ...SERIF_STYLE,
                  fontSize: "clamp(0.8rem, 0.96vw, 1.15rem)",
                }}
              >
                Pindai untuk Infak
              </span>

              <div
                className="aspect-square bg-white p-1 2xl:p-1.5 rounded-xl shadow-md ring-1 ring-[#1B5E94]/15 flex items-center justify-center max-w-full"
                style={{ width: "min(100%, clamp(6.5rem, 19vh, 14.5rem))" }}
              >
                <img
                  src="/qris-infak.png"
                  alt="QRIS Infak Masjid Asy-Syifa'"
                  className="w-full h-full object-contain rounded-lg"
                />
              </div>

              <div
                className="mt-1.5 2xl:mt-2 flex items-center justify-center max-w-full"
                style={{ width: "min(100%, clamp(6.5rem, 19vh, 14.5rem))" }}
              >
                <img
                  src="/logo-bsi.png"
                  alt="Bank Syariah Indonesia"
                  className="block w-full h-auto object-contain object-center"
                  style={{ maxHeight: "clamp(2.25rem, 6.6vh, 5rem)" }}
                />
              </div>
            </div>

            {/* GARIS TIPIS PEMISAH DENGAN GRADIEN HALUS */}
            <div
              aria-hidden="true"
              className="w-full h-px my-3 bg-gradient-to-r from-transparent via-[#1B5E94]/30 to-transparent sm:my-0 sm:w-px sm:h-auto sm:self-stretch sm:bg-gradient-to-b shrink-0"
            />

            {/* KOTAK KANAN: INFO SOSIAL MEDIA (CENTER HORIZONTAL & VERTIKAL, TANPA JUDUL) */}
            <div className="flex-1 min-w-0 flex flex-col items-center justify-center px-2 sm:pl-3.5 sm:pr-0 xl:pl-5 2xl:pl-6">
              <div
                className="flex flex-col items-start gap-2.5 xl:gap-3 2xl:gap-3.5 max-w-full"
                style={{ fontSize: "clamp(0.72rem, 0.9vw, 1.1rem)" }}
              >
                {SOCIAL_MEDIA_LIST.map((sos) => (
                  <div
                    key={sos.key}
                    className="flex items-center gap-2.5 xl:gap-3 leading-snug min-w-0 max-w-full"
                  >
                    <SocialIcon type={sos.key} />
                    <span className="text-[#0B2545]/95 font-medium tracking-[-0.005em] text-left min-w-0 break-all sm:break-normal lg:whitespace-nowrap">
                      {sos.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </aside>
      </main>

      {/* BAR JADWAL SHOLAT */}
      <section className="relative z-10 shrink-0 px-4 lg:px-6 2xl:px-8 pb-2 2xl:pb-2.5">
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
                    ? "bg-gradient-to-b from-[#1B5E94]/95 to-[#103766]/95 border-[#FFF9D2]/80 ring-1 ring-[#FFF9D2]/40 text-white"
                    : "bg-[#FFEBCC]/75 border-[#8CC0EB]/75 text-[#0B2545]")
                }
              >
                <div
                  className={
                    "text-[11px] xl:text-xs 2xl:text-sm uppercase tracking-[0.14em] font-semibold " +
                    (isNext ? "text-[#FFF9D2]" : "text-[#334E68]")
                  }
                >
                  {item.nama}
                </div>
                <div className="text-2xl lg:text-3xl xl:text-[2.15rem] 2xl:text-[2.75rem] font-sans font-bold tracking-[-0.025em] tabular-nums leading-tight mt-0.5">
                  {item.waktu}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* FOOTER */}
      <footer className="relative z-10 shrink-0 flex items-stretch justify-between bg-gradient-to-t from-[#8CC0EB]/90 via-[#8CC0EB]/70 to-transparent pt-1.5">
        <div className="shrink-0 flex flex-col justify-center bg-gradient-to-t from-[#1B5E94]/35 via-[#1B5E94]/20 to-transparent px-4 sm:px-6 lg:px-8 pt-3 pb-2.5 leading-tight">
          <div className="text-xs sm:text-sm lg:text-base xl:text-lg 2xl:text-[1.32rem] font-semibold tracking-[-0.005em] text-[#0B2545] whitespace-nowrap">
            {now ? formatMasehiLengkap(now) : "Memuat tanggal..."}
          </div>
          <div
            className="text-xs sm:text-sm lg:text-base xl:text-lg 2xl:text-[1.28rem] font-semibold tracking-[0.02em] text-[#103766] whitespace-nowrap mt-0.5"
            style={SERIF_STYLE}
          >
            {bersihkanHijriah(jadwal?.hijriah)}
          </div>
        </div>

        <RunningTextMarquee
          items={runningTexts}
          fallbackText={
            "Selamat datang di " +
            settings.nama_masjid +
            " — Luruskan dan rapatkan shaf sebelum sholat berjamaah dimulai."
          }
          speedPxPerSec={kecepatanRunningText}
        />

        <div className="shrink-0 flex flex-col items-end justify-center text-right bg-gradient-to-t from-[#1B5E94]/35 via-[#1B5E94]/20 to-transparent px-4 sm:px-6 lg:px-8 pt-3 pb-2.5">
          <div className="text-xl sm:text-3xl lg:text-4xl xl:text-[2.65rem] 2xl:text-[3.35rem] font-sans font-bold tabular-nums text-[#0B2545] leading-none tracking-[-0.03em]">
            {now ? now.toTimeString().slice(0, 8) : "--:--:--"}
          </div>
          <div className="text-[0.65rem] lg:text-[0.7rem] xl:text-xs 2xl:text-[0.88rem] uppercase tracking-[0.11em] text-[#103766] mt-1 font-medium whitespace-nowrap">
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
