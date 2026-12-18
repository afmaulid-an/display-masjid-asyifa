"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  mute: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTPlayerOptions {
  width?: string | number;
  height?: string | number;
  videoId: string;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (event: { target: YTPlayerInstance }) => void;
    onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
  };
}

interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: YTPlayerOptions
  ) => YTPlayerInstance;
}

interface YTWindow extends Window {
  YT?: YTNamespace;
  onYouTubeIframeAPIReady?: () => void;
}

const REVEAL_AFTER_PLAY_MS = 4000;
const SAFETY_REVEAL_MS = 7000;

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeAPI(): Promise<YTNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("SSR"));
  }
  const win = window as YTWindow;
  if (win.YT && win.YT.Player) {
    return Promise.resolve(win.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prevCallback = win.onYouTubeIframeAPIReady;
    win.onYouTubeIframeAPIReady = () => {
      if (typeof prevCallback === "function") prevCallback();
      if (win.YT) resolve(win.YT);
    };

    const existingScript = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existingScript) {
      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      tag.async = true;
      document.head.appendChild(tag);
    }
  });

  return ytApiPromise;
}

function extractYouTubeId(url: string): string | null {
  const regExp =
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
  const match = url.match(regExp);
  return match ? match[1] : null;
}

interface YouTubeSlidePlayerProps {
  mediaId: string;
  url: string;
  judul: string;
  isActive: boolean;
  isPreWarm: boolean;
}

