"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  mute: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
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
}

export default function YouTubeSlidePlayer({
  mediaId,
  url,
  judul,
  isActive,
}: YouTubeSlidePlayerProps) {
  const videoId = extractYouTubeId(url);
  const storageKey = videoId ? `yt_pos_${mediaId}_${videoId}` : "";

  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const playerReadyRef = useRef(false);
  const isActiveRef = useRef(isActive);
  const lastTimeRef = useRef(0);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isPlayingVisible, setIsPlayingVisible] = useState(false);

  const clearRevealTimers = useCallback(() => {
    if (revealTimerRef.current) {
      clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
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
        lastTimeRef.current = current;
        writeStoredTime(current);
      }
    } catch {
      // abaikan error sementara saat transisi iframe
    }
  }, [writeStoredTime]);

  const revealWhenPlaying = useCallback(() => {
    clearRevealTimers();
    revealTimerRef.current = setTimeout(() => {
      if (isActiveRef.current) {
        setIsPlayingVisible(true);
      }
    }, 450);
  }, [clearRevealTimers]);

  // Inisialisasi YouTube IFrame API sekali per video (tidak reload saat ganti slide)
  useEffect(() => {
    if (!videoId || !containerRef.current) return;

    let cancelled = false;
    let startSec = 0;

    try {
      const saved = Number(localStorage.getItem(storageKey) || "0");
      if (Number.isFinite(saved) && saved > 1) {
        startSec = Math.floor(saved);
        lastTimeRef.current = startSec;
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
          autoplay: isActiveRef.current ? 1 : 0,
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
                if (isActiveRef.current) {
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
                if (isActiveRef.current) {
                  revealWhenPlaying();
                } else {
                  try {
                    event.target.pauseVideo();
                  } catch {
                    // abaikan
                  }
                }
              }
              // 2 = PAUSED
              if (event.data === 2) {
                saveCurrentTime();
              }
              // 0 = ENDED -> ulang dari awal tanpa memakai mode playlist
              if (event.data === 0) {
                lastTimeRef.current = 0;
                writeStoredTime(0);
                try {
                  event.target.seekTo(0, true);
                  if (isActiveRef.current) {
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
      clearRevealTimers();
      saveCurrentTime();
      playerReadyRef.current = false;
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
    clearRevealTimers,
    revealWhenPlaying,
  ]);

  // Pause saat slide ditinggalkan, Resume saat slide kembali aktif
  useEffect(() => {
    isActiveRef.current = isActive;
    const player = playerRef.current;

    if (!isActive) {
      clearRevealTimers();
      setIsPlayingVisible(false);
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

    setIsPlayingVisible(false);
    clearRevealTimers();

    if (player && playerReadyRef.current) {
      try {
        player.mute();
        player.playVideo();
      } catch {
        // abaikan
      }
    }

    fallbackTimerRef.current = setTimeout(() => {
      if (isActiveRef.current) {
        setIsPlayingVisible(true);
      }
    }, 2500);

    return () => {
      clearRevealTimers();
    };
  }, [isActive, saveCurrentTime, clearRevealTimers]);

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
        className={`absolute inset-0 w-full h-full bg-black ${
          isActive
            ? "opacity-100 z-20 pointer-events-none"
            : "opacity-0 z-0 pointer-events-none"
        }`}
      >
        <iframe
          src={url}
          title={judul}
          className="w-full h-full border-0"
          allow="autoplay; encrypted-media"
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden={!isActive}
      className={`absolute inset-0 w-full h-full overflow-hidden bg-[#0B2545] transition-opacity duration-300 ${
        isActive
          ? "opacity-100 z-20 pointer-events-none"
          : "opacity-0 z-0 pointer-events-none"
      }`}
    >
      <div
        ref={containerRef}
        className={`w-full h-full transition-opacity duration-300 [&_iframe]:w-full [&_iframe]:h-full [&_iframe]:border-0 ${
          isPlayingVisible ? "opacity-100" : "opacity-0"
        }`}
      />
      {!isPlayingVisible && isActive && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0B2545]/95 px-6 text-center">
          <p className="text-sm lg:text-base font-medium text-[#F0EFE0]/85">
            Melanjutkan {judul}...
          </p>
        </div>
      )}
    </div>
  );
}
