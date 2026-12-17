"use client";

import React, { useMemo } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  BarController,
  PointElement,
  LineElement,
  LineController,
  Title,
  Tooltip,
  Legend,
  Filler,
  ChartData,
  ChartOptions,
} from "chart.js";
import { Chart } from "react-chartjs-2";
import { TransaksiKas, formatRupiah } from "@/lib/supabase";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  BarController,
  PointElement,
  LineElement,
  LineController,
  Title,
  Tooltip,
  Legend,
  Filler
);

export default function KasChart({ transaksi }: { transaksi: TransaksiKas[] }) {
  const chartData: ChartData<"bar" | "line"> = useMemo(() => {
    const grouped: Record<string, { pemasukan: number; debet: number }> = {};

    const sorted = [...transaksi].sort((a, b) =>
      a.tanggal.localeCompare(b.tanggal)
    );

    sorted.forEach((t) => {
      const bulan = t.tanggal.slice(0, 7);
      if (!grouped[bulan]) grouped[bulan] = { pemasukan: 0, debet: 0 };
      if (t.jenis === "pemasukan") grouped[bulan].pemasukan += Number(t.nominal);
      else grouped[bulan].debet += Number(t.nominal);
    });

    const labels = Object.keys(grouped).slice(-6);
    const dataPemasukan: number[] = [];
    const dataDebet: number[] = [];
    const dataSaldo: number[] = [];

    let saldoBerjalan = 0;
    Object.keys(grouped).forEach((bln) => {
      saldoBerjalan += grouped[bln].pemasukan - grouped[bln].debet;
      if (labels.includes(bln)) {
        dataPemasukan.push(grouped[bln].pemasukan);
        dataDebet.push(grouped[bln].debet);
        dataSaldo.push(saldoBerjalan);
      }
    });

    return {
      labels: labels.length ? labels : ["Belum Ada Data"],
      datasets: [
        {
          type: "line",
          label: "Saldo Akhir",
          data: dataSaldo.length ? dataSaldo : [0],
          borderColor: "#5aa3dc",
          backgroundColor: "rgba(70, 136, 189, 0.25)",
          borderWidth: 3,
          tension: 0.35,
          fill: true,
        },
        {
          type: "bar",
          label: "Pemasukan (Kredit)",
          data: dataPemasukan.length ? dataPemasukan : [0],
          backgroundColor: "#10b981",
          borderRadius: 6,
        },
        {
          type: "bar",
          label: "Pengeluaran (Debet)",
          data: dataDebet.length ? dataDebet : [0],
          backgroundColor: "#f43f5e",
          borderRadius: 6,
        },
      ],
    };
  }, [transaksi]);

  const options: ChartOptions<"bar" | "line"> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 600 },
    plugins: {
      legend: {
        labels: {
          color: "#F0EFE0",
          font: { size: 14, weight: "bold" },
        },
      },
      tooltip: {
        callbacks: {
          label: (ctx) =>
            `${ctx.dataset.label}: ${formatRupiah(Number(ctx.raw || 0))}`,
        },
      },
    },
    scales: {
      x: {
        ticks: { color: "#F0EFE0", font: { size: 13 } },
        grid: { color: "rgba(240, 239, 224, 0.12)" },
      },
      y: {
        ticks: {
          color: "#F0EFE0",
          font: { size: 12 },
          callback: (val) => `Rp ${(Number(val) / 1000000).toFixed(1)} Jt`,
        },
        grid: { color: "rgba(240, 239, 224, 0.15)" },
      },
    },
  };

  return (
    <div className="h-full w-full flex flex-col justify-between bg-[#091b2d]/60 backdrop-blur-md p-5">
      <div className="flex items-center justify-between mb-2">
        <div>
          <h2 className="text-xl font-bold text-[#7ec2f4] drop-shadow">
            Grafik Saldo & Arus Kas Masjid Asyifa
          </h2>
          <p className="text-xs text-[#F0EFE0]/80">
            Rekapitulasi Pemasukan, Debet (Pengeluaran), dan Saldo 6 Bulan Terakhir
          </p>
        </div>
      </div>
      <div className="relative flex-1 min-h-[14rem]">
        <Chart type="bar" data={chartData} options={options} />
      </div>
    </div>
  );
}
