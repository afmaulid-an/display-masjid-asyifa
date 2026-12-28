"use client";

import PengaturanKecepatanRunningText from "@/components/PengaturanKecepatanRunningText";
import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  supabase,
  PengaturanMasjid,
  RunningText,
  MediaDisplay,
  TransaksiKas,
  formatRupiah,
  KATEGORI_PEMASUKAN,
  KATEGORI_PENGELUARAN,
} from "@/lib/supabase";
import { cariLokasiKHGT, LokasiKHGT } from "@/lib/khgt";
import KasChart from "@/components/KasChart";
import {
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  GripVertical,
  LayoutDashboard,
  Search,
  Plus,
  Trash2,
  LogOut,
  Upload,
  CheckCircle2,
  AlertCircle,
  Tv,
  Settings,
  Wallet,
  Image as ImageIcon,
  ScrollText,
  MapPin,
  Clock,
  TrendingUp,
  TrendingDown,
  Landmark,
  PlayCircle,
  ExternalLink,
  Save,
  Lock,
  Mail,
  Calendar,
  Filter,
  UserPlus,
  Eye,
  EyeOff,
  X,
  ShieldCheck,
  User,
  Info,
} from "lucide-react";

type AdminTab = "ringkasan" | "pengaturan" | "kas" | "media" | "running";
type FilterJenisKas = "pemasukan" | "pengeluaran";
type FilterModeWaktu = "tanggal" | "bulan" | "tahun";

type TransaksiKasRow = TransaksiKas & {
  uraian?: string | null;
  keterangan?: string | null;
};

type PengaturanMasjidExt = PengaturanMasjid & {
  teks_iqomah?: string | null;
  info_iqomah?: string | null;
};

type NotifState = {
  teks: string;
  tipe: "sukses" | "error";
} | null;

const SUPER_ADMIN_EMAIL = "adminmasjid@rsml.com";
const DEFAULT_TEKS_IQOMAH =
  "Mohon nonaktifkan atau senyapkan nada dering ponsel Anda demi kekhusyukan ibadah berjamaah.";

const NAMA_BULAN = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

async function kompresGambar(file: File): Promise<Blob> {
  return new Promise((resolve) => {
    const img = new Image();
    img.src = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const maxWidth = 1600;
      const scale = Math.min(1, maxWidth / img.width);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext("2d");
      ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => resolve(blob || file), "image/jpeg", 0.82);
    };
  });
}

function formatTanggalLokal(date: Date): string {
  const tahun = date.getFullYear();
  const bulan = String(date.getMonth() + 1).padStart(2, "0");
  const hari = String(date.getDate()).padStart(2, "0");
  return tahun + "-" + bulan + "-" + hari;
}

function formatAwalBulanLokal(date: Date): string {
  const tahun = date.getFullYear();
  const bulan = String(date.getMonth() + 1).padStart(2, "0");
  return tahun + "-" + bulan + "-01";
}

function formatDDMMYYYY(ymd: string): string {
  if (!ymd) return "";
  const clean = ymd.trim().slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return ymd;
  const tahun = parts[0];
  const bulan = parts[1];
  const hari = parts[2];
  if (!tahun || !bulan || !hari) return ymd;
  return hari.padStart(2, "0") + "/" + bulan.padStart(2, "0") + "/" + tahun;