export default function YouTubeSlidePlayer({
  mediaId,
  url,
  judul,
  isActive,
  isPreWarm,
}: YouTubeSlidePlayerProps) {
  const videoId = extractYouTubeId(url);
  const storageKey = videoId ? `yt_pos_${mediaId}_${videoId}` : "";

  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const playerReadyRef = useRef(false);
  const isActiveRef = useRef(isActive);
  const shouldPlayRef = useRef(isActive || isPreWarm);
  const isCleanReadyRef = useRef(false);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isCleanReady, setIsCleanReady] = useState(false);
  const [thumbError, setThumbError] = useState(false);

  useEffect(() => {
    setThumbError(false);
  }, [videoId]);

  const clearRevealTimer = useCallback(() => {
    if (revealTimerRef.current) {
      clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
  }, []);

  const writeStoredTime = useCallback(
    (seconds: number) => {
      if (!storageKey || typeof window === "undefined") return;
      try {
        localStorage.setItem(storageKey, String(Math.floor(seconds)));
      } catch {
        // abaikan jika storage tidak tersedia
      }
    },
    [storageKey]
  );

  const saveCurrentTime = useCallback(() => {
    const player = playerRef.current;
    if (!player || !playerReadyRef.current) return;
    try {
      const current = player.getCurrentTime();
      if (Number.isFinite(current) && current > 0) {
        writeStoredTime(current);
      }
    } catch {
      // abaikan error sementara saat transisi iframe
    }
  }, [writeStoredTime]);

  const startCleanRevealTimer = useCallback(() => {
    if (isCleanReadyRef.current || revealTimerRef.current) return;
    revealTimerRef.current = setTimeout(() => {
      revealTimerRef.current = null;
      if (shouldPlayRef.current) {
        isCleanReadyRef.current = true;
        setIsCleanReady(true);
      }
    }, REVEAL_AFTER_PLAY_MS);
  }, []);

  // Inisialisasi YouTube IFrame API sekali per video (keep-alive)
  useEffect(() => {
    if (!videoId || !containerRef.current) return;

    let cancelled = false;
    let startSec = 0;

    try {
      const saved = Number(localStorage.getItem(storageKey) || "0");
      if (Number.isFinite(saved) && saved > 1) {
        startSec = Math.floor(saved);
      }
    } catch {
      // abaikan error storage
    }

    const hostDiv = containerRef.current;
    hostDiv.innerHTML = "";
    const mountDiv = document.createElement("div");
    mountDiv.style.width = "100%";
    mountDiv.style.height = "100%";
    hostDiv.appendChild(mountDiv);

    loadYouTubeAPI()
      .then((YT) => {
        if (cancelled || !mountDiv.isConnected) return;

        const playerVars: Record<string, string | number> = {
          autoplay: shouldPlayRef.current ? 1 : 0,
          mute: 1,
          controls: 0,
          rel: 0,
          iv_load_policy: 3,
          disablekb: 1,
          fs: 0,
          playsinline: 1,
          enablejsapi: 1,
          origin: window.location.origin,
        };

        if (startSec > 0) {
          playerVars.start = startSec;
        }

        const player = new YT.Player(mountDiv, {
          width: "100%",
          height: "100%",
          videoId,
          playerVars,
          events: {
            onReady: (event) => {
              if (cancelled) return;
              playerReadyRef.current = true;
              try {
                event.target.mute();
                if (shouldPlayRef.current) {
                  event.target.playVideo();
                }
              } catch {
                // abaikan error API
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              // 1 = PLAYING
              if (event.data === 1) {
                if (shouldPlayRef.current) {
                  startCleanRevealTimer();
                } else {
                  try {
                    event.target.pauseVideo();
                  } catch {
                    // abaikan
                  }
                }
              }
              // 3 = BUFFERING (tunda reveal jika masih belum bersih)
              if (event.data === 3 && !isCleanReadyRef.current) {
                clearRevealTimer();
              }
              // 2 = PAUSED
              if (event.data === 2) {
                saveCurrentTime();
                clearRevealTimer();
                isCleanReadyRef.current = false;
                setIsCleanReady(false);
              }
              // 0 = ENDED -> ulang dari awal tanpa mode playlist
              if (event.data === 0) {
                writeStoredTime(0);
                clearRevealTimer();
                isCleanReadyRef.current = false;
                setIsCleanReady(false);
                try {
                  event.target.seekTo(0, true);
                  if (shouldPlayRef.current) {
                    event.target.playVideo();
                  }
                } catch {
                  // abaikan
                }
              }
            },
          },
        });

        playerRef.current = player;
      })
      .catch(() => {
        // abaikan jika API gagal dimuat
      });

    return () => {
      cancelled = true;
      clearRevealTimer();
      saveCurrentTime();
      playerReadyRef.current = false;
      isCleanReadyRef.current = false;
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // abaikan
        }
        playerRef.current = null;
      }
      hostDiv.innerHTML = "";
    };
  }, [
    videoId,
    storageKey,
    saveCurrentTime,
    writeStoredTime,
    clearRevealTimer,
    startCleanRevealTimer,
  ]);

  // Kendali play/pause saat aktif atau pre-warm
  useEffect(() => {
    const shouldPlay = isActive || isPreWarm;
    isActiveRef.current = isActive;
    shouldPlayRef.current = shouldPlay;
    const player = playerRef.current;

    if (!shouldPlay) {
      clearRevealTimer();
      isCleanReadyRef.current = false;
      setIsCleanReady(false);
      if (player && playerReadyRef.current) {
        saveCurrentTime();
        try {
          player.pauseVideo();
        } catch {
          // abaikan
        }
      }
      return;
    }

    if (player && playerReadyRef.current) {
      try {
        player.mute();
        const state =
          typeof player.getPlayerState === "function"
            ? player.getPlayerState()
            : -1;
        if (state !== 1 && state !== 3) {
          player.playVideo();
        } else if (
          state === 1 &&
          !isCleanReadyRef.current &&
          !revealTimerRef.current
        ) {
          startCleanRevealTimer();
        }
      } catch {
        // abaikan
      }
    }
  }, [
    isActive,
    isPreWarm,
    saveCurrentTime,
    clearRevealTimer,
    startCleanRevealTimer,
  ]);

  // Pengaman jika event PLAYING tertunda di browser tertentu
  useEffect(() => {
    if (!isActive || isCleanReady) return;
    const safety = setTimeout(() => {
      if (isActiveRef.current) {
        isCleanReadyRef.current = true;
        setIsCleanReady(true);
      }
    }, SAFETY_REVEAL_MS);
    return () => clearTimeout(safety);
  }, [isActive, isCleanReady]);

  // Simpan posisi putar berkala setiap 2 detik saat aktif
  useEffect(() => {
    if (!isActive) return;
    const timer = setInterval(() => {
      saveCurrentTime();
    }, 2000);
    return () => clearInterval(timer);
  }, [isActive, saveCurrentTime]);

  if (!videoId) {
    return (
      <div
        aria-hidden={!isActive}
        className={`absolute inset-0 w-full h-full bg-black pointer-events-none ${
          isActive ? "opacity-100 z-20" : "opacity-0 z-0"
        }`}
      >
        <iframe
          src={url}
          title={judul}
          className="w-full h-full border-0 pointer-events-none"
          allow="autoplay; encrypted-media"
        />
      </div>
    );
  }

  const thumbUrl = thumbError
    ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    : `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;

  return (
    <div
      aria-hidden={!isActive}
      className={`absolute inset-0 w-full h-full overflow-hidden bg-[#0B2545] pointer-events-none transition-opacity duration-300 ${
        isActive ? "opacity-100 z-20" : "opacity-0 z-0"
      }`}
    >
      {/* Pemutar YouTube tetap terpasang di balik layar */}
      <div
        ref={containerRef}
        className={`w-full h-full pointer-events-none transition-opacity duration-500 [&_iframe]:w-full [&_iframe]:h-full [&_iframe]:border-0 [&_iframe]:pointer-events-none ${
          isCleanReady ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* Penutup sampul bersih saat pindah manual / menunggu overlay YouTube hilang */}
      <div
        className={`absolute inset-0 pointer-events-none transition-opacity duration-500 overflow-hidden ${
          isActive && !isCleanReady ? "opacity-100" : "opacity-0"
        }`}
      >
        <img
          src={thumbUrl}
          alt={judul}
          onError={() => setThumbError(true)}
          className="w-full h-full object-cover brightness-75 scale-105 blur-[2px]"
        />
        <div className="absolute inset-0 bg-[#0B2545]/45 flex items-end justify-start p-5">
          <p className="text-sm lg:text-base font-medium text-[#F0EFE0] drop-shadow">
            Melanjutkan
