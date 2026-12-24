"use client";

import React, { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Gauge, Save, CheckCircle2, AlertCircle } from "lucide-react";

const MIN_SPEED = 20;
const MAX_SPEED = 200;
const DEFAULT_SPEED = 60;

const PRESET_KECEPATAN = [
  { label: "Sangat Pelan", value: 35 },
  { label: "Nyaman TV", value: 55 },
  { label: "Sedang", value: 85 },
  { label: "Cepat", value: 125 },
];

export default function PengaturanKecepatanRunningText({
  isSuperAdmin = true,
}: {
  isSuperAdmin?: boolean;
}) {
  const [kecepatan, setKecepatan] = useState<number>(DEFAULT_SPEED);
  const [inputValue, setInputValue] = useState<string>(String(DEFAULT_SPEED));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Refs untuk Live Preview agar tidak melompat saat slider digeser
  const previewTrackRef = useRef<HTMLDivElement | null>(null);
  const previewSingleRef = useRef<HTMLDivElement | null>(null);
  const previewSpeedRef = useRef<number>(DEFAULT_SPEED);
  const previewOffsetRef = useRef<number>(0);

  useEffect(() => {
    previewSpeedRef.current = kecepatan;
  }, [kecepatan]);

  useEffect(() => {
    let mounted = true;
    const muatKecepatan = async () => {
      const { data, error } = await supabase
        .from("pengaturan_masjid")
        .select("kecepatan_running_text")
        .eq("id", 1)
        .single();

      if (!mounted) return;
      if (!error && data) {
        const nilai = Number(
          (data as { kecepatan_running_text?: number | null })
            .kecepatan_running_text
        );
        if (Number.isFinite(nilai) && nilai >= MIN_SPEED && nilai <= MAX_SPEED) {
          setKecepatan(Math.round(nilai));
          setInputValue(String(Math.round(nilai)));
        }
      }
      setLoading(false);
    };

    muatKecepatan();
    return () => {
      mounted = false;
    };
  }, []);

  // Animasi Live Preview dengan engine yang sama seperti halaman display
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      const track = previewTrackRef.current;
      const single = previewSingleRef.current;
      if (track && single) {
        const singleW = single.getBoundingClientRect().width;
        if (singleW > 0) {
          previewOffsetRef.current =
            (previewOffsetRef.current + previewSpeedRef.current * dt) % singleW;
          track.style.transform =
            "translate3d(" + -previewOffsetRef.current.toFixed(2) + "px, 0, 0)";
        }
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const terapkanNilai = (raw: number) => {
    const clamped = Math.max(MIN_SPEED, Math.min(MAX_SPEED, Math.round(raw)));
    setKecepatan(clamped);
    setInputValue(String(clamped));
    setStatus(null);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputValue(val);
    setStatus(null);
    const num = Number(val);
    if (Number.isFinite(num) && num >= MIN_SPEED && num <= MAX_SPEED) {
      setKecepatan(Math.round(num));
    }
  };

  const handleSimpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;

    const parsed = Number(inputValue);
    if (!Number.isFinite(parsed) || parsed < MIN_SPEED || parsed > MAX_SPEED) {
      setStatus({
        type: "error",
        text:
          "Masukkan angka antara " +
          MIN_SPEED +
          " hingga " +
          MAX_SPEED +
          " px/detik.",
      });
      return;
    }

    const nilaiFinal = Math.round(parsed);
    setSaving(true);
    setStatus(null);

    try {
      const { error } = await supabase
        .from("pengaturan_masjid")
        .update({ kecepatan_running_text: nilaiFinal })
        .eq("id", 1);

      if (error) {
        if (error.message.toLowerCase().includes("kecepatan_running_text")) {
          throw new Error(
            "Kolom kecepatan_running_text belum ada di tabel pengaturan_masjid. Jalankan SQL ALTER TABLE di Supabase terlebih dahulu."
          );
        }
        throw new Error(error.message);
      }

      setKecepatan(nilaiFinal);
      setInputValue(String(nilaiFinal));
      try {
        localStorage.setItem("cache_kecepatan_rt_v1", String(nilaiFinal));
      } catch {
        // abaikan jika storage tidak tersedia
      }
      setStatus({
        type: "success",
        text:
          "Kecepatan running text berhasil disimpan (" +
          nilaiFinal +
          " px/detik) dan langsung diterapkan ke display.",
      });
    } catch (err) {
      setStatus({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal menyimpan kecepatan running text.",
      });
    } finally {
      setSaving(false);
    }
  };

  const contohTeks =
    "Selamat datang di Masjid Asy-Syifa' Muhammadiyah Lamongan — Luruskan dan rapatkan shaf sebelum sholat berjamaah dimulai.";

  return (
    <form
      onSubmit={handleSimpan}
      className="bg-white/90 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#0B2545]/10">
        <div className="flex items-center gap-2 text-[#0B2545]">
          <div className="w-8 h-8 rounded-lg bg-[#1B5E94]/10 border border-[#1B5E94]/20 flex items-center justify-center text-[#1B5E94]">
            <Gauge className="w-4 h-4" />
          </div>
          <div>
            <h3
              className="text-base font-bold leading-tight text-[#0B2545]"
              style={{ fontFamily: "var(--font-lora), Georgia, serif" }}
            >
              Kecepatan Running Text
            </h3>
            <p className="text-xs text-[#334E68]">
              Makin kecil angkanya makin pelan, makin besar makin cepat.
            </p>
          </div>
        </div>
        <span className="text-xs font-bold tabular-nums px-2.5 py-1 rounded-full bg-[#1B5E94]/10 text-[#1B5E94]">
          {loading ? "Memuat..." : kecepatan + " px/detik"}
        </span>
      </div>

      {/* Input Slider + Angka */}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-center">
        <div className="space-y-1">
          <input
            type="range"
            min={MIN_SPEED}
            max={MAX_SPEED}
            step={5}
            value={kecepatan}
            disabled={!isSuperAdmin || loading}
            onChange={(e) => terapkanNilai(Number(e.target.value))}
            className="w-full accent-[#1B5E94] cursor-pointer disabled:opacity-50"
          />
          <div className="flex justify-between text-[11px] text-[#334E68] font-medium tabular-nums">
            <span>Pelan ({MIN_SPEED})</span>
            <span>Standar ({DEFAULT_SPEED})</span>
            <span>Cepat ({MAX_SPEED})</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="number"
            min={MIN_SPEED}
            max={MAX_SPEED}
            step={1}
            value={inputValue}
            disabled={!isSuperAdmin || loading}
            onChange={handleInputChange}
            className="w-24 px-3 py-2 rounded-xl border border-[#8CC0EB] bg-white text-sm font-bold text-[#0B2545] tabular-nums text-center focus:outline-none focus:ring-2 focus:ring-[#1B5E94]/30 disabled:opacity-50"
          />
          <span className="text-xs font-semibold text-[#334E68] whitespace-nowrap">
            px/detik
          </span>
        </div>
      </div>

      {/* Tombol Preset Cepat */}
      <div className="flex flex-wrap gap-2">
        {PRESET_KECEPATAN.map((preset) => {
          const aktif = kecepatan === preset.value;
          return (
            <button
              key={preset.value}
              type="button"
              disabled={!isSuperAdmin || loading}
              onClick={() => terapkanNilai(preset.value)}
              className={
                "px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer disabled:opacity-50 " +
                (aktif
                  ? "bg-[#1B5E94] border-[#1B5E94] text-white shadow-sm"
                  : "bg-[#F0EFE0]/60 border-[#8CC0EB]/70 text-[#0B2545] hover:bg-[#8CC0EB]/20")
              }
            >
              {preset.label} ({preset.value})
            </button>
          );
        })}
      </div>

      {/* Live Preview */}
      <div className="overflow-hidden rounded-xl border border-[#8CC0EB]/80 bg-[#8CC0EB]/25 py-2 px-3">
        <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#1B5E94] mb-1">
          Pratinjau Kecepatan
        </div>
        <div className="overflow-hidden w-full">
          <div
            ref={previewTrackRef}
            className="flex w-max will-change-transform text-sm font-semibold text-[#0B2545]"
          >
            <div
              ref={previewSingleRef}
              className="flex items-center shrink-0 whitespace-nowrap"
            >
              <span>{contohTeks}</span>
              <span className="inline-block mx-6 text-[#1B5E94]">✦</span>
            </div>
            <div
              className="flex items-center shrink-0 whitespace-nowrap"
              aria-hidden="true"
            >
              <span>{contohTeks}</span>
              <span className="inline-block mx-6 text-[#1B5E94]">✦</span>
            </div>
          </div>
        </div>
      </div>

      {status && (
        <div
          className={
            "flex items-start gap-2 px-3 py-2 rounded-xl text-xs font-medium border " +
            (status.type === "success"
              ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]"
              : "bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]")
          }
        >
          {status.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{status.text}</span>
        </div>
      )}

      {isSuperAdmin && (
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1B5E94] hover:bg-[#154B78] text-white text-sm font-semibold shadow-sm transition cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? "Menyimpan..." : "Simpan Kecepatan"}</span>
          </button>
        </div>
      )}
    </form>
  );
}
