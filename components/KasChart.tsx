"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Chart as ChartJS,
  ArcElement,
  DoughnutController,
  Tooltip,
  Legend,
  ChartData,
  ChartOptions,
} from "chart.js";
import { Doughnut } from "react-chartjs-2";
import { ChevronUp, ChevronDown, Minus } from "lucide-react";
import { TransaksiKas, formatRupiah } from "@/lib/supabase";

ChartJS.register(ArcElement, DoughnutController, Tooltip, Legend);

type TransaksiKasExtended = TransaksiKas & {
  kategori?: string | null;
};

interface KategoriItem {
  nama: string;
  warna: string;
}

const KATEGORI_PEMASUKAN_CONFIG: KategoriItem[] = [
  { nama: "Kotak Infak", warna: "#1D567D" },
  { nama: "Infak Online", warna: "#4082BA" },
  { nama: "Sewa Hall", warna: "#7EB4E0" },
  { nama: "Donatur", warna: "#B2CFE8" },
];

const KATEGORI_PENGELUARAN_CONFIG: KategoriItem[] = [
  { nama: "Kegiatan Masjid", warna: "#1D567D" },
  { nama: "Operasional", warna: "#3A886D" },
  { nama: "Sosial & Dakwah", warna: "#7EB4E0" },
];

const WARNA_LAINNYA = "#94A3B8";

function getPrevMonth(ym: string): string {
  const parts = ym.split("-");
  const tahun = Number(parts[0]);
  const bulan = Number(parts[1]);
  if (!tahun || !bulan) return "";
  if (bulan === 1) return String(tahun - 1) + "-12";
  return String(tahun) + "-" + String(bulan - 1).padStart(2, "0");
}

function mapNamaKategori(
  raw: string | null | undefined,
  daftarResmi: KategoriItem[]
): string {
  const bersih = (raw || "").trim().toLowerCase();
  const cocok = daftarResmi.find((k) => k.nama.toLowerCase() === bersih);
  return cocok ? cocok.nama : "Lainnya";
}

interface MomInfo {
  label: string;
  direction: "up" | "down" | "flat";
}

interface RingkasanDonut {
  total: number;
  isEmpty: boolean;
  chartData: ChartData<"doughnut">;
  legendItems: { nama: string; warna: string; persen: number; nominal: number }[];
  mom: MomInfo;
}

function hitungRingkasanDonut(
  rows: TransaksiKasExtended[],
  config: KategoriItem[],
  currentYm: string
): RingkasanDonut {
  const sums: Record<string, number> = {};
  config.forEach((k) => {
    sums[k.nama] = 0;
  });
  let lainnya = 0;
  let total = 0;

  const prevYm = currentYm ? getPrevMonth(currentYm) : "";
  let totalBulanIni = 0;
  let totalBulanLalu = 0;

  rows.forEach((t) => {
    const nominal = Number(t.nominal) || 0;
    if (nominal <= 0) return;
    total += nominal;

    const kat = mapNamaKategori(t.kategori, config);
    if (kat === "Lainnya") {
      lainnya += nominal;
    } else {
      sums[kat] = (sums[kat] || 0) + nominal;
    }

    if (currentYm && t.tanggal) {
      const ym = String(t.tanggal).trim().slice(0, 7);
      if (ym === currentYm) totalBulanIni += nominal;
      else if (prevYm && ym === prevYm) totalBulanLalu += nominal;
    }
  });

  const legendItems = config.map((k) => {
    const nominal = sums[k.nama] || 0;
    return {
      nama: k.nama,
      warna: k.warna,
      nominal,
      persen: total > 0 ? Math.round((nominal / total) * 100) : 0,
    };
  });

  if (lainnya > 0) {
    legendItems.push({
      nama: "Lainnya",
      warna: WARNA_LAINNYA,
      nominal: lainnya,
      persen: total > 0 ? Math.round((lainnya / total) * 100) : 0,
    });
  }

  const activeSlices = legendItems.filter((item) => item.nominal > 0);
  const isEmpty = activeSlices.length === 0;

  const chartData: ChartData<"doughnut"> = isEmpty
    ? {
        labels: ["Belum Ada Data"],
        datasets: [
          {
            data: [1],
            backgroundColor: ["rgba(148, 163, 184, 0.35)"],
            borderWidth: 0,
          },
        ],
      }
    : {
        labels: activeSlices.map((s) => s.nama),
        datasets: [
          {
            data: activeSlices.map((s) => s.nominal),
            backgroundColor: activeSlices.map((s) => s.warna),
            borderColor: "rgba(255, 255, 255, 0.92)",
            borderWidth: 2,
          },
        ],
      };

  let mom: MomInfo = {
    label: "Memuat data...",
    direction: "flat",
  };

  if (currentYm) {
    if (totalBulanLalu > 0) {
      const rawPct = ((totalBulanIni - totalBulanLalu) / totalBulanLalu) * 100;
      const absPct = Math.abs(rawPct);
      const pctText =
        absPct === 0
          ? "0"
          : absPct < 1
          ? absPct.toFixed(1).replace(".", ",")
          : String(Math.round(absPct));

      if (rawPct > 0) {
        mom = {
          label: pctText + "% dari bulan lalu",
          direction: "up",
        };
      } else if (rawPct < 0) {
        mom = {
          label: pctText + "% dari bulan lalu",
          direction: "down",
        };
      } else {
        mom = {
          label: "0% dari bulan lalu",
          direction: "flat",
        };
      }
    } else if (totalBulanIni > 0) {
      mom = {
        label: "Data baru bulan ini",
        direction: "flat",
      };
    } else {
      mom = {
        label: "Belum ada transaksi bulan ini",
        direction: "flat",
      };
    }
  }

  return { total, isEmpty, chartData, legendItems, mom };
}

export default function KasChart({ transaksi }: { transaksi: TransaksiKas[] }) {
  const [bodyFont, setBodyFont] = useState("Roboto, Arial, sans-serif");
  const [currentYm, setCurrentYm] = useState("");

  useEffect(() => {
    const computed = getComputedStyle(document.body).fontFamily;
    if (computed) setBodyFont(computed);

    const now = new Date();
    setCurrentYm(
      String(now.getFullYear()) +
        "-" +
        String(now.getMonth() + 1).padStart(2, "0")
    );
  }, []);

  const { masuk, keluar } = useMemo(() => {
    const ext = transaksi as TransaksiKasExtended[];
    const rowsMasuk = ext.filter((t) => t.jenis === "pemasukan");
    const rowsKeluar = ext.filter((t) => t.jenis !== "pemasukan");
    return {
      masuk: hitungRingkasanDonut(
        rowsMasuk,
        KATEGORI_PEMASUKAN_CONFIG,
        currentYm
      ),
      keluar: hitungRingkasanDonut(
        rowsKeluar,
        KATEGORI_PENGELUARAN_CONFIG,
        currentYm
      ),
    };
  }, [transaksi, currentYm]);

  const buildOptions = (isEmpty: boolean): ChartOptions<"doughnut"> => {
    return {
      responsive: true,
      maintainAspectRatio: true,
      aspectRatio: 1,
      cutout: "68%",
      animation: { duration: 600 },
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: !isEmpty,
          titleFont: { family: bodyFont },
          bodyFont: { family: bodyFont },
          callbacks: {
            label: (ctx) => {
              const val = Number(ctx.raw || 0);
              return " " + String(ctx.label || "") + ": " + formatRupiah(val);
            },
          },
        },
      },
    };
  };

  const renderBadge = (mom: MomInfo) => {
    const pillClass =
      mom.direction === "up"
        ? "bg-[#ECFDF5] border border-[#A7F3D0]/80 text-[#19876A]"
        : mom.direction === "down"
        ? "bg-[#FFF7ED] border border-[#FED7AA]/90 text-[#D85F2A]"
        : "bg-[#F1F5F9] border border-[#CBD5E1]/80 text-[#475569]";

    const iconWrapClass =
      mom.direction === "up"
        ? "bg-[#249D7E] text-white"
        : mom.direction === "down"
        ? "bg-[#F0723B] text-white"
        : "bg-[#64748B] text-white";

    return (
      <div
        className={
          "inline-flex items-center gap-1 2xl:gap-1.5 px-2 py-0.5 2xl:px-3 2xl:py-1 rounded-full text-[9px] xl:text-[10px] 2xl:text-xs font-semibold whitespace-nowrap shadow-sm " +
          pillClass
        }
      >
        <span
          className={
            "inline-flex items-center justify-center w-3 h-3 2xl:w-4 2xl:h-4 rounded-full shrink-0 " +
            iconWrapClass
          }
        >
          {mom.direction === "up" ? (
            <ChevronUp className="w-2.5 h-2.5 2xl:w-3 2xl:h-3 stroke-[3]" />
          ) : mom.direction === "down" ? (
            <ChevronDown className="w-2.5 h-2.5 2xl:w-3 2xl:h-3 stroke-[3]" />
          ) : (
            <Minus className="w-2 h-2 2xl:w-2.5 2xl:h-2.5 stroke-[3]" />
          )}
        </span>
        <span>{mom.label}</span>
      </div>
    );
  };

  return (
    <div className="h-full w-full flex flex-col bg-[#FFEBCC]/75 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl shadow-xl p-2.5 xl:p-3 2xl:p-4 gap-1.5 xl:gap-2 2xl:gap-2.5 overflow-hidden">
      <div className="shrink-0 flex items-center justify-between px-0.5">
        <h2
          className="text-sm xl:text-base 2xl:text-[1.35rem] font-bold text-[#0B2545] leading-tight"
          style={{ fontFamily: "var(--font-roboto-slab), Georgia, serif" }}
        >
          Laporan Keuangan Masjid
        </h2>
        <span className="text-[10px] xl:text-[11px] 2xl:text-xs font-bold text-[#1B5E94] uppercase tracking-wider whitespace-nowrap">
          Pemasukan &amp; Pengeluaran
        </span>
      </div>

      <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2 xl:gap-2.5 2xl:gap-3 min-h-0">
        {/* KARTU PIE CHART PEMASUKAN */}
        <div className="bg-white/75 backdrop-blur-sm border border-[#8CC0EB]/80 rounded-xl 2xl:rounded-2xl p-2 xl:p-2.5 2xl:p-3.5 shadow-md flex flex-col min-h-0 overflow-hidden">
          <h3
            className="shrink-0 text-xs xl:text-sm 2xl:text-[1.15rem] font-bold text-[#0B2545] leading-tight"
            style={{ fontFamily: "var(--font-roboto-slab), Georgia, serif" }}
          >
            Pemasukan
          </h3>

          <div className="relative flex-1 min-h-[6rem] flex items-center justify-center my-0.5 2xl:my-1">
            <div className="relative h-full max-w-full max-h-[8.5rem] xl:max-h-[10rem] 2xl:max-h-[12.5rem] aspect-square flex items-center justify-center">
              <Doughnut
                data={masuk.chartData}
                options={buildOptions(masuk.isEmpty)}
              />
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-2 text-center">
                <span className="text-[8px] xl:text-[10px] 2xl:text-xs font-semibold text-[#334E68] leading-tight">
                  Total Pemasukan
                </span>
                <span className="text-[9px] xl:text-[10px] 2xl:text-[0.92rem] font-extrabold text-[#0B2545] leading-tight mt-0.5 tabular-nums tracking-tight whitespace-nowrap">
                  {formatRupiah(masuk.total)}
                </span>
              </div>
            </div>
          </div>

          <div className="shrink-0 flex justify-center my-1 2xl:my-1.5">
            {renderBadge(masuk.mom)}
          </div>

          <div className="shrink-0 space-y-0.5 2xl:space-y-1 pt-1.5 2xl:pt-2 border-t border-[#0B2545]/10">
            {masuk.legendItems.map((item) => (
              <div
                key={item.nama}
                className="flex items-center justify-between text-[10px] xl:text-[11px] 2xl:text-[0.92rem] leading-tight"
              >
                <div className="flex items-center gap-1.5 2xl:gap-2 min-w-0">
                  <span
                    className="w-2 h-2 2xl:w-2.5 2xl:h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.warna }}
                  />
                  <span className="text-[#1E3A5F] font-semibold truncate">
                    {item.nama}
                  </span>
                </div>
                <span className="font-extrabold text-[#0B2545] tabular-nums ml-1.5">
                  {item.persen}%
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* KARTU PIE CHART PENGELUARAN */}
        <div className="bg-white/75 backdrop-blur-sm border border-[#8CC0EB]/80 rounded-xl 2xl:rounded-2xl p-2 xl:p-2.5 2xl:p-3.5 shadow-md flex flex-col min-h-0 overflow-hidden">
          <h3
            className="shrink-0 text-xs xl:text-sm 2xl:text-[1.15rem] font-bold text-[#0B2545] leading-tight"
            style={{ fontFamily: "var(--font-roboto-slab), Georgia, serif" }}
          >
            Pengeluaran
          </h3>

          <div className="relative flex-1 min-h-[6rem] flex items-center justify-center my-0.5 2xl:my-1">
            <div className="relative h-full max-w-full max-h-[8.5rem] xl:max-h-[10rem] 2xl:max-h-[12.5rem] aspect-square flex items-center justify-center">
              <Doughnut
                data={keluar.chartData}
                options={buildOptions(keluar.isEmpty)}
              />
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-2 text-center">
                <span className="text-[8px] xl:text-[10px] 2xl:text-xs font-semibold text-[#334E68] leading-tight">
                  Total Pengeluaran
                </span>
                <span className="text-[9px] xl:text-[10px] 2xl:text-[0.92rem] font-extrabold text-[#0B2545] leading-tight mt-0.5 tabular-nums tracking-tight whitespace-nowrap">
                  {formatRupiah(keluar.total)}
                </span>
              </div>
            </div>
          </div>

          <div className="shrink-0 flex justify-center my-1 2xl:my-1.5">
            {renderBadge(keluar.mom)}
          </div>

          <div className="shrink-0 space-y-0.5 2xl:space-y-1 pt-1.5 2xl:pt-2 border-t border-[#0B2545]/10">
            {keluar.legendItems.map((item) => (
              <div
                key={item.nama}
                className="flex items-center justify-between text-[10px] xl:text-[11px] 2xl:text-[0.92rem] leading-tight"
              >
                <div className="flex items-center gap-1.5 2xl:gap-2 min-w-0">
                  <span
                    className="w-2 h-2 2xl:w-2.5 2xl:h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.warna }}
                  />
                  <span className="text-[#1E3A5F] font-semibold truncate">
                    {item.nama}
                  </span>
                </div>
                <span className="font-extrabold text-[#0B2545] tabular-nums ml-1.5">
                  {item.persen}%
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
