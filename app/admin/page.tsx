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
  Timer,
  RotateCcw,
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

type AdminTab =
  | "ringkasan"
  | "pengaturan"
  | "kas"
  | "media"
  | "durasi_slide"
  | "running";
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

type MediaDisplayExt = MediaDisplay & {
  durasi_detik?: number | null;
};

type NotifState = {
  teks: string;
  tipe: "sukses" | "error";
} | null;

const SUPER_ADMIN_EMAIL = "adminmasjid@rsml.com";
const DEFAULT_TEKS_IQOMAH =
  "Mohon nonaktifkan atau senyapkan nada dering ponsel Anda demi kekhusyukan ibadah berjamaah.";

const PRESET_DURASI_GAMBAR = [10, 15, 20, 30, 60] as const;
const PRESET_DURASI_VIDEO = [15, 30, 60, 120, 300] as const;

const WARNA_SEGMEN_DURASI = [
  "bg-[#1B5E94]",
  "bg-[#19876A]",
  "bg-[#4688BD]",
  "bg-[#3A886D]",
  "bg-[#235F92]",
  "bg-[#7EB4E0]",
] as const;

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
}

function parseDDMMYYYYtoYMD(input: string): string | null {
  const match = input.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const d = Number(match[1]);
  const m = Number(match[2]);
  const y = Number(match[3]);
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d);
  if (
    dt.getFullYear() !== y ||
    dt.getMonth() !== m - 1 ||
    dt.getDate() !== d
  ) {
    return null;
  }
  return (
    String(y) +
    "-" +
    String(m).padStart(2, "0") +
    "-" +
    String(d).padStart(2, "0")
  );
}

function extractYouTubeId(url: string): string | null {
  const regExp =
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
  const match = url.match(regExp);
  return match ? match[1] : null;
}

function formatDurasiRingkas(detik: number): string {
  const s = Math.max(0, Math.round(detik));
  if (s < 60) return s + " detik";
  const m = Math.floor(s / 60);
  const sisa = s % 60;
  if (sisa === 0) return m + " menit";
  return m + " mnt " + sisa + " dtk";
}

function parseDurasiInput(val: string): {
  valid: boolean;
  nilai: number | null;
} {
  const trimmed = val.trim();
  if (trimmed === "") return { valid: true, nilai: null };
  const num = Number(trimmed);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 1 || num > 3600) {
    return { valid: false, nilai: null };
  }
  return { valid: true, nilai: num };
}

function getLabelPreset(detik: number): string {
  if (detik >= 60 && detik % 60 === 0) return detik / 60 + "m";
  return detik + "d";
}

function getKategoriBadgeClass(kategori: string): string {
  const k = kategori.trim().toLowerCase();
  if (k === "kotak infak" || k === "kegiatan masjid") {
    return "bg-[#1D567D]/15 text-[#1D567D] border border-[#1D567D]/25";
  }
  if (k === "infak online" || k === "sosial & dakwah") {
    return "bg-[#4082BA]/15 text-[#1B5E94] border border-[#4082BA]/25";
  }
  if (k === "sewa hall") {
    return "bg-[#7EB4E0]/25 text-[#1D567D] border border-[#7EB4E0]/45";
  }
  if (k === "donatur") {
    return "bg-[#B2CFE8]/40 text-[#0B2545] border border-[#8CC0EB]/60";
  }
  if (k === "operasional") {
    return "bg-[#3A886D]/15 text-[#27634E] border border-[#3A886D]/30";
  }
  return "bg-slate-200/80 text-[#334E68] border border-slate-300";
}

function getLabelTipeMedia(tipe: string): string {
  if (tipe === "youtube") return "YouTube";
  if (tipe === "video_mp4") return "Video MP4";
  return "Poster Gambar";
}

/* =========================================================
   SISTEM TIPOGRAFI TERPUSAT (PROPORSIONAL DI SEMUA HALAMAN)
   ========================================================= */
const FONT_DISPLAY_STYLE: React.CSSProperties = {
  fontFamily: "var(--font-roboto-slab), Georgia, serif",
};

const PAGE_EYEBROW_CLASS =
  "text-[11px] sm:text-xs font-bold uppercase tracking-[0.08em] leading-none text-[#1B5E94]";

const PAGE_TITLE_CLASS =
  "text-[1.5rem] sm:text-[1.75rem] lg:text-[2rem] font-extrabold tracking-[-0.02em] leading-[1.2] text-[#0B2545]";

const PAGE_SUBTITLE_CLASS =
  "text-[13px] sm:text-sm font-normal leading-[1.55] text-[#1E3A5F]";

const SECTION_TITLE_CLASS =
  "text-[15px] sm:text-base lg:text-[17px] font-bold tracking-[-0.01em] leading-[1.3] text-[#0B2545]";

const CARD_TITLE_CLASS =
  "text-sm sm:text-[15px] font-bold tracking-[-0.005em] leading-[1.35] text-[#0B2545]";

const CARD_SUBTITLE_CLASS =
  "text-xs font-medium leading-[1.45] text-[#334E68]";

const KPI_LABEL_CLASS =
  "text-[11px] sm:text-xs font-bold uppercase tracking-[0.07em] leading-none";

const KPI_HERO_VALUE_CLASS =
  "text-[1.75rem] sm:text-[2.25rem] lg:text-[2.75rem] font-extrabold tracking-[-0.02em] leading-[1.12] tabular-nums";

const KPI_VALUE_CLASS =
  "text-[1.35rem] sm:text-[1.75rem] lg:text-[2rem] font-extrabold tracking-[-0.015em] leading-[1.18] tabular-nums text-[#0B2545]";

const BODY_TEXT_CLASS = "text-[13.5px] sm:text-sm leading-[1.5]";

const META_TEXT_CLASS = "text-xs font-medium leading-[1.4] text-[#334E68]";

const TABLE_HEAD_CLASS =
  "text-[11px] sm:text-xs font-bold uppercase tracking-[0.06em] leading-tight text-[#1B5E94]";

const BADGE_UPPER_CLASS =
  "text-[10.5px] font-bold uppercase tracking-[0.06em] leading-none";

const BADGE_LABEL_CLASS = "text-[11px] font-semibold leading-none";

const BTN_PRIMARY_TEXT_CLASS =
  "text-sm font-bold tracking-[0.01em] leading-none";

const FOOTER_TEXT_CLASS =
  "text-[11.5px] sm:text-xs font-medium tracking-[0.01em] leading-relaxed text-[#0B2545]";

const INPUT_CLASS =
  "w-full min-w-0 bg-white/90 border border-[#8CC0EB]/80 rounded-xl px-3.5 py-2.5 text-base sm:text-sm leading-[1.4] text-[#0B2545] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#4688BD]/40 focus:border-[#4688BD] transition";

const LABEL_CLASS =
  "text-xs font-semibold tracking-[0.01em] leading-[1.35] text-[#1E3A5F] block mb-1.5";

const HEADER_TOP_STYLE: React.CSSProperties = {
  background:
    "linear-gradient(180deg, rgba(140, 192, 235, 0.56) 0%, rgba(140, 192, 235, 0.28) 58%, rgba(140, 192, 235, 0) 100%)",
  backdropFilter: "blur(4px)",
  WebkitBackdropFilter: "blur(4px)",
  maskImage:
    "linear-gradient(to bottom, black 0%, black 60%, transparent 100%)",
  WebkitMaskImage:
    "linear-gradient(to bottom, black 0%, black 60%, transparent 100%)",
};

const HEADER_SCROLLED_STYLE: React.CSSProperties = {
  background:
    "linear-gradient(180deg, rgba(128, 184, 230, 0.72) 0%, rgba(176, 212, 242, 0.60) 56%, rgba(226, 240, 251, 0.48) 100%)",
  backdropFilter: "blur(24px) saturate(180%)",
  WebkitBackdropFilter: "blur(24px) saturate(180%)",
};

const FOOTER_GRADIENT_STYLE: React.CSSProperties = {
  background:
    "linear-gradient(to top, rgba(140, 192, 235, 0.92) 0%, rgba(140, 192, 235, 0.65) 55%, rgba(140, 192, 235, 0) 100%)",
};

function DateInputDDMMYYYY({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (ymd: string) => void;
  label: string;
}) {
  const [display, setDisplay] = useState(() => formatDDMMYYYY(value));
  const hiddenDateRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDisplay(formatDDMMYYYY(value));
  }, [value]);

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, "").slice(0, 8);
    let formatted = digits;
    if (digits.length > 4) {
      formatted =
        digits.slice(0, 2) +
        "/" +
        digits.slice(2, 4) +
        "/" +
        digits.slice(4);
    } else if (digits.length > 2) {
      formatted = digits.slice(0, 2) + "/" + digits.slice(2);
    }
    setDisplay(formatted);
    if (digits.length === 8) {
      const parsed = parseDDMMYYYYtoYMD(formatted);
      if (parsed) onChange(parsed);
    } else if (digits.length === 0) {
      onChange("");
    }
  };

  const handleBlur = () => {
    if (!display.trim()) {
      onChange("");
      return;
    }
    const parsed = parseDDMMYYYYtoYMD(display);
    if (parsed) {
      onChange(parsed);
      setDisplay(formatDDMMYYYY(parsed));
    } else {
      setDisplay(formatDDMMYYYY(value));
    }
  };

  const bukaKalender = () => {
    const el = hiddenDateRef.current as
      | (HTMLInputElement & { showPicker?: () => void })
      | null;
    if (!el) return;
    try {
      if (typeof el.showPicker === "function") {
        el.showPicker();
        return;
      }
    } catch {
      // fallback ke focus & click
    }
    el.focus();
    el.click();
  };

  return (
    <div>
      <label className={LABEL_CLASS}>{label}</label>
      <div className="relative flex items-center">
        <input
          type="text"
          inputMode="numeric"
          placeholder="dd/mm/yyyy"
          maxLength={10}
          value={display}
          onChange={handleTextChange}
          onBlur={handleBlur}
          className={
            INPUT_CLASS + " pr-10 font-mono font-semibold tabular-nums tracking-wider"
          }
        />
        <button
          type="button"
          onClick={bukaKalender}
          aria-label={"Pilih " + label.toLowerCase()}
          title="Buka kalender"
          className="absolute right-2 p-1.5 rounded-lg text-[#1B5E94] hover:bg-[#8CC0EB]/25 transition cursor-pointer"
        >
          <Calendar className="w-4 h-4" />
        </button>
        <input
          ref={hiddenDateRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          value={value}
          style={{ colorScheme: "light" }}
          onChange={(e) => {
            const val = e.target.value;
            onChange(val);
            setDisplay(formatDDMMYYYY(val));
          }}
          className="absolute right-0 bottom-0 w-9 h-full opacity-0 pointer-events-none"
        />
      </div>
    </div>
  );
}

export default function AdminMasjidPage() {
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [authError, setAuthError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [notif, setNotif] = useState<NotifState>(null);
  const notifTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<AdminTab>("ringkasan");
  const [menuOpen, setMenuOpen] = useState(false);
  const [displayMenuOpen, setDisplayMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [tanggalHariIniText, setTanggalHariIniText] = useState("");

  // Dropdown segitiga bawah di navbar kanan
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  // Modal Tambah User (khusus adminmasjid@rsml.com)
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserConfirm, setNewUserConfirm] = useState("");
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [addingUser, setAddingUser] = useState(false);
  const [addUserMsg, setAddUserMsg] = useState<NotifState>(null);

  const isSuperAdmin =
    (userEmail || "").trim().toLowerCase() === SUPER_ADMIN_EMAIL;
  const activeTab: AdminTab = isSuperAdmin ? tab : "ringkasan";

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
    teks_iqomah: DEFAULT_TEKS_IQOMAH,
    info_iqomah: "",
  });

  const [keywordKota, setKeywordKota] = useState("Lamongan");
  const [hasilKota, setHasilKota] = useState<LokasiKHGT[]>([]);
  const [mencariKota, setMencariKota] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const [runningList, setRunningList] = useState<RunningText[]>([]);
  const [mediaList, setMediaList] = useState<MediaDisplayExt[]>([]);
  const [kasList, setKasList] = useState<TransaksiKas[]>([]);

  // State Durasi Tiap Slide (menu Durasi Tiap Slide)
  const [draftDurasi, setDraftDurasi] = useState<Record<string, string>>({});
  const [defaultDurasiInput, setDefaultDurasiInput] = useState("15");
  const [savingDefaultDurasi, setSavingDefaultDurasi] = useState(false);
  const [savingDurasiId, setSavingDurasiId] = useState<string | number | null>(
    null
  );
  const [savingAllDurasi, setSavingAllDurasi] = useState(false);

  const [teksRun, setTeksRun] = useState("");
  const [savingRun, setSavingRun] = useState(false);
  const [reorderingRun, setReorderingRun] = useState(false);
  const [dragRunIndex, setDragRunIndex] = useState<number | null>(null);
  const [dragOverRunIndex, setDragOverRunIndex] = useState<number | null>(null);
  const dragRunIndexRef = useRef<number | null>(null);
  const dragOverRunIndexRef = useRef<number | null>(null);
  const runningRowRefs = useRef<(HTMLDivElement | null)[]>([]);

  const [judulMedia, setJudulMedia] = useState("");
  const [tipeMedia, setTipeMedia] = useState<"gambar" | "youtube">("gambar");
  const [urlYoutube, setUrlYoutube] = useState("");
  const [durasiMediaBaru, setDurasiMediaBaru] = useState("");
  const [filePoster, setFilePoster] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const [tglKas, setTglKas] = useState(() => formatTanggalLokal(new Date()));
  const [jenisKas, setJenisKas] = useState<"pemasukan" | "debet">("pemasukan");
  const [kategoriKas, setKategoriKas] = useState<string>(KATEGORI_PEMASUKAN[0]);
  const [nominalKas, setNominalKas] = useState("");
  const [ketKas, setKetKas] = useState("");
  const [savingKas, setSavingKas] = useState(false);

  // Filter Riwayat Transaksi Kas (default: Pemasukan bulan berjalan)
  const [filterJenis, setFilterJenis] = useState<FilterJenisKas>("pemasukan");
  const [filterMode, setFilterMode] = useState<FilterModeWaktu>("bulan");
  const [openFilterPopover, setOpenFilterPopover] =
    useState<FilterModeWaktu | null>(null);
  const filterPopoverRef = useRef<HTMLDivElement | null>(null);

  const [filterBulan, setFilterBulan] = useState<number>(
    () => new Date().getMonth() + 1
  );
  const [filterTahun, setFilterTahun] = useState<number>(() =>
    new Date().getFullYear()
  );
  const [filterTglDari, setFilterTglDari] = useState<string>(() =>
    formatAwalBulanLokal(new Date())
  );
  const [filterTglSampai, setFilterTglSampai] = useState<string>(() =>
    formatTanggalLokal(new Date())
  );

  const opsiKategori: readonly string[] =
    jenisKas === "pemasukan" ? KATEGORI_PEMASUKAN : KATEGORI_PENGELUARAN;

  const defaultSlideDetik =
    Number(settings.durasi_slide_detik) > 0
      ? Math.round(Number(settings.durasi_slide_detik))
      : 15;

  const ringkasanDurasiSlide = useMemo(() => {
    let jumlahKustom = 0;
    let jumlahBerubah = 0;
    let totalSiklusDetik = 0;
    const segmen: {
      id: string | number;
      judul: string;
      durasi: number;
      isKustom: boolean;
    }[] = [];

    mediaList.forEach((m) => {
      const savedStr =
        m.durasi_detik && Number(m.durasi_detik) > 0
          ? String(Math.round(Number(m.durasi_detik)))
          : "";
      const rawDraft = draftDurasi[String(m.id)] ?? savedStr;
      const parsed = parseDurasiInput(rawDraft);
      const normalizedDraft = parsed.valid
        ? parsed.nilai === null
          ? ""
          : String(parsed.nilai)
        : rawDraft.trim();
      const effective =
        parsed.valid && parsed.nilai !== null
          ? parsed.nilai
          : defaultSlideDetik;
      if (parsed.valid && parsed.nilai !== null) jumlahKustom += 1;
      if (normalizedDraft !== savedStr) jumlahBerubah += 1;
      totalSiklusDetik += effective;
      segmen.push({
        id: m.id,
        judul: m.judul,
        durasi: effective,
        isKustom: parsed.valid && parsed.nilai !== null,
      });
    });

    return {
      jumlahKustom,
      jumlahBerubah,
      totalSiklusDetik,
      segmen,
    };
  }, [mediaList, draftDurasi, defaultSlideDetik]);

  const daftarTahun = useMemo(() => {
    const nowYear = new Date().getFullYear();
    const setTahun = new Set<number>([
      nowYear,
      nowYear - 1,
      nowYear - 2,
      filterTahun,
    ]);
    kasList.forEach((k) => {
      const y = Number(String(k.tanggal || "").trim().slice(0, 4));
      if (y >= 2000 && y <= 2100) setTahun.add(y);
    });
    return Array.from(setTahun).sort((a, b) => b - a);
  }, [kasList, filterTahun]);

  const kasTerfilter = useMemo(() => {
    const targetYm =
      String(filterTahun) + "-" + String(filterBulan).padStart(2, "0");
    const targetTahunStr = String(filterTahun);
    const dari =
      filterTglDari && filterTglSampai && filterTglDari > filterTglSampai
        ? filterTglSampai
        : filterTglDari;
    const sampai =
      filterTglDari && filterTglSampai && filterTglDari > filterTglSampai
        ? filterTglDari
        : filterTglSampai;

    return kasList.filter((k) => {
      const isMasuk = k.jenis === "pemasukan";
      if (filterJenis === "pemasukan" && !isMasuk) return false;
      if (filterJenis === "pengeluaran" && isMasuk) return false;

      const tgl = String(k.tanggal || "").trim().slice(0, 10);
      if (!tgl) return false;

      if (filterMode === "tanggal") {
        if (dari && tgl < dari) return false;
        if (sampai && tgl > sampai) return false;
        return true;
      }
      if (filterMode === "bulan") {
        return tgl.slice(0, 7) === targetYm;
      }
      return tgl.slice(0, 4) === targetTahunStr;
    });
  }, [
    kasList,
    filterJenis,
    filterMode,
    filterBulan,
    filterTahun,
    filterTglDari,
    filterTglSampai,
  ]);

  const totalTerfilter = useMemo(() => {
    return kasTerfilter.reduce((acc, k) => acc + (Number(k.nominal) || 0), 0);
  }, [kasTerfilter]);

  const labelPeriodeAktif = useMemo(() => {
    if (filterMode === "bulan") {
      return NAMA_BULAN[filterBulan - 1] + " " + filterTahun;
    }
    if (filterMode === "tahun") {
      return "Tahun " + filterTahun;
    }
    const dari =
      filterTglDari && filterTglSampai && filterTglDari > filterTglSampai
        ? filterTglSampai
        : filterTglDari;
    const sampai =
      filterTglDari && filterTglSampai && filterTglDari > filterTglSampai
        ? filterTglDari
        : filterTglSampai;
    if (dari && sampai) {
      if (dari === sampai) return formatDDMMYYYY(dari);
      return formatDDMMYYYY(dari) + " – " + formatDDMMYYYY(sampai);
    }
    if (dari) return "Sejak " + formatDDMMYYYY(dari);
    if (sampai) return "Hingga " + formatDDMMYYYY(sampai);
    return "Pilih rentang tanggal";
  }, [filterMode, filterBulan, filterTahun, filterTglDari, filterTglSampai]);

  const ringkasanKas = useMemo(() => {
    let totalMasuk = 0;
    let totalKeluar = 0;
    let jumlahMasuk = 0;
    let jumlahKeluar = 0;

    kasList.forEach((t) => {
      const nom = Number(t.nominal) || 0;
      if (t.jenis === "pemasukan") {
        totalMasuk += nom;
        jumlahMasuk += 1;
      } else {
        totalKeluar += nom;
        jumlahKeluar += 1;
      }
    });

    const totalArus = totalMasuk + totalKeluar;
    const persenMasuk =
      totalArus > 0 ? Math.round((totalMasuk / totalArus) * 100) : 0;
    const persenKeluar = totalArus > 0 ? 100 - persenMasuk : 0;

    return {
      totalMasuk,
      totalKeluar,
      saldoAkhir: totalMasuk - totalKeluar,
      jumlahMasuk,
      jumlahKeluar,
      persenMasuk,
      persenKeluar,
    };
  }, [kasList]);

  const tampilkanNotif = (teks: string, tipe: "sukses" | "error" = "sukses") => {
    if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
    setNotif({ teks, tipe });
    notifTimerRef.current = setTimeout(() => setNotif(null), 4200);
  };

  useEffect(() => {
    setTanggalHariIniText(
      new Date().toLocaleDateString("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    );
    return () => {
      if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setDefaultDurasiInput(String(settings.durasi_slide_detik ?? 15));
  }, [settings.durasi_slide_detik]);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 8);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen && !showAddUserModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showAddUserModal) setShowAddUserModal(false);
        else if (menuOpen) setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen, showAddUserModal]);

  useEffect(() => {
    if (!openFilterPopover) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        filterPopoverRef.current &&
        !filterPopoverRef.current.contains(e.target as Node)
      ) {
        setOpenFilterPopover(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenFilterPopover(null);
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openFilterPopover]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAccountMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [accountMenuOpen]);

  const fetchSemua = useCallback(async () => {
    const [resSet, resRun, resMed, resKas] = await Promise.all([
      supabase.from("pengaturan_masjid").select("*").eq("id", 1).single(),
      supabase
        .from("running_text")
        .select("*")
        .order("urutan", { ascending: true }),
      supabase
        .from("media_display")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("transaksi_kas")
        .select("*")
        .order("tanggal", { ascending: false }),
    ]);

    if (resSet.data) {
      const dataSet = resSet.data as PengaturanMasjidExt;
      setSettings({
        ...dataSet,
        teks_iqomah: dataSet.teks_iqomah ?? DEFAULT_TEKS_IQOMAH,
        info_iqomah: dataSet.info_iqomah ?? "",
      });
    }
    if (resRun.data) setRunningList(resRun.data);
    if (resMed.data) {
      const list = resMed.data as MediaDisplayExt[];
      setMediaList(list);
      const initialDraft: Record<string, string> = {};
      list.forEach((m) => {
        initialDraft[String(m.id)] =
          m.durasi_detik && Number(m.durasi_detik) > 0
            ? String(Math.round(Number(m.durasi_detik)))
            : "";
      });
      setDraftDurasi(initialDraft);
    }
    if (resKas.data) setKasList(resKas.data);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user?.email) {
        setUserEmail(data.session.user.email);
        setTab("ringkasan");
        setDisplayMenuOpen(false);
        fetchSemua();
      }
    });
  }, [fetchSemua]);

  const pilihMenu = (id: AdminTab) => {
    if (!isSuperAdmin && id !== "ringkasan") return;
    setTab(id);
    if (
      id === "pengaturan" ||
      id === "media" ||
      id === "durasi_slide" ||
      id === "running"
    ) {
      setDisplayMenuOpen(true);
    }
    setMenuOpen(false);
    setAccountMenuOpen(false);
    setOpenFilterPopover(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleKlikModePeriode = (mode: FilterModeWaktu) => {
    if (openFilterPopover === mode) {
      setOpenFilterPopover(null);
    } else {
      setFilterMode(mode);
      setOpenFilterPopover(mode);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setLoggingIn(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailInput.trim(),
        password: passwordInput,
      });
      if (error) {
        setAuthError("Email atau kata sandi salah.");
      } else if (data.user?.email) {
        setUserEmail(data.user.email);
        setTab("ringkasan");
        setDisplayMenuOpen(false);
        setMenuOpen(false);
        setAccountMenuOpen(false);
        setShowAddUserModal(false);
        fetchSemua();
      }
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setMenuOpen(false);
    setAccountMenuOpen(false);
    setShowAddUserModal(false);
    setDisplayMenuOpen(false);
    setTab("ringkasan");
    setUserEmail(null);
  };

  const bukaModalTambahUser = () => {
    if (!isSuperAdmin) return;
    setAccountMenuOpen(false);
    setMenuOpen(false);
    setAddUserMsg(null);
    setNewUserName("");
    setNewUserEmail("");
    setNewUserPassword("");
    setNewUserConfirm("");
    setShowNewPwd(false);
    setShowAddUserModal(true);
  };

  const handleTambahUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setAddUserMsg(null);

    const emailBaru = newUserEmail.trim().toLowerCase();
    if (!emailBaru || !emailBaru.includes("@")) {
      setAddUserMsg({
        teks: "Masukkan alamat email yang valid.",
        tipe: "error",
      });
      return;
    }
    if (newUserPassword.length < 6) {
      setAddUserMsg({
        teks: "Kata sandi minimal 6 karakter.",
        tipe: "error",
      });
      return;
    }
    if (newUserPassword !== newUserConfirm) {
      setAddUserMsg({
        teks: "Konfirmasi kata sandi tidak cocok.",
        tipe: "error",
      });
      return;
    }

    setAddingUser(true);
    try {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      const signupOptions = newUserName.trim()
        ? { data: { full_name: newUserName.trim() } }
        : undefined;

      let resultData: {
        user: {
          identities?: unknown[];
        } | null;
        session: unknown;
      } | null = null;
      let resultError: { message: string } | null = null;

      if (supabaseUrl && supabaseAnonKey) {
        const isolatedClient = createClient(supabaseUrl, supabaseAnonKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        });
        const res = await isolatedClient.auth.signUp({
          email: emailBaru,
          password: newUserPassword,
          options: signupOptions,
        });
        resultData = res.data;
        resultError = res.error;
      } else {
        const { data: before } = await supabase.auth.getSession();
        const adminSession = before.session;
        const res = await supabase.auth.signUp({
          email: emailBaru,
          password: newUserPassword,
          options: signupOptions,
        });
        resultData = res.data;
        resultError = res.error;

        if (adminSession?.access_token && adminSession?.refresh_token) {
          const { data: after } = await supabase.auth.getSession();
          if (after.session?.user?.email !== adminSession.user?.email) {
            await supabase.auth.setSession({
              access_token: adminSession.access_token,
              refresh_token: adminSession.refresh_token,
            });
          }
        }
      }

      if (resultError) {
        const msg = resultError.message.toLowerCase();
        if (
          msg.includes("already registered") ||
          msg.includes("already exists")
        ) {
          setAddUserMsg({
            teks: "Email " + emailBaru + " sudah terdaftar.",
            tipe: "error",
          });
        } else if (
          msg.includes("signups not allowed") ||
          msg.includes("disabled")
        ) {
          setAddUserMsg({
            teks: "Pendaftaran user baru sedang dinonaktifkan di pengaturan Auth Supabase. Aktifkan di Authentication → Providers → Email atau tambahkan user langsung dari dashboard Supabase.",
            tipe: "error",
          });
        } else {
          setAddUserMsg({
            teks: "Gagal menambahkan user: " + resultError.message,
            tipe: "error",
          });
        }
        return;
      }

      if (
        resultData?.user &&
        Array.isArray(resultData.user.identities) &&
        resultData.user.identities.length === 0
      ) {
        setAddUserMsg({
          teks: "Email " + emailBaru + " sudah terdaftar sebelumnya.",
          tipe: "error",
        });
        return;
      }

      const perluVerifikasi = !resultData?.session;
      setNewUserName("");
      setNewUserEmail("");
      setNewUserPassword("");
      setNewUserConfirm("");
      setAddUserMsg({
        teks: perluVerifikasi
          ? "Akun " +
            emailBaru +
            " berhasil dibuat. Minta pengguna membuka email verifikasi terlebih dahulu sebelum login."
          : "Akun " +
            emailBaru +
            " berhasil dibuat dan siap digunakan untuk mengakses Dashboard Masjid.",
        tipe: "sukses",
      });
      tampilkanNotif("User baru " + emailBaru + " berhasil ditambahkan.");
    } catch {
      setAddUserMsg({
        teks: "Terjadi kesalahan saat menghubungi Supabase. Periksa koneksi internet Anda.",
        tipe: "error",
      });
    } finally {
      setAddingUser(false);
    }
  };

  const handleCariKota = async () => {
    if (!isSuperAdmin || !keywordKota.trim()) return;
    setMencariKota(true);
    try {
      const res = await cariLokasiKHGT(keywordKota);
      setHasilKota(res);
      if (res.length === 0) {
        tampilkanNotif("Lokasi tidak ditemukan. Coba kata kunci lain.", "error");
      }
    } finally {
      setMencariKota(false);
    }
  };

  const simpanPengaturan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setSavingSettings(true);
    try {
      const payload: PengaturanMasjidExt = {
        ...settings,
        teks_iqomah: (settings.teks_iqomah ?? "").trim() || DEFAULT_TEKS_IQOMAH,
        info_iqomah: (settings.info_iqomah ?? "").trim(),
      };
      const { error } = await supabase
        .from("pengaturan_masjid")
        .upsert(payload);
      if (error) {
        tampilkanNotif("Gagal menyimpan pengaturan: " + error.message, "error");
      } else {
        setSettings(payload);
        tampilkanNotif(
          "Pengaturan Masjid Asy-Syifa' & jadwal KHGT berhasil disimpan."
        );
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const simpanDefaultDurasi = async () => {
    if (!isSuperAdmin) return;
    const parsed = parseDurasiInput(defaultDurasiInput);
    if (!parsed.valid || parsed.nilai === null) {
      tampilkanNotif(
        "Durasi default global harus berupa angka bulat 1–3600 detik.",
        "error"
      );
      return;
    }
    setSavingDefaultDurasi(true);
    try {
      const { error } = await supabase
        .from("pengaturan_masjid")
        .update({ durasi_slide_detik: parsed.nilai })
        .eq("id", settings.id);
      if (error) {
        tampilkanNotif(
          "Gagal memperbarui durasi default: " + error.message,
          "error"
        );
        return;
      }
      setSettings((prev) => ({ ...prev, durasi_slide_detik: parsed.nilai! }));
      tampilkanNotif(
        "Durasi default global diperbarui menjadi " +
          formatDurasiRingkas(parsed.nilai) +
          "."
      );
    } finally {
      setSavingDefaultDurasi(false);
    }
  };

  const simpanDurasiItem = async (item: MediaDisplayExt) => {
    if (!isSuperAdmin) return;
    const key = String(item.id);
    const parsed = parseDurasiInput(draftDurasi[key] ?? "");
    if (!parsed.valid) {
      tampilkanNotif(
        'Durasi untuk "' +
          item.judul +
          '" harus berupa angka bulat 1–3600 detik (atau kosongkan untuk ikut default).',
        "error"
      );
      return;
    }
    setSavingDurasiId(item.id);
    try {
      const { error } = await supabase
        .from("media_display")
        .update({ durasi_detik: parsed.nilai })
        .eq("id", item.id);
      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes("durasi_detik") || msg.includes("column")) {
          tampilkanNotif(
            "Kolom durasi_detik belum ada di tabel media_display Supabase. Jalankan SQL ALTER TABLE terlebih dahulu.",
            "error"
          );
        } else {
          tampilkanNotif("Gagal menyimpan durasi slide: " + error.message, "error");
        }
        return;
      }
      setMediaList((prev) =>
        prev.map((m) =>
          m.id === item.id ? { ...m, durasi_detik: parsed.nilai } : m
        )
      );
      setDraftDurasi((prev) => ({
        ...prev,
        [key]: parsed.nilai === null ? "" : String(parsed.nilai),
      }));
      tampilkanNotif(
        'Durasi slide "' +
          item.judul +
          '" disimpan: ' +
          (parsed.nilai === null
            ? "ikut default global (" + formatDurasiRingkas(defaultSlideDetik) + ")"
            : formatDurasiRingkas(parsed.nilai)) +
          "."
      );
    } finally {
      setSavingDurasiId(null);
    }
  };

  const simpanSemuaDurasi = async () => {
    if (!isSuperAdmin || mediaList.length === 0) return;

    const daftarUpdate: { item: MediaDisplayExt; nilai: number | null }[] = [];
    for (const m of mediaList) {
      const savedStr =
        m.durasi_detik && Number(m.durasi_detik) > 0
          ? String(Math.round(Number(m.durasi_detik)))
          : "";
      const rawDraft = draftDurasi[String(m.id)] ?? savedStr;
      const parsed = parseDurasiInput(rawDraft);
      if (!parsed.valid) {
        tampilkanNotif(
          'Durasi tidak valid pada slide "' +
            m.judul +
            '". Gunakan angka bulat 1–3600 detik atau kosongkan.',
          "error"
        );
        return;
      }
      const normalized = parsed.nilai === null ? "" : String(parsed.nilai);
      if (normalized !== savedStr) {
        daftarUpdate.push({ item: m, nilai: parsed.nilai });
      }
    }

    if (daftarUpdate.length === 0) {
      tampilkanNotif("Tidak ada perubahan durasi untuk disimpan.");
      return;
    }

    setSavingAllDurasi(true);
    try {
      const results = await Promise.all(
        daftarUpdate.map(({ item, nilai }) =>
          supabase
            .from("media_display")
            .update({ durasi_detik: nilai })
            .eq("id", item.id)
        )
      );
      const adaError = results.find((r) => r.error);
      if (adaError?.error) {
        const msg = adaError.error.message.toLowerCase();
        if (msg.includes("durasi_detik") || msg.includes("column")) {
          tampilkanNotif(
            "Kolom durasi_detik belum ada di tabel media_display Supabase. Jalankan SQL ALTER TABLE terlebih dahulu.",
            "error"
          );
        } else {
          tampilkanNotif(
            "Gagal menyimpan beberapa durasi slide: " + adaError.error.message,
            "error"
          );
        }
        fetchSemua();
        return;
      }

      const mapBaru = new Map<string, number | null>();
      daftarUpdate.forEach(({ item, nilai }) => {
        mapBaru.set(String(item.id), nilai);
      });

      setMediaList((prev) =>
        prev.map((m) =>
          mapBaru.has(String(m.id))
            ? { ...m, durasi_detik: mapBaru.get(String(m.id)) ?? null }
            : m
        )
      );
      setDraftDurasi((prev) => {
        const next = { ...prev };
        mapBaru.forEach((nilai, key) => {
          next[key] = nilai === null ? "" : String(nilai);
        });
        return next;
      });
      tampilkanNotif(
        daftarUpdate.length +
          " pengaturan durasi slide berhasil disimpan & tersinkron ke layar TV."
      );
    } finally {
      setSavingAllDurasi(false);
    }
  };

  const resetSemuaDurasiKeDefault = async () => {
    if (!isSuperAdmin || mediaList.length === 0) return;
    const adaKustomAtauDraft =
      ringkasanDurasiSlide.jumlahKustom > 0 ||
      ringkasanDurasiSlide.jumlahBerubah > 0;
    if (!adaKustomAtauDraft) {
      tampilkanNotif("Semua slide sudah menggunakan durasi default global.");
      return;
    }
    if (
      !window.confirm(
        "Reset semua durasi slide foto/video ke default global (" +
          formatDurasiRingkas(defaultSlideDetik) +
          ")?"
      )
    ) {
      return;
    }

    setSavingAllDurasi(true);
    try {
      const { error } = await supabase
        .from("media_display")
        .update({ durasi_detik: null })
        .in(
          "id",
          mediaList.map((m) => m.id)
        );
      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes("durasi_detik") || msg.includes("column")) {
          tampilkanNotif(
            "Kolom durasi_detik belum ada di tabel media_display Supabase. Jalankan SQL ALTER TABLE terlebih dahulu.",
            "error"
          );
        } else {
          tampilkanNotif("Gagal mereset durasi slide: " + error.message, "error");
        }
        return;
      }

      setMediaList((prev) => prev.map((m) => ({ ...m, durasi_detik: null })));
      const cleared: Record<string, string> = {};
      mediaList.forEach((m) => {
        cleared[String(m.id)] = "";
      });
      setDraftDurasi(cleared);
      tampilkanNotif(
        "Semua slide telah dikembalikan ke durasi default global (" +
          formatDurasiRingkas(defaultSlideDetik) +
          ")."
      );
    } finally {
      setSavingAllDurasi(false);
    }
  };

  const tambahRunning = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !teksRun.trim()) return;
    setSavingRun(true);
    try {
      const urutanBaru =
        runningList.reduce(
          (max, item) => Math.max(max, Number(item.urutan) || 0),
          0
        ) + 1;
      const { error } = await supabase
        .from("running_text")
        .insert({ teks: teksRun.trim(), urutan: urutanBaru });
      if (error) {
        tampilkanNotif("Gagal menambah teks berjalan: " + error.message, "error");
      } else {
        setTeksRun("");
        fetchSemua();
        tampilkanNotif("Running text berhasil ditambahkan ke layar TV.");
      }
    } finally {
      setSavingRun(false);
    }
  };

  const simpanUrutanRunning = async (listBaru: RunningText[]) => {
    if (!isSuperAdmin) return;
    const listDenganUrutan = listBaru.map((item, idx) => ({
      ...item,
      urutan: idx + 1,
    }));
    setRunningList(listDenganUrutan);
    setReorderingRun(true);
    try {
      const results = await Promise.all(
        listDenganUrutan.map((item) =>
          supabase
            .from("running_text")
            .update({ urutan: item.urutan })
            .eq("id", item.id)
        )
      );
      const adaError = results.find((r) => r.error);
      if (adaError?.error) {
        tampilkanNotif(
          "Gagal menyimpan urutan running text: " + adaError.error.message,
          "error"
        );
        fetchSemua();
      } else {
        tampilkanNotif(
          "Urutan running text diperbarui & tersinkron ke layar TV."
        );
      }
    } finally {
      setReorderingRun(false);
    }
  };

  const geserRunningItem = (fromIdx: number, toIdx: number) => {
    if (
      !isSuperAdmin ||
      reorderingRun ||
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= runningList.length ||
      toIdx >= runningList.length
    ) {
      return;
    }
    const baru = [...runningList];
    const [dipindah] = baru.splice(fromIdx, 1);
    baru.splice(toIdx, 0, dipindah);
    simpanUrutanRunning(baru);
  };

  const handleRunningPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    idx: number
  ) => {
    if (!isSuperAdmin || reorderingRun || runningList.length <= 1) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    dragRunIndexRef.current = idx;
    dragOverRunIndexRef.current = idx;
    setDragRunIndex(idx);
    setDragOverRunIndex(idx);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // abaikan jika tidak didukung
    }
  };

  const handleRunningPointerMove = (
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (dragRunIndexRef.current === null) return;
    const y = e.clientY;
    let target = dragOverRunIndexRef.current ?? dragRunIndexRef.current;

    for (let i = 0; i < runningList.length; i++) {
      const el = runningRowRefs.current[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (i === 0 && y < rect.top) {
        target = 0;
        break;
      }
      if (y >= rect.top && y <= rect.bottom) {
        target = i;
        break;
      }
      if (i === runningList.length - 1 && y > rect.bottom) {
        target = runningList.length - 1;
      }
    }

    if (target !== dragOverRunIndexRef.current) {
      dragOverRunIndexRef.current = target;
      setDragOverRunIndex(target);
    }
  };

  const akhiriDragRunning = (
    e: React.PointerEvent<HTMLButtonElement>,
    batalkan: boolean
  ) => {
    const from = dragRunIndexRef.current;
    const to = dragOverRunIndexRef.current;
    dragRunIndexRef.current = null;
    dragOverRunIndexRef.current = null;
    setDragRunIndex(null);
    setDragOverRunIndex(null);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // abaikan jika tidak didukung
    }
    if (!batalkan && from !== null && to !== null && from !== to) {
      geserRunningItem(from, to);
    }
  };

  const tambahMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !judulMedia.trim()) return;
    if (tipeMedia === "gambar" && !filePoster) {
      tampilkanNotif("Silakan pilih file gambar terlebih dahulu.", "error");
      return;
    }

    const parsedDurasi = parseDurasiInput(durasiMediaBaru);
    if (!parsedDurasi.valid) {
      tampilkanNotif(
        "Durasi slide harus berupa angka bulat 1–3600 detik (atau kosongkan untuk ikut default).",
        "error"
      );
      return;
    }

    setUploading(true);

    try {
      let finalUrl = urlYoutube.trim();
      if (tipeMedia === "gambar" && filePoster) {
        const compressed = await kompresGambar(filePoster);
        const fileName = "poster_" + Date.now() + ".jpg";
        const { error: upErr } = await supabase.storage
          .from("media-masjid")
          .upload(fileName, compressed, { contentType: "image/jpeg" });

        if (upErr) throw upErr;
        const { data: pub } = supabase.storage
          .from("media-masjid")
          .getPublicUrl(fileName);
        finalUrl = pub.publicUrl;
      }

      if (!finalUrl) return;
      const { error: insErr } = await supabase.from("media_display").insert({
        judul: judulMedia.trim(),
        tipe: tipeMedia,
        url_media: finalUrl,
        durasi_detik: parsedDurasi.nilai,
      });
      if (insErr) {
        const msg = insErr.message.toLowerCase();
        if (msg.includes("durasi_detik") || msg.includes("column")) {
          tampilkanNotif(
            "Kolom durasi_detik belum ada di tabel media_display Supabase. Jalankan SQL ALTER TABLE terlebih dahulu.",
            "error"
          );
          return;
        }
        throw insErr;
      }

      setJudulMedia("");
      setUrlYoutube("");
      setDurasiMediaBaru("");
      setFilePoster(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      fetchSemua();
      tampilkanNotif("Media poster/video berhasil ditayangkan ke display.");
    } catch {
      tampilkanNotif(
        "Gagal mengunggah media. Periksa ukuran file atau bucket Supabase.",
        "error"
      );
    } finally {
      setUploading(false);
    }
  };

  const tambahKas = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !nominalKas || Number(nominalKas) <= 0) return;
    setSavingKas(true);
    try {
      const { error } = await supabase.from("transaksi_kas").insert({
        tanggal: tglKas,
        jenis: jenisKas,
        kategori: kategoriKas,
        nominal: Number(nominalKas),
        keterangan: ketKas.trim(),
      });
      if (error) {
        tampilkanNotif("Gagal menyimpan transaksi: " + error.message, "error");
        return;
      }

      setFilterJenis(jenisKas === "pemasukan" ? "pemasukan" : "pengeluaran");
      const tglParts = tglKas.split("-");
      if (tglParts.length === 3) {
        const y = Number(tglParts[0]);
        const m = Number(tglParts[1]);
        if (y >= 2000 && m >= 1 && m <= 12) {
          if (filterMode === "bulan") {
            setFilterTahun(y);
            setFilterBulan(m);
          } else if (filterMode === "tahun") {
            setFilterTahun(y);
          } else if (filterMode === "tanggal") {
            if (filterTglDari && tglKas < filterTglDari) setFilterTglDari(tglKas);
            if (filterTglSampai && tglKas > filterTglSampai)
              setFilterTglSampai(tglKas);
          }
        }
      }

      setNominalKas("");
      setKetKas("");
      fetchSemua();
      tampilkanNotif("Transaksi kas disimpan & grafik TV diperbarui.");
    } finally {
      setSavingKas(false);
    }
  };

  const hapusBaris = async (
    tabel: "transaksi_kas" | "media_display" | "running_text",
    id: string | number,
    label: string
  ) => {
    if (!isSuperAdmin) return;
    if (!window.confirm("Yakin ingin menghapus " + label + " ini?")) return;
    const { error } = await supabase.from(tabel).delete().eq("id", id);
    if (error) {
      tampilkanNotif("Gagal menghapus: " + error.message, "error");
    } else {
      fetchSemua();
      tampilkanNotif("Data " + label + " berhasil dihapus.");
    }
  };

  /* HALAMAN LOGIN */
  if (!userEmail) {
    return (
      <div className="relative min-h-screen flex flex-col overflow-x-clip">
        <div
          aria-hidden="true"
          className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: "url('/masjid4.jpeg')" }}
        />
        <div
          aria-hidden="true"
          className="fixed inset-0 z-0 bg-[#F0EFE0]/80 backdrop-blur-sm"
        />

        <div className="relative z-10 flex-1 flex items-center justify-center p-4 py-8">
          <form
            onSubmit={handleLogin}
            className="w-full max-w-md bg-white/85 backdrop-blur-md border border-[#8CC0EB] rounded-3xl p-5 sm:p-8 space-y-5 shadow-2xl"
          >
            <div className="flex flex-col items-center text-center">
              <img
                src="/logo-masjid.png"
                alt="Logo Masjid Asy-Syifa' Muhammadiyah Lamongan"
                className="h-14 sm:h-16 max-w-full w-auto object-contain mix-blend-multiply mb-3"
              />
              <h1
                className="text-[1.4rem] sm:text-[1.6rem] font-extrabold tracking-[-0.02em] leading-[1.2] text-[#0B2545]"
                style={FONT_DISPLAY_STYLE}
              >
                Panel Administrator
              </h1>
              <p className="text-[13px] sm:text-sm font-normal leading-[1.55] text-[#334E68] mt-1.5 max-w-sm">
                Masuk dengan akun Takmir untuk mengakses Dashboard Masjid Asy-Syifa&apos; Lamongan.
              </p>
            </div>

            {authError && (
              <div className="flex items-center gap-2 bg-[#FFF7ED] border border-[#FED7AA] text-[#C2410C] text-xs sm:text-[13px] p-3 rounded-xl font-medium leading-[1.45]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className={LABEL_CLASS}>Email Takmir / Admin</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#4688BD] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    required
                    placeholder="nama@email.com"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    className={INPUT_CLASS + " pl-10"}
                  />
                </div>
              </div>
              <div>
                <label className={LABEL_CLASS}>Kata Sandi</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#4688BD] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="password"
                    required
                    placeholder="••••••••"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    className={INPUT_CLASS + " pl-10"}
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loggingIn}
              className={
                "w-full bg-gradient-to-r from-[#4D92C6] via-[#3A7CB8] to-[#235F92] hover:brightness-105 disabled:opacity-70 text-white py-3.5 rounded-xl shadow-lg transition cursor-pointer " +
                BTN_PRIMARY_TEXT_CLASS
              }
            >
              {loggingIn ? "Memeriksa akun..." : "Masuk Dashboard Admin"}
            </button>
          </form>
        </div>

        {/* FOOTER (HANYA DI BAGIAN PALING BAWAH HALAMAN) */}
        <footer className="relative z-10 w-full mt-auto pt-4">
          <div
            aria-hidden="true"
            className="absolute inset-0 backdrop-blur-sm pointer-events-none"
            style={FOOTER_GRADIENT_STYLE}
          />
          <div className="relative w-full px-4 sm:px-6 lg:px-8 py-3.5 text-center">
            <p className={FOOTER_TEXT_CLASS}>
              ©2026 Masjid Asy-Syifa Muhammadiyah Lamongan. All right reserved.
            </p>
          </div>
        </footer>
      </div>
    );
  }

  /* KONFIGURASI STRUKTUR MENU SIDEBAR */
  const subMenuDisplay: {
    id: AdminTab;
    label: string;
    deskripsi: string;
    icon: React.ComponentType<{ className?: string }>;
    count: number | null;
  }[] = [
    {
      id: "pengaturan",
      label: "Identitas & KHGT",
      deskripsi: "Profil masjid, koordinat & iqomah",
      icon: Settings,
      count: null,
    },
    {
      id: "media",
      label: "Poster & Video",
      deskripsi: "Flyer gambar & tautan YouTube",
      icon: ImageIcon,
      count: mediaList.length,
    },
    {
      id: "durasi_slide",
      label: "Durasi Tiap Slide",
      deskripsi: "Atur waktu tampil per foto/video",
      icon: Timer,
      count: mediaList.length,
    },
    {
      id: "running",
      label: "Running Text",
      deskripsi: "Teks berjalan footer layar TV",
      icon: ScrollText,
      count: runningList.length,
    },
  ];

  const isDisplaySubActive =
    activeTab === "pengaturan" ||
    activeTab === "media" ||
    activeTab === "durasi_slide" ||
    activeTab === "running";

  const labelSubHeader = (() => {
    if (activeTab === "ringkasan") return "Dashboard Masjid";
    if (activeTab === "kas") return "Keuangan & Grafik Kas";
    if (activeTab === "pengaturan")
      return "Pengaturan Display Masjid • Identitas & KHGT";
    if (activeTab === "media")
      return "Pengaturan Display Masjid • Poster & Video";
    if (activeTab === "durasi_slide")
      return "Pengaturan Display Masjid • Durasi Tiap Slide";
    return "Pengaturan Display Masjid • Running Text";
  })();

  const previewTeksIqomah =
    (settings.teks_iqomah ?? "").trim() || DEFAULT_TEKS_IQOMAH;
  const previewInfoIqomah = (settings.info_iqomah ?? "").trim();

  /* HALAMAN UTAMA ADMIN */
  return (
    <div className="relative min-h-screen w-full flex flex-col text-[#0B2545] overflow-x-clip">
      {/* Latar Belakang Serasi dengan Layar Display */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/masjid4.jpeg')" }}
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-[#F0EFE0]/85 backdrop-blur-sm"
      />

      {/* HEADER — DYNAMIC FROSTED GLASS / STICKY GLASSMORPHISM NAVBAR */}
      <header
        className={
          "fixed top-0 inset-x-0 z-40 " +
          (isScrolled ? "pointer-events-auto" : "pointer-events-none")
        }
      >
        <div
          aria-hidden="true"
          className={
            "absolute inset-x-0 top-0 -bottom-6 sm:-bottom-8 pointer-events-none transition-opacity duration-300 ease-out " +
            (isScrolled ? "opacity-0" : "opacity-100")
          }
          style={HEADER_TOP_STYLE}
        />
        <div
          aria-hidden="true"
          className={
            "absolute inset-0 border-b border-white/50 shadow-[0_8px_30px_rgba(11,37,69,0.12)] pointer-events-none transition-opacity duration-300 ease-out " +
            (isScrolled ? "opacity-100" : "opacity-0")
          }
          style={HEADER_SCROLLED_STYLE}
        />

        <div className="relative w-full px-3 sm:px-6 lg:px-8 pt-2.5 sm:pt-3 pb-2.5 sm:pb-3 flex items-center justify-between gap-2 sm:gap-3 pointer-events-auto">
          <div className="flex items-center gap-1.5 sm:gap-2.5 flex-1 min-w-0">
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                aria-label="Buka menu navigasi"
                aria-expanded={menuOpen}
                className="group w-10 h-10 -ml-1 rounded-full text-[#0B2545] hover:bg-[#0B2545]/8 active:bg-[#0B2545]/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E94]/40 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  className="w-6 h-6"
                >
                  <line x1="3.5" y1="6.5" x2="20.5" y2="6.5" />
                  <line
                    x1="3.5"
                    y1="12"
                    x2="16.5"
                    y2="12"
                    className="transition-all duration-200 group-hover:translate-x-[1.5px]"
                  />
                  <line x1="3.5" y1="17.5" x2="20.5" y2="17.5" />
                </svg>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isSuperAdmin) pilihMenu("ringkasan");
              }}
              title={
                isSuperAdmin
                  ? "Kembali ke Dashboard Masjid"
                  : "Dashboard Masjid"
              }
              className={
                "flex items-center gap-3 min-w-0 text-left " +
                (isSuperAdmin ? "cursor-pointer" : "cursor-default")
              }
            >
              <img
                src="/logo-masjid.png"
                alt="Logo Masjid Asy-Syifa' Muhammadiyah Lamongan"
                className="h-8 sm:h-11 lg:h-12 max-w-full w-auto object-contain object-left mix-blend-multiply shrink-0"
              />
              <div className="hidden md:block h-8 w-px bg-[#0B2545]/20 shrink-0" />
              <div className="hidden md:block min-w-0">
                <div
                  className="text-sm lg:text-[15px] font-bold tracking-[-0.01em] text-[#0B2545] leading-tight"
                  style={FONT_DISPLAY_STYLE}
                >
                  {isSuperAdmin ? "Panel Administrator" : "Dashboard Masjid"}
                </div>
                <div className="text-[11.5px] lg:text-xs font-medium text-[#103766] leading-tight mt-0.5 truncate">
                  {isSuperAdmin ? labelSubHeader : userEmail}
                </div>
              </div>
            </button>
          </div>

          <div ref={accountMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setAccountMenuOpen((prev) => !prev)}
              aria-label="Buka menu akun"
              aria-expanded={accountMenuOpen}
              aria-haspopup="menu"
              title="Menu Akun"
              className={
                "w-10 h-10 rounded-full text-[#0B2545] flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E94]/40 " +
                (accountMenuOpen
                  ? "bg-[#0B2545]/12"
                  : "hover:bg-[#0B2545]/8 active:bg-[#0B2545]/12")
              }
            >
              <svg
                viewBox="0 0 16 16"
                fill="currentColor"
                aria-hidden="true"
                className={
                  "w-4 h-4 transition-transform duration-200 " +
                  (accountMenuOpen ? "rotate-180" : "")
                }
              >
                <path d="M2.5 5.15a.75.75 0 0 1 .65-.37h9.7a.75.75 0 0 1 .61 1.19l-4.85 6.75a.75.75 0 0 1-1.22 0L2.54 5.97a.75.75 0 0 1-.04-.82Z" />
              </svg>
            </button>

            {accountMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-2 w-64 bg-[#FDFCF7] border border-[#8CC0EB] rounded-2xl shadow-2xl overflow-hidden z-50"
              >
                <div className="px-4 py-3 bg-[#E6F1FA] border-b border-[#CFE2F3]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-[#D0E4F5] text-[#1B5E94] flex items-center justify-center shrink-0">
                      {isSuperAdmin ? (
                        <ShieldCheck className="w-4 h-4" />
                      ) : (
                        <User className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold leading-snug text-[#0B2545] truncate">
                        {userEmail}
                      </div>
                      <div className="text-[11px] font-medium leading-tight text-[#1B5E94]">
                        {isSuperAdmin ? "Admin Utama" : "Akses Dashboard"}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-1.5 space-y-1 bg-[#FDFCF7]">
                  {isSuperAdmin && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={bukaModalTambahUser}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-[13.5px] font-semibold leading-none text-[#0B2545] hover:bg-[#E6F1FA] transition cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4 text-[#1B5E94] shrink-0" />
                      <span>Tambah User</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-[13.5px] font-semibold leading-none text-[#C2410C] hover:bg-[#FFF7ED] transition cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 text-[#D85F2A] shrink-0" />
                    <span>Logout</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* BACKDROP & DRAWER MENU BURGER (KHUSUS adminmasjid@rsml.com) */}
      {isSuperAdmin && (
        <>
          <div
            aria-hidden={!menuOpen}
            onClick={() => setMenuOpen(false)}
            className={
              "fixed inset-0 z-50 bg-[#0B2545]/35 backdrop-blur-[2px] transition-opacity duration-200 " +
              (menuOpen
                ? "opacity-100 pointer-events-auto"
                : "opacity-0 pointer-events-none")
            }
          />

          <aside
            aria-label="Menu Navigasi Admin"
            aria-hidden={!menuOpen}
            className={
              "fixed inset-y-0 left-0 z-[60] w-[18.5rem] sm:w-80 max-w-[85vw] bg-[#F8F7EE]/95 backdrop-blur-xl border-r border-[#8CC0EB] shadow-2xl flex flex-col transition-transform duration-300 ease-out " +
              (menuOpen
                ? "translate-x-0 pointer-events-auto"
                : "-translate-x-full pointer-events-none")
            }
          >
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              tabIndex={menuOpen ? 0 : -1}
              aria-label="Sembunyikan menu navigasi"
              title="Sembunyikan menu"
              className={
                "absolute -right-8 top-1/2 -translate-y-1/2 w-8 h-16 rounded-r-2xl bg-[#F8F7EE]/95 backdrop-blur-xl border border-l-0 border-[#8CC0EB] shadow-[6px_0_20px_rgba(11,37,69,0.16)] text-[#1B5E94] hover:text-[#0B2545] hover:bg-white flex items-center justify-center transition-all duration-200 cursor-pointer " +
                (menuOpen
                  ? "opacity-100 pointer-events-auto"
                  : "opacity-0 pointer-events-none")
              }
            >
              <ChevronLeft className="w-5 h-5" strokeWidth={2.5} />
            </button>

            <div className="bg-gradient-to-b from-[#8CC0EB]/80 via-[#8CC0EB]/35 to-transparent px-4 sm:px-5 pt-4 pb-4 flex items-center border-b border-[#8CC0EB]/40">
              <img
                src="/logo-masjid.png"
                alt="Logo Masjid Asy-Syifa'"
                className="h-10 sm:h-11 max-w-full w-auto object-contain object-left mix-blend-multiply"
              />
            </div>

            <nav className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {/* 1. Dashboard Masjid */}
              <button
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                onClick={() => pilihMenu("ringkasan")}
                className={
                  "w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-left transition cursor-pointer " +
                  (activeTab === "ringkasan"
                    ? "bg-gradient-to-r from-[#4D92C6] via-[#3A7CB8] to-[#235F92] text-white shadow-md"
                    : "text-[#0B2545] hover:bg-[#8CC0EB]/25")
                }
              >
                <div
                  className={
                    "w-9 h-9 rounded-lg flex items-center justify-center shrink-0 " +
                    (activeTab === "ringkasan"
                      ? "bg-white/20 text-white"
                      : "bg-[#4688BD]/15 text-[#1B5E94]")
                  }
                >
                  <LayoutDashboard className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[13.5px] font-bold tracking-[-0.005em] leading-tight truncate">
                    Dashboard Masjid
                  </div>
                  <div
                    className={
                      "text-[11px] font-normal leading-[1.35] truncate mt-0.5 " +
                      (activeTab === "ringkasan"
                        ? "text-white/85"
                        : "text-[#334E68]")
                    }
                  >
                    Saldo, grafik &amp; rincian kategori
                  </div>
                </div>
              </button>

              {/* 2. Keuangan & Grafik Kas */}
              <button
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                onClick={() => pilihMenu("kas")}
                className={
                  "w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-left transition cursor-pointer " +
                  (activeTab === "kas"
                    ? "bg-gradient-to-r from-[#4D92C6] via-[#3A7CB8] to-[#235F92] text-white shadow-md"
                    : "text-[#0B2545] hover:bg-[#8CC0EB]/25")
                }
              >
                <div
                  className={
                    "w-9 h-9 rounded-lg flex items-center justify-center shrink-0 " +
                    (activeTab === "kas"
                      ? "bg-white/20 text-white"
                      : "bg-[#4688BD]/15 text-[#1B5E94]")
                  }
                >
                  <Wallet className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[13.5px] font-bold tracking-[-0.005em] leading-tight truncate">
                    Keuangan &amp; Grafik Kas
                  </div>
                  <div
                    className={
                      "text-[11px] font-normal leading-[1.35] truncate mt-0.5 " +
                      (activeTab === "kas" ? "text-white/85" : "text-[#334E68]")
                    }
                  >
                    Catat &amp; kelola riwayat transaksi
                  </div>
                </div>
                <span
                  className={
                    "px-2 py-1 rounded-full text-[11px] font-bold leading-none tabular-nums shrink-0 " +
                    (activeTab === "kas"
                      ? "bg-white/25 text-white"
                      : "bg-[#4688BD]/15 text-[#1B5E94]")
                  }
                >
                  {kasList.length}
                </span>
              </button>

              {/* 3. Pengaturan Display Masjid (Akordion Sub-Menu) */}
              <div className="space-y-1">
                <button
                  type="button"
                  tabIndex={menuOpen ? 0 : -1}
                  aria-expanded={displayMenuOpen}
                  onClick={() => setDisplayMenuOpen((prev) => !prev)}
                  className={
                    "w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-left transition cursor-pointer " +
                    (isDisplaySubActive
                      ? "bg-[#8CC0EB]/30 text-[#0B2545] ring-1 ring-inset ring-[#4688BD]/40"
                      : "text-[#0B2545] hover:bg-[#8CC0EB]/25")
                  }
                >
                  <div
                    className={
                      "w-9 h-9 rounded-lg flex items-center justify-center shrink-0 " +
                      (isDisplaySubActive
                        ? "bg-[#1B5E94] text-white"
                        : "bg-[#4688BD]/15 text-[#1B5E94]")
                    }
                  >
                    <Tv className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13.5px] font-bold tracking-[-0.005em] leading-tight truncate">
                      Pengaturan Display Masjid
                    </div>
                    <div className="text-[11px] font-normal leading-[1.35] text-[#334E68] truncate mt-0.5">
                      Identitas, media, durasi &amp; teks
                    </div>
                  </div>
                  <ChevronDown
                    className={
                      "w-4 h-4 text-[#1B5E94] shrink-0 transition-transform duration-200 " +
                      (displayMenuOpen ? "rotate-180" : "")
                    }
                  />
                </button>

                <div
                  className={
                    "grid transition-[grid-template-rows,opacity] duration-200 ease-out " +
                    (displayMenuOpen
                      ? "grid-rows-[1fr] opacity-100"
                      : "grid-rows-[0fr] opacity-0")
                  }
                >
                  <div className="overflow-hidden">
                    <div className="ml-6 pl-2.5 pt-1 pb-1 border-l-2 border-[#8CC0EB]/70 space-y-1">
                      {subMenuDisplay.map((sub) => {
                        const SubIcon = sub.icon;
                        const subAktif = activeTab === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            tabIndex={menuOpen && displayMenuOpen ? 0 : -1}
                            onClick={() => pilihMenu(sub.id)}
                            className={
                              "w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition cursor-pointer " +
                              (subAktif
                                ? "bg-gradient-to-r from-[#4D92C6] via-[#3A7CB8] to-[#235F92] text-white shadow-md"
                                : "text-[#0B2545] hover:bg-[#8CC0EB]/25")
                            }
                          >
                            <div
                              className={
                                "w-8 h-8 rounded-lg flex items-center justify-center shrink-0 " +
                                (subAktif
                                  ? "bg-white/20 text-white"
                                  : "bg-[#4688BD]/15 text-[#1B5E94]")
                              }
                            >
                              <SubIcon className="w-4 h-4" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-[13px] font-semibold leading-tight truncate">
                                {sub.label}
                              </div>
                              <div
                                className={
                                  "text-[11px] font-normal leading-[1.35] truncate mt-0.5 " +
                                  (subAktif
                                    ? "text-white/85"
                                    : "text-[#334E68]")
                                }
                              >
                                {sub.deskripsi}
                              </div>
                            </div>
                            {sub.count !== null && (
                              <span
                                className={
                                  "px-2 py-1 rounded-full text-[11px] font-bold leading-none tabular-nums shrink-0 " +
                                  (subAktif
                                    ? "bg-white/25 text-white"
                                    : "bg-[#4688BD]/15 text-[#1B5E94]")
                                }
                              >
                                {sub.count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </nav>

            <div className="p-3 border-t border-[#8CC0EB]/40 space-y-2 bg-white/45">
              <a
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                tabIndex={menuOpen ? 0 : -1}
                className="w-full inline-flex items-center justify-center gap-2 bg-[#1B5E94] hover:bg-[#144770] text-white py-2.5 px-4 rounded-xl text-xs font-bold leading-none tracking-[0.01em] shadow-sm transition"
              >
                <Tv className="w-4 h-4" /> Buka Layar Display
              </a>
              <button
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                onClick={handleLogout}
                className="w-full inline-flex items-center justify-center gap-2 bg-white/90 hover:bg-[#FFF7ED] hover:text-[#C2410C] hover:border-[#FED7AA] border border-[#8CC0EB] text-[#0B2545] py-2.5 px-4 rounded-xl text-xs font-semibold leading-none transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" /> Keluar Akun
              </button>
            </div>
          </aside>
        </>
      )}

      {/* MODAL TAMBAH USER (KHUSUS adminmasjid@rsml.com) */}
      {isSuperAdmin && showAddUserModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-tambah-user-title"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
        >
          <div
            aria-hidden="true"
            onClick={() => setShowAddUserModal(false)}
            className="absolute inset-0 bg-[#0B2545]/45 backdrop-blur-xs"
          />

          <form
            onSubmit={handleTambahUser}
            className="relative z-10 w-full max-w-md bg-[#FDFCF7]/98 backdrop-blur-xl border border-[#8CC0EB] rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#0B2545]/10">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#1B5E94]/15 text-[#1B5E94] flex items-center justify-center shrink-0">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="modal-tambah-user-title"
                    className={SECTION_TITLE_CLASS}
                    style={FONT_DISPLAY_STYLE}
                  >
                    Tambah User Baru
                  </h2>
                  <p className={CARD_SUBTITLE_CLASS + " mt-0.5"}>
                    User baru hanya dapat melihat halaman Dashboard Masjid.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddUserModal(false)}
                aria-label="Tutup modal tambah user"
                className="p-1.5 rounded-lg text-[#334E68] hover:bg-[#0B2545]/8 transition cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {addUserMsg && (
              <div
                className={
                  "flex items-start gap-2 text-xs sm:text-[13px] p-3 rounded-xl font-medium leading-[1.45] border " +
                  (addUserMsg.tipe === "sukses"
                    ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]"
                    : "bg-[#FFF7ED] border-[#FED7AA] text-[#C2410C]")
                }
              >
                {addUserMsg.tipe === "sukses" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#EA580C]" />
                )}
                <span>{addUserMsg.teks}</span>
              </div>
            )}

            <div className="space-y-3.5">
              <div>
                <label className={LABEL_CLASS}>Nama Lengkap (Opsional)</label>
                <input
                  type="text"
                  placeholder="Contoh: Ahmad Takmir"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className={LABEL_CLASS}>Email User Baru</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#4688BD] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    required
                    placeholder="user@rsml.com"
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    className={INPUT_CLASS + " pl-10"}
                  />
                </div>
              </div>

              <div>
                <label className={LABEL_CLASS}>
                  Kata Sandi (Min. 6 Karakter)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#4688BD] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showNewPwd ? "text" : "password"}
                    required
                    minLength={6}
                    placeholder="Minimal 6 karakter"
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    className={INPUT_CLASS + " pl-10 pr-10"}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPwd((prev) => !prev)}
                    aria-label={
                      showNewPwd
                        ? "Sembunyikan kata sandi"
                        : "Lihat kata sandi"
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#4688BD] hover:bg-[#8CC0EB]/20 cursor-pointer"
                  >
                    {showNewPwd ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className={LABEL_CLASS}>Konfirmasi Kata Sandi</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#4688BD] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showNewPwd ? "text" : "password"}
                    required
                    minLength={6}
                    placeholder="Ulangi kata sandi"
                    value={newUserConfirm}
                    onChange={(e) => setNewUserConfirm(e.target.value)}
                    className={INPUT_CLASS + " pl-10"}
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddUserModal(false)}
                className="px-4 py-2.5 rounded-xl bg-white border border-[#8CC0EB] text-[#0B2545] hover:bg-[#F0EFE0] text-[13px] sm:text-sm font-semibold leading-none transition cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="submit"
                disabled={addingUser}
                className={
                  "px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#4D92C6] via-[#3A7CB8] to-[#235F92] hover:brightness-105 disabled:opacity-70 text-white inline-flex items-center gap-1.5 shadow-md transition cursor-pointer " +
                  BTN_PRIMARY_TEXT_CLASS
                }
              >
                <UserPlus className="w-4 h-4" />
                {addingUser ? "Menambahkan..." : "Buat Akun User"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TOAST NOTIFIKASI MENGAMBANG */}
      {notif && (
        <div
          className={
            "fixed top-[4.25rem] sm:top-20 left-3 right-3 sm:left-auto sm:right-6 lg:right-8 sm:max-w-md z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl text-xs sm:text-[13px] font-semibold leading-[1.45] shadow-xl border backdrop-blur-md " +
            (notif.tipe === "sukses"
              ? "bg-[#ECFDF5]/95 border-[#A7F3D0] text-[#047857]"
              : "bg-[#FFF7ED]/95 border-[#FED7AA] text-[#C2410C]")
          }
        >
          {notif.tipe === "sukses" ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 text-[#059669]" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 text-[#EA580C]" />
          )}
          <span className="break-words min-w-0">{notif.teks}</span>
        </div>
      )}

      {/* KONTEN UTAMA FULL WIDTH */}
      <main className="relative z-20 flex-1 w-full px-3 sm:px-6 lg:px-8 pt-20 sm:pt-24 lg:pt-28 pb-10 sm:pb-12 space-y-4 sm:space-y-5">
        {/* HALAMAN 1: DASHBOARD MASJID */}
        {activeTab === "ringkasan" && (
          <section className="space-y-4 sm:space-y-5">
            <div className="space-y-1">
              <h1 className={PAGE_TITLE_CLASS} style={FONT_DISPLAY_STYLE}>
                Dashboard Masjid
              </h1>
              <p className={PAGE_SUBTITLE_CLASS}>
                {isSuperAdmin
                  ? (tanggalHariIniText || "Laporan saldo kas terkini") +
                    " — gunakan tombol menu (☰) di kiri atas untuk mengelola data."
                  : (tanggalHariIniText || "Laporan saldo kas terkini") +
                    " — tampilan informasi saldo & arus kas Masjid Asy-Syifa'."}
              </p>
            </div>

            <div className="relative overflow-hidden bg-gradient-to-br from-[#4D92C6] via-[#3A7CB8] to-[#235F92] border border-white/40 rounded-2xl sm:rounded-3xl p-5 sm:p-7 lg:p-8 text-white shadow-xl">
              <div
                aria-hidden="true"
                className="absolute -right-12 -top-12 w-44 h-44 rounded-full bg-white/10 pointer-events-none"
              />
              <div
                aria-hidden="true"
                className="absolute right-10 -bottom-16 w-36 h-36 rounded-full bg-white/10 pointer-events-none"
              />
              <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-5">
                <div className="min-w-0 flex-1">
                  <div
                    className={
                      "inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/15 text-white/95 " +
                      KPI_LABEL_CLASS
                    }
                  >
                    <Landmark className="w-3.5 h-3.5 shrink-0" />
                    Saldo Kas Masjid
                  </div>
                  <div
                    className={
                      KPI_HERO_VALUE_CLASS + " mt-3 break-words drop-shadow-sm"
                    }
                    style={FONT_DISPLAY_STYLE}
                  >
                    {formatRupiah(ringkasanKas.saldoAkhir)}
                  </div>
                  <p className="text-xs sm:text-[13px] font-normal leading-[1.5] text-white/85 mt-2">
                    Akumulasi dari {kasList.length} transaksi tercatat (Total Pemasukan − Total Pengeluaran)
                  </p>
                </div>
                <div className="hidden sm:flex w-14 h-14 lg:w-16 lg:h-16 rounded-2xl bg-white/15 border border-white/25 items-center justify-center shrink-0">
                  <Landmark className="w-7 h-7 lg:w-8 lg:h-8 text-white" />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
              <div className="bg-white/85 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-7 shadow-lg flex items-center justify-between gap-3 sm:gap-4">
                <div className="min-w-0 flex-1">
                  <div className={KPI_LABEL_CLASS + " text-[#19876A]"}>
                    Total Pemasukan
                  </div>
                  <div
                    className={KPI_VALUE_CLASS + " mt-2 break-words"}
                    style={FONT_DISPLAY_STYLE}
                  >
                    {formatRupiah(ringkasanKas.totalMasuk)}
                  </div>
                  <p className={META_TEXT_CLASS + " mt-1.5 tabular-nums"}>
                    {ringkasanKas.jumlahMasuk} transaksi pemasukan
                  </p>
                </div>
                <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center shrink-0">
                  <TrendingUp className="w-5 h-5 sm:w-7 sm:h-7 text-[#19876A]" />
                </div>
              </div>

              <div className="bg-white/85 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-7 shadow-lg flex items-center justify-between gap-3 sm:gap-4">
                <div className="min-w-0 flex-1">
                  <div className={KPI_LABEL_CLASS + " text-[#D85F2A]"}>
                    Total Pengeluaran
                  </div>
                  <div
                    className={KPI_VALUE_CLASS + " mt-2 break-words"}
                    style={FONT_DISPLAY_STYLE}
                  >
                    {formatRupiah(ringkasanKas.totalKeluar)}
                  </div>
                  <p className={META_TEXT_CLASS + " mt-1.5 tabular-nums"}>
                    {ringkasanKas.jumlahKeluar} transaksi pengeluaran
                  </p>
                </div>
                <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center shrink-0">
                  <TrendingDown className="w-5 h-5 sm:w-7 sm:h-7 text-[#D85F2A]" />
                </div>
              </div>
            </div>

            <div className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-4 sm:p-5 shadow-md space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className={KPI_LABEL_CLASS + " text-[#0B2545]"}>
                  Proporsi Arus Kas
                </span>
                <span className={META_TEXT_CLASS + " tabular-nums"}>
                  {kasList.length} transaksi
                </span>
              </div>
              <div className="w-full h-3 sm:h-3.5 rounded-full bg-slate-200/80 overflow-hidden flex">
                {ringkasanKas.persenMasuk > 0 && (
                  <div
                    className="h-full bg-[#19876A] transition-all duration-500"
                    style={{ width: ringkasanKas.persenMasuk + "%" }}
                  />
                )}
                {ringkasanKas.persenKeluar > 0 && (
                  <div
                    className="h-full bg-[#D85F2A] transition-all duration-500"
                    style={{ width: ringkasanKas.persenKeluar + "%" }}
                  />
                )}
              </div>
              <div className="flex items-center justify-between gap-2 text-xs font-bold leading-none tabular-nums">
                <span className="text-[#19876A]">
                  Pemasukan: {ringkasanKas.persenMasuk}%
                </span>
                <span className="text-[#D85F2A]">
                  Pengeluaran: {ringkasanKas.persenKeluar}%
                </span>
              </div>
            </div>

            <KasChart transaksi={kasList} />
          </section>
        )}

        {/* HALAMAN 2: KEUANGAN & GRAFIK KAS */}
        {isSuperAdmin && activeTab === "kas" && (
          <div className="space-y-4 sm:space-y-5">
            <div className="space-y-1">
              <h1 className={PAGE_TITLE_CLASS} style={FONT_DISPLAY_STYLE}>
                Keuangan &amp; Grafik Kas
              </h1>
              <p className={PAGE_SUBTITLE_CLASS}>
                Tambahkan atau hapus transaksi pemasukan dan pengeluaran masjid. Perubahan langsung tersinkron ke layar TV.
              </p>
            </div>

            <form
              onSubmit={tambahKas}
              className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-4 sm:p-6 shadow-md space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#0B2545]/10">
                <h2 className={SECTION_TITLE_CLASS} style={FONT_DISPLAY_STYLE}>
                  Catat Transaksi Kas Baru
                </h2>
                <span className="text-[11px] sm:text-xs font-medium text-[#1B5E94]">
                  Sinkron otomatis ke grafik &amp; display TV
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label className={LABEL_CLASS}>Tanggal</label>
                  <input
                    type="date"
                    required
                    value={tglKas}
                    onChange={(e) => setTglKas(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Jenis Transaksi</label>
                  <select
                    value={jenisKas}
                    onChange={(e) => {
                      const jenisBaru = e.target.value as
                        | "pemasukan"
                        | "debet";
                      setJenisKas(jenisBaru);
                      setKategoriKas(
                        jenisBaru === "pemasukan"
                          ? KATEGORI_PEMASUKAN[0]
                          : KATEGORI_PENGELUARAN[0]
                      );
                    }}
                    className={INPUT_CLASS}
                  >
                    <option value="pemasukan">Pemasukan (+)</option>
                    <option value="debet">Pengeluaran / Debet (-)</option>
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Kategori</label>
                  <select
                    value={kategoriKas}
                    onChange={(e) => setKategoriKas(e.target.value)}
                    className={INPUT_CLASS}
                  >
                    {opsiKategori.map((kat) => (
                      <option key={kat} value={kat}>
                        {kat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Nominal (Rp)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    placeholder="500000"
                    value={nominalKas}
                    onChange={(e) => setNominalKas(e.target.value)}
                    className={INPUT_CLASS + " font-semibold tabular-nums"}
                  />
                  {Number(nominalKas) > 0 && (
                    <span className="block text-[11.5px] font-semibold text-[#1B5E94] mt-1 tabular-nums">
                      {formatRupiah(Number(nominalKas))}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
                <div className="md:col-span-9">
                  <label className={LABEL_CLASS}>Uraian / Keterangan</label>
                  <input
                    type="text"
                    placeholder={
                      jenisKas === "pemasukan"
                        ? "Contoh: Infak Kotak Jumat Pekan ke-3"
                        : "Contoh: Kajian Rutin & Konsumsi / Tagihan Listrik & Air"
                    }
                    value={ketKas}
                    onChange={(e) => setKetKas(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="md:col-span-3">
                  <button
                    type="submit"
                    disabled={savingKas}
                    className={
                      "w-full bg-gradient-to-r from-[#4D92C6] via-[#3A7CB8] to-[#235F92] hover:brightness-105 disabled:opacity-70 text-white py-3 px-4 rounded-xl inline-flex items-center justify-center gap-1.5 shadow-md transition cursor-pointer " +
                      BTN_PRIMARY_TEXT_CLASS
                    }
                  >
                    <Plus className="w-4 h-4" />
                    {savingKas ? "Menyimpan..." : "Simpan Transaksi"}
                  </button>
                </div>
              </div>
            </form>

            <div className="relative bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl shadow-md">
              <div className="px-4 sm:px-5 py-3.5 rounded-t-2xl border-b border-[#0B2545]/10 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className={CARD_TITLE_CLASS} style={FONT_DISPLAY_STYLE}>
                    Riwayat Transaksi Kas
                  </h3>
                  <p className={CARD_SUBTITLE_CLASS + " mt-0.5"}>
                    Menampilkan{" "}
                    <strong className="font-bold text-[#0B2545]">
                      {filterJenis === "pemasukan" ? "Pemasukan" : "Pengeluaran"}
                    </strong>{" "}
                    • {labelPeriodeAktif}
                  </p>
                </div>
                <span className="px-2.5 py-1.5 rounded-full bg-[#4688BD]/15 text-[#1B5E94] text-[11px] sm:text-xs font-bold leading-none tabular-nums shrink-0">
                  {kasTerfilter.length} transaksi
                </span>
              </div>

              <div className="px-4 sm:px-5 py-3.5 bg-[#F0EFE0]/65 border-b border-[#0B2545]/10">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4">
                  <div className="space-y-1.5 shrink-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.07em] leading-none text-[#1E3A5F]">
                      <Filter className="w-3.5 h-3.5 text-[#1B5E94]" />
                      Jenis Riwayat
                    </div>
                    <div className="inline-flex w-full sm:w-auto p-1 rounded-xl bg-white/85 border border-[#8CC0EB]/80 gap-1">
                      <button
                        type="button"
                        onClick={() => setFilterJenis("pemasukan")}
                        className={
                          "flex-1 sm:flex-none px-4 py-2 rounded-lg text-xs sm:text-[13px] font-semibold leading-none transition cursor-pointer inline-flex items-center justify-center gap-1.5 " +
                          (filterJenis === "pemasukan"
                            ? "bg-[#19876A] text-white shadow-sm"
                            : "text-[#1E3A5F] hover:bg-[#ECFDF5] hover:text-[#19876A]")
                        }
                      >
                        <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                        Pemasukan
                      </button>
                      <button
                        type="button"
                        onClick={() => setFilterJenis("pengeluaran")}
                        className={
                          "flex-1 sm:flex-none px-4 py-2 rounded-lg text-xs sm:text-[13px] font-semibold leading-none transition cursor-pointer inline-flex items-center justify-center gap-1.5 " +
                          (filterJenis === "pengeluaran"
                            ? "bg-[#D85F2A] text-white shadow-sm"
                            : "text-[#1E3A5F] hover:bg-[#FFF7ED] hover:text-[#D85F2A]")
                        }
                      >
                        <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                        Pengeluaran
                      </button>
                    </div>
                  </div>

                  <div
                    ref={filterPopoverRef}
                    className="relative space-y-1.5 shrink-0"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.07em] leading-none text-[#1E3A5F]">
                      <Calendar className="w-3.5 h-3.5 text-[#1B5E94]" />
                      Filter Periode
                    </div>
                    <div className="inline-flex w-full sm:w-auto p-1 rounded-xl bg-white/85 border border-[#8CC0EB]/80 gap-1">
                      {(
                        [
                          { id: "tanggal", label: "Tanggal" },
                          { id: "bulan", label: "Bulan" },
                          { id: "tahun", label: "Tahun" },
                        ] as const
                      ).map((mode) => {
                        const isModeAktif = filterMode === mode.id;
                        const isPopoverOpen = openFilterPopover === mode.id;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            aria-expanded={isPopoverOpen}
                            onClick={() => handleKlikModePeriode(mode.id)}
                            className={
                              "flex-1 sm:flex-none px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-[13px] font-semibold leading-none transition cursor-pointer inline-flex items-center justify-center gap-1 " +
                              (isModeAktif
                                ? "bg-[#1B5E94] text-white shadow-sm"
                                : "text-[#1E3A5F] hover:bg-[#8CC0EB]/25")
                            }
                          >
                            <span>{mode.label}</span>
                            <ChevronDown
                              className={
                                "w-3.5 h-3.5 shrink-0 transition-transform duration-200 " +
                                (isPopoverOpen ? "rotate-180" : "")
                              }
                            />
                          </button>
                        );
                      })}
                    </div>

                    {openFilterPopover && (
                      <div className="absolute left-0 right-0 sm:left-auto sm:right-0 top-full mt-2 z-30 w-full sm:w-[22rem] bg-[#FDFCF7]/98 backdrop-blur-xl border border-[#8CC0EB] rounded-2xl shadow-2xl p-4 space-y-3.5">
                        {openFilterPopover === "tanggal" && (
                          <>
                            <div className="text-[11px] font-bold uppercase tracking-[0.07em] leading-none text-[#1B5E94]">
                              Rentang Tanggal (dd/mm/yyyy)
                            </div>
                            <div className="space-y-3">
                              <DateInputDDMMYYYY
                                label="Dari Tanggal"
                                value={filterTglDari}
                                onChange={setFilterTglDari}
                              />
                              <DateInputDDMMYYYY
                                label="Sampai Tanggal"
                                value={filterTglSampai}
                                onChange={setFilterTglSampai}
                              />
                            </div>
                          </>
                        )}

                        {openFilterPopover === "bulan" && (
                          <>
                            <div className="text-[11px] font-bold uppercase tracking-[0.07em] leading-none text-[#1B5E94]">
                              Pilih Bulan &amp; Tahun
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className={LABEL_CLASS}>Bulan</label>
                                <select
                                  value={filterBulan}
                                  onChange={(e) =>
                                    setFilterBulan(Number(e.target.value))
                                  }
                                  className={INPUT_CLASS}
                                >
                                  {NAMA_BULAN.map((nama, idx) => (
                                    <option key={nama} value={idx + 1}>
                                      {nama}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className={LABEL_CLASS}>Tahun</label>
                                <select
                                  value={filterTahun}
                                  onChange={(e) =>
                                    setFilterTahun(Number(e.target.value))
                                  }
                                  className={INPUT_CLASS}
                                >
                                  {daftarTahun.map((th) => (
                                    <option key={th} value={th}>
                                      {th}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </>
                        )}

                        {openFilterPopover === "tahun" && (
                          <>
                            <div className="text-[11px] font-bold uppercase tracking-[0.07em] leading-none text-[#1B5E94]">
                              Pilih Tahun
                            </div>
                            <div>
                              <label className={LABEL_CLASS}>Tahun</label>
                              <select
                                value={filterTahun}
                                onChange={(e) =>
                                  setFilterTahun(Number(e.target.value))
                                }
                                className={INPUT_CLASS}
                              >
                                {daftarTahun.map((th) => (
                                  <option key={th} value={th}>
                                    {th}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </>
                        )}

                        <div className="pt-2 border-t border-[#0B2545]/10 flex justify-end">
                          <button
                            type="button"
                            onClick={() => setOpenFilterPopover(null)}
                            className="px-4 py-2 rounded-lg bg-[#1B5E94] hover:bg-[#144770] text-white text-xs font-bold leading-none transition cursor-pointer"
                          >
                            Selesai
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {kasTerfilter.length === 0 ? (
                <div
                  className={
                    "px-4 py-10 text-center text-[#334E68] " + BODY_TEXT_CLASS
                  }
                >
                  Belum ada transaksi{" "}
                  <strong className="font-semibold text-[#0B2545]">
                    {filterJenis === "pemasukan" ? "pemasukan" : "pengeluaran"}
                  </strong>{" "}
                  pada periode{" "}
                  <strong className="font-semibold text-[#0B2545]">
                    {labelPeriodeAktif}
                  </strong>
                  .
                </div>
              ) : (
                <>
                  <div className="md:hidden divide-y divide-[#0B2545]/10">
                    {kasTerfilter.map((k) => {
                      const row = k as TransaksiKasRow;
                      const uraianText =
                        (row.uraian && row.uraian.trim()) ||
                        (row.keterangan && row.keterangan.trim()) ||
                        "-";
                      const isMasuk = k.jenis === "pemasukan";
                      return (
                        <div key={k.id} className="p-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="text-xs font-semibold text-[#1E3A5F] tabular-nums">
                                {k.tanggal}
                              </span>
                              <span
                                className={
                                  "px-2 py-1 rounded-full border " +
                                  BADGE_UPPER_CLASS +
                                  " " +
                                  (isMasuk
                                    ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#19876A]"
                                    : "bg-[#FFF7ED] border-[#FED7AA] text-[#D85F2A]")
                                }
                              >
                                {isMasuk ? "PEMASUKAN" : "PENGELUARAN"}
                              </span>
                            </div>
                            <button
                              type="button"
                              title="Hapus transaksi"
                              aria-label="Hapus transaksi"
                              onClick={() =>
                                hapusBaris(
                                  "transaksi_kas",
                                  k.id,
                                  "transaksi kas"
                                )
                              }
                              className="p-1.5 -m-1 rounded-lg text-[#D85F2A] hover:bg-[#FFF7ED] transition cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="space-y-1.5">
                            <p
                              className={
                                BODY_TEXT_CLASS +
                                " font-medium text-[#0B2545] break-words"
                              }
                            >
                              {uraianText}
                            </p>
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                              <span
                                className={
                                  "px-2.5 py-1 rounded-full " +
                                  BADGE_LABEL_CLASS +
                                  " " +
                                  getKategoriBadgeClass(
                                    String(k.kategori || "")
                                  )
                                }
                              >
                                {k.kategori || "Umum"}
                              </span>
                              <span
                                className={
                                  "text-sm font-bold tabular-nums " +
                                  (isMasuk
                                    ? "text-[#19876A]"
                                    : "text-[#D85F2A]")
                                }
                              >
                                {isMasuk ? "+" : "-"}{" "}
                                {formatRupiah(Number(k.nominal) || 0)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left min-w-[680px]">
                      <thead className={"bg-[#8CC0EB]/20 " + TABLE_HEAD_CLASS}>
                        <tr>
                          <th className="px-4 py-3">Tanggal</th>
                          <th className="px-4 py-3">Jenis</th>
                          <th className="px-4 py-3">Kategori</th>
                          <th className="px-4 py-3">Uraian</th>
                          <th className="px-4 py-3 text-right">Nominal</th>
                          <th className="px-4 py-3 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#0B2545]/10">
                        {kasTerfilter.map((k) => {
                          const row = k as TransaksiKasRow;
                          const uraianText =
                            (row.uraian && row.uraian.trim()) ||
                            (row.keterangan && row.keterangan.trim()) ||
                            "-";
                          const isMasuk = k.jenis === "pemasukan";
                          return (
                            <tr
                              key={k.id}
                              className="hover:bg-[#F0EFE0]/60 transition"
                            >
                              <td className="px-4 py-3 whitespace-nowrap text-[13px] font-medium text-[#1E3A5F] tabular-nums">
                                {k.tanggal}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span
                                  className={
                                    "px-2.5 py-1 rounded-full border " +
                                    BADGE_UPPER_CLASS +
                                    " " +
                                    (isMasuk
                                      ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#19876A]"
                                      : "bg-[#FFF7ED] border-[#FED7AA] text-[#D85F2A]")
                                  }
                                >
                                  {isMasuk ? "PEMASUKAN" : "PENGELUARAN"}
                                </span>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span
                                  className={
                                    "px-2.5 py-1 rounded-full " +
                                    BADGE_LABEL_CLASS +
                                    " " +
                                    getKategoriBadgeClass(
                                      String(k.kategori || "")
                                    )
                                  }
                                >
                                  {k.kategori || "Umum"}
                                </span>
                              </td>
                              <td
                                className={
                                  "px-4 py-3 text-[#334E68] max-w-md xl:max-w-xl break-words " +
                                  BODY_TEXT_CLASS
                                }
                                title={uraianText}
                              >
                                {uraianText}
                              </td>
                              <td
                                className={
                                  "px-4 py-3 text-[13.5px] font-bold text-right whitespace-nowrap tabular-nums " +
                                  (isMasuk
                                    ? "text-[#19876A]"
                                    : "text-[#D85F2A]")
                                }
                              >
                                {isMasuk ? "+" : "-"}{" "}
                                {formatRupiah(Number(k.nominal) || 0)}
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  title="Hapus transaksi"
                                  aria-label="Hapus transaksi"
                                  onClick={() =>
                                    hapusBaris(
                                      "transaksi_kas",
                                      k.id,
                                      "transaksi kas"
                                    )
                                  }
                                  className="p-1.5 rounded-lg text-[#D85F2A] hover:bg-[#FFF7ED] transition cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <div className="px-4 sm:px-5 py-4 rounded-b-2xl bg-[#F0EFE0]/70 border-t border-[#0B2545]/10 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="text-xs sm:text-[13px] font-medium leading-[1.45] text-[#334E68] text-center sm:text-left">
                  Ringkasan {kasTerfilter.length} transaksi{" "}
                  <strong className="font-semibold text-[#0B2545]">
                    {filterJenis === "pemasukan" ? "pemasukan" : "pengeluaran"}
                  </strong>{" "}
                  • {labelPeriodeAktif}
                </div>
                <div
                  className={
                    "rounded-xl px-4 py-2.5 border flex items-center justify-between sm:justify-end gap-3 shrink-0 " +
                    (filterJenis === "pemasukan"
                      ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#19876A]"
                      : "bg-[#FFF7ED] border-[#FED7AA] text-[#D85F2A]")
                  }
                >
                  <span className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.06em] leading-none">
                    Total{" "}
                    {filterJenis === "pemasukan" ? "Pemasukan" : "Pengeluaran"}
                  </span>
                  <span
                    className="text-[15px] sm:text-base lg:text-[19px] font-extrabold leading-none tabular-nums"
                    style={FONT_DISPLAY_STYLE}
                  >
                    {formatRupiah(totalTerfilter)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SUB-MENU PENGATURAN DISPLAY MASJID 1: IDENTITAS & LOKASI KHGT */}
        {isSuperAdmin && activeTab === "pengaturan" && (
          <form onSubmit={simpanPengaturan} className="space-y-4">
            <div className="space-y-1">
              <p className={PAGE_EYEBROW_CLASS}>Pengaturan Display Masjid</p>
              <h1 className={PAGE_TITLE_CLASS} style={FONT_DISPLAY_STYLE}>
                Identitas &amp; KHGT
              </h1>
              <p className={PAGE_SUBTITLE_CLASS}>
                Atur nama masjid, titik koordinat jadwal sholat Muhammadiyah, jeda iqomah, teks layar hitung mundur, dan durasi slide default.
              </p>
            </div>

            <div className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-4 sm:p-6 shadow-md space-y-4">
              <div className="flex items-center gap-2 pb-2.5 border-b border-[#0B2545]/10">
                <Settings className="w-4 h-4 text-[#1B5E94] shrink-0" />
                <h2 className={SECTION_TITLE_CLASS} style={FONT_DISPLAY_STYLE}>
                  Identitas Masjid
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
                <div>
                  <label className={LABEL_CLASS}>Nama Masjid</label>
                  <input
                    type="text"
                    value={settings.nama_masjid}
                    onChange={(e) =>
                      setSettings({ ...settings, nama_masjid: e.target.value })
                    }
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Alamat Lengkap Masjid</label>
                  <input
                    type="text"
                    value={settings.alamat}
                    onChange={(e) =>
                      setSettings({ ...settings, alamat: e.target.value })
                    }
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </div>

            <div className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-4 sm:p-6 shadow-md space-y-4">
              <div className="flex items-center gap-2 pb-2.5 border-b border-[#0B2545]/10">
                <MapPin className="w-4 h-4 text-[#1B5E94] shrink-0" />
                <h2 className={SECTION_TITLE_CLASS} style={FONT_DISPLAY_STYLE}>
                  Titik Koordinat Jadwal Sholat (KHGT Muhammadiyah)
                </h2>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  placeholder="Ketik kecamatan/kelurahan di Lamongan (misal: Lamongan, Babat, Paciran)..."
                  value={keywordKota}
                  onChange={(e) => setKeywordKota(e.target.value)}
                  className={INPUT_CLASS + " flex-1"}
                />
                <button
                  type="button"
                  onClick={handleCariKota}
                  disabled={mencariKota}
                  className={
                    "w-full sm:w-auto bg-[#1B5E94] hover:bg-[#144770] disabled:opacity-70 text-white px-5 py-3 rounded-xl inline-flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer shrink-0 " +
                    BTN_PRIMARY_TEXT_CLASS
                  }
                >
                  <Search className="w-4 h-4" />
                  {mencariKota ? "Mencari..." : "Cari Lokasi"}
                </button>
              </div>

              {hasilKota.length > 0 && (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {hasilKota.map((lok, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSettings({
                          ...settings,
                          lokasi_nama: lok.display_name,
                          lat: lok.lat,
                          lng: lok.lng,
                        });
                        setHasilKota([]);
                      }}
                      className="w-full text-left text-xs sm:text-[13px] leading-[1.45] bg-[#F0EFE0]/80 hover:bg-[#8CC0EB]/30 p-3 rounded-xl border border-[#8CC0EB]/70 text-[#0B2545] transition cursor-pointer break-words"
                    >
                      <strong className="font-semibold text-[#0B2545]">
                        {lok.display_name}
                      </strong>{" "}
                      <span className="font-mono text-xs tabular-nums text-[#334E68]">
                        ({lok.lat}, {lok.lng})
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="bg-[#F0EFE0]/85 border border-[#8CC0EB]/60 rounded-xl px-3.5 sm:px-4 py-2.5 text-xs sm:text-[13px] leading-[1.45] text-[#1E3A5F] flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-x-3 gap-y-1">
                <span className="break-words">
                  Lokasi Aktif:{" "}
                  <strong className="font-semibold text-[#0B2545]">
                    {settings.lokasi_nama}
                  </strong>
                </span>
                <span className="font-mono text-xs tabular-nums text-[#334E68]">
                  Lat: {settings.lat} | Lng: {settings.lng}
                </span>
              </div>
            </div>

            <div className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-4 sm:p-6 shadow-md space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#0B2545]/10">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#1B5E94] shrink-0" />
                  <h2
                    className={SECTION_TITLE_CLASS}
                    style={FONT_DISPLAY_STYLE}
                  >
                    Jeda Iqomah &amp; Durasi Slide Default
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => pilihMenu("durasi_slide")}
                  className="text-xs font-bold text-[#1B5E94] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Timer className="w-3.5 h-3.5" />
                  Atur Durasi Tiap Slide
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {[
                  { key: "iqomah_subuh", label: "Subuh (Mnt)" },
                  { key: "iqomah_dzuhur", label: "Dzuhur (Mnt)" },
                  { key: "iqomah_ashar", label: "Ashar (Mnt)" },
                  { key: "iqomah_maghrib", label: "Maghrib (Mnt)" },
                  { key: "iqomah_isya", label: "Isya (Mnt)" },
                  { key: "durasi_slide_detik", label: "Default Slide (Dtk)" },
                ].map((field) => (
                  <div key={field.key}>
                    <label className={LABEL_CLASS}>{field.label}</label>
                    <input
                      type="number"
                      min={0}
                      value={Number(
                        settings[field.key as keyof PengaturanMasjid]
                      )}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          [field.key]: Number(e.target.value) || 0,
                        })
                      }
                      className={INPUT_CLASS + " font-semibold tabular-nums"}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-4 sm:p-6 shadow-md space-y-4">
              <div className="flex items-center gap-2 pb-2.5 border-b border-[#0B2545]/10">
                <Info className="w-4 h-4 text-[#1B5E94] shrink-0" />
                <h2 className={SECTION_TITLE_CLASS} style={FONT_DISPLAY_STYLE}>
                  Teks &amp; Informasi Layar Hitung Mundur Iqomah
                </h2>
              </div>

              <div className="space-y-4">
                <div>
                  <label className={LABEL_CLASS}>
                    Teks Utama Layar Hitung Mundur Iqomah
                  </label>
                  <textarea
                    rows={2}
                    value={settings.teks_iqomah ?? ""}
                    onChange={(e) =>
                      setSettings({ ...settings, teks_iqomah: e.target.value })
                    }
                    placeholder={DEFAULT_TEKS_IQOMAH}
                    className={INPUT_CLASS + " resize-y"}
                  />
                  <p className={META_TEXT_CLASS + " mt-1.5"}>
                    Tampil tepat di bawah angka hitung mundur. Jika dikosongkan, otomatis kembali ke pesan default saat disimpan.
                  </p>
                </div>

                <div>
                  <label className={LABEL_CLASS}>
                    Informasi Tambahan Layar Iqomah (Opsional)
                  </label>
                  <textarea
                    rows={3}
                    value={settings.info_iqomah ?? ""}
                    onChange={(e) =>
                      setSettings({ ...settings, info_iqomah: e.target.value })
                    }
                    placeholder={
                      "Contoh:\nMohon luruskan dan rapatkan shaf sebelum takbiratul ihram.\nImam: Ust. ... | Muadzin: ..."
                    }
                    className={INPUT_CLASS + " resize-y"}
                  />
                  <p className={META_TEXT_CLASS + " mt-1.5"}>
                    Mendukung baris baru (Enter). Kosongkan jika kotak informasi tambahan tidak ingin ditampilkan di layar TV.
                  </p>
                </div>

                <div className="pt-2 border-t border-[#0B2545]/10 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-[0.07em] leading-none text-[#1B5E94]">
                    Pratinjau Tampilan Layar TV
                  </div>
                  <div className="bg-[#FFEBCC]/85 border border-[#8CC0EB]/80 rounded-2xl px-4 py-5 sm:px-8 sm:py-6 flex flex-col items-center text-center shadow-inner">
                    <p
                      className="text-sm sm:text-base font-semibold text-[#1B5E94] mb-2"
                      style={FONT_DISPLAY_STYLE}
                    >
                      Menuju Iqomah Sholat Dzuhur — {settings.nama_masjid}
                    </p>
                    <div className="text-3xl sm:text-5xl font-sans font-bold text-[#FFF9D2] tabular-nums bg-[#0B2545]/92 px-6 py-2.5 rounded-xl border border-[#FFF9D2]/40 leading-none my-1.5">
                      05:00
                    </div>
                    <p className="text-xs sm:text-sm text-[#0B2545]/95 font-medium leading-relaxed max-w-2xl mt-2 whitespace-pre-line">
                      {previewTeksIqomah}
                    </p>
                    {previewInfoIqomah && (
                      <div className="w-full max-w-2xl mt-3 bg-[#1B5E94]/10 border border-[#1B5E94]/25 rounded-xl px-4 py-2.5 flex items-start justify-center gap-2.5 text-left">
                        <div className="w-6 h-6 rounded-full bg-[#1B5E94]/15 border border-[#1B5E94]/25 flex items-center justify-center shrink-0 mt-0.5 text-[#1B5E94]">
                          <Info className="w-3.5 h-3.5" />
                        </div>
                        <p className="text-xs sm:text-[13px] text-[#0B2545] font-medium leading-relaxed whitespace-pre-line">
                          {previewInfoIqomah}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className={
                  "w-full sm:w-auto bg-gradient-to-r from-[#4D92C6] via-[#3A7CB8] to-[#235F92] hover:brightness-105 disabled:opacity-70 text-white px-6 py-3.5 rounded-xl inline-flex items-center justify-center gap-2 shadow-lg transition cursor-pointer " +
                  BTN_PRIMARY_TEXT_CLASS
                }
              >
                <Save className="w-4 h-4" />
                {savingSettings ? "Menyimpan..." : "Simpan Pengaturan"}
              </button>
            </div>
          </form>
        )}

        {/* SUB-MENU PENGATURAN DISPLAY MASJID 2: POSTER & VIDEO */}
        {isSuperAdmin && activeTab === "media" && (
          <div className="space-y-4 sm:space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1">
                <p className={PAGE_EYEBROW_CLASS}>Pengaturan Display Masjid</p>
                <h1 className={PAGE_TITLE_CLASS} style={FONT_DISPLAY_STYLE}>
                  Poster &amp; Video
                </h1>
                <p className={PAGE_SUBTITLE_CLASS}>
                  Kelola flyer gambar dan tautan video YouTube yang tampil bergantian di sisi kiri layar TV.
                </p>
              </div>
              <button
                type="button"
                onClick={() => pilihMenu("durasi_slide")}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-white/90 hover:bg-[#E6F1FA] border border-[#8CC0EB] text-[#1B5E94] text-xs sm:text-[13px] font-bold leading-none inline-flex items-center justify-center gap-2 shadow-sm transition cursor-pointer shrink-0"
              >
                <Timer className="w-4 h-4" />
                Atur Durasi Tiap Slide
              </button>
            </div>

            <form
              onSubmit={tambahMedia}
              className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-4 sm:p-6 shadow-md space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#0B2545]/10">
                <h2 className={SECTION_TITLE_CLASS} style={FONT_DISPLAY_STYLE}>
                  Tambah Poster atau Video Display
                </h2>
                <span className="text-[11px] sm:text-xs font-medium text-[#1B5E94]">
                  Tampil di area utama kiri TV
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 sm:gap-4">
                <div className="md:col-span-5">
                  <label className={LABEL_CLASS}>Judul Poster / Video</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Kajian Ahad Pagi Masjid Asy-Syifa'"
                    value={judulMedia}
                    onChange={(e) => setJudulMedia(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="md:col-span-4">
                  <label className={LABEL_CLASS}>Tipe Konten</label>
                  <select
                    value={tipeMedia}
                    onChange={(e) =>
                      setTipeMedia(e.target.value as "gambar" | "youtube")
                    }
                    className={INPUT_CLASS}
                  >
                    <option value="gambar">Upload Flyer / Poster Gambar</option>
                    <option value="youtube">Link Video YouTube</option>
                  </select>
                </div>
                <div className="md:col-span-3">
                  <label className={LABEL_CLASS}>
                    Durasi Tampil (Detik)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={3600}
                    step={1}
                    placeholder={"Default (" + defaultSlideDetik + " dtk)"}
                    value={durasiMediaBaru}
                    onChange={(e) => setDurasiMediaBaru(e.target.value)}
                    className={INPUT_CLASS + " font-semibold tabular-nums"}
                  />
                </div>
              </div>

              {tipeMedia === "gambar" ? (
                <div>
                  <label className={LABEL_CLASS}>
                    Pilih File Gambar (JPG/PNG — Otomatis Dikompres)
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    required
                    onChange={(e) =>
                      setFilePoster(e.target.files?.[0] || null)
                    }
                    className="block w-full max-w-full min-w-0 overflow-hidden text-xs sm:text-[13px] text-[#1E3A5F] bg-white/80 border border-dashed border-[#4688BD] rounded-xl p-2.5 sm:p-3 file:mr-3 file:py-1.5 file:px-3.5 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#1B5E94] file:text-white hover:file:bg-[#144770] file:cursor-pointer cursor-pointer"
                  />
                  {filePoster && (
                    <p className="text-xs font-medium text-[#1B5E94] mt-1.5 break-all">
                      File dipilih: {filePoster.name}
                    </p>
                  )}
                </div>
              ) : (
                <div>
                  <label className={LABEL_CLASS}>URL Video YouTube</label>
                  <input
                    type="url"
                    required
                    placeholder="https://www.youtube.com/watch?v=..."
                    value={urlYoutube}
                    onChange={(e) => setUrlYoutube(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="submit"
                  disabled={uploading}
                  className={
                    "w-full sm:w-auto bg-gradient-to-r from-[#4D92C6] via-[#3A7CB8] to-[#235F92] hover:brightness-105 disabled:opacity-70 text-white px-5 py-3 rounded-xl inline-flex items-center justify-center gap-2 shadow-md transition cursor-pointer " +
                    BTN_PRIMARY_TEXT_CLASS
                  }
                >
                  <Upload className="w-4 h-4" />
                  {uploading ? "Mengunggah..." : "Tayangkan ke Display"}
                </button>
                <span className={META_TEXT_CLASS}>
                  Kosongkan kolom durasi untuk memakai default global ({formatDurasiRingkas(defaultSlideDetik)}).
                </span>
              </div>
            </form>

            {mediaList.length === 0 ? (
              <div
                className={
                  "bg-white/75 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-8 text-center text-[#334E68] shadow-sm " +
                  BODY_TEXT_CLASS
                }
              >
                Belum ada poster atau video yang ditayangkan.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {mediaList.map((m) => {
                  const ytId =
                    m.tipe === "youtube" ? extractYouTubeId(m.url_media) : null;
                  const punyaDurasiKustom =
                    m.durasi_detik !== null &&
                    m.durasi_detik !== undefined &&
                    Number(m.durasi_detik) > 0;
                  const durasiEfektif = punyaDurasiKustom
                    ? Math.round(Number(m.durasi_detik))
                    : defaultSlideDetik;
                  return (
                    <div
                      key={m.id}
                      className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl overflow-hidden shadow-md flex flex-col justify-between"
                    >
                      <div className="relative aspect-video bg-gradient-to-br from-[#1B5E94] to-[#0B2545] flex items-center justify-center overflow-hidden">
                        {m.tipe === "gambar" ? (
                          <img
                            src={m.url_media}
                            alt={m.judul}
                            className="w-full h-full object-cover"
                          />
                        ) : ytId ? (
                          <>
                            <img
                              src={
                                "https://img.youtube.com/vi/" +
                                ytId +
                                "/hqdefault.jpg"
                              }
                              alt={m.judul}
                              className="w-full h-full object-cover opacity-85"
                            />
                            <div className="absolute inset-0 flex items-center justify-center bg-[#0B2545]/25">
                              <PlayCircle className="w-12 h-12 text-white drop-shadow-lg" />
                            </div>
                          </>
                        ) : (
                          <PlayCircle className="w-12 h-12 text-white/85" />
                        )}

                        <span
                          className={
                            "absolute top-2.5 left-2.5 bg-[#0B2545]/80 text-[#FFF9D2] px-2.5 py-1 rounded-full backdrop-blur-sm " +
                            BADGE_UPPER_CLASS
                          }
                        >
                          {getLabelTipeMedia(m.tipe)}
                        </span>

                        <span
                          className={
                            "absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full backdrop-blur-sm inline-flex items-center gap-1 tabular-nums " +
                            BADGE_LABEL_CLASS +
                            " " +
                            (punyaDurasiKustom
                              ? "bg-[#19876A]/90 text-white"
                              : "bg-[#0B2545]/75 text-white/95")
                          }
                        >
                          <Timer className="w-3 h-3 shrink-0" />
                          {formatDurasiRingkas(durasiEfektif)}
                        </span>
                      </div>

                      <div className="p-4 flex flex-col gap-3 flex-1 justify-between">
                        <div className="min-w-0">
                          <h3
                            className={
                              CARD_TITLE_CLASS + " line-clamp-2 break-words"
                            }
                            style={FONT_DISPLAY_STYLE}
                          >
                            {m.judul}
                          </h3>
                          <a
                            href={m.url_media}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#1B5E94] hover:underline mt-1.5 max-w-full"
                          >
                            <span className="truncate">Buka tautan media</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          <p className="text-[11px] font-medium text-[#334E68] mt-1.5 tabular-nums">
                            {punyaDurasiKustom
                              ? "Durasi kustom aktif"
                              : "Mengikuti default global"}
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-[#0B2545]/10 gap-2">
                          <button
                            type="button"
                            onClick={() => pilihMenu("durasi_slide")}
                            className="text-xs font-semibold leading-none text-[#1B5E94] hover:bg-[#8CC0EB]/20 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 transition cursor-pointer"
                          >
                            <Timer className="w-3.5 h-3.5" /> Ubah Durasi
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              hapusBaris("media_display", m.id, "media")
                            }
                            className="text-xs font-semibold leading-none text-[#D85F2A] hover:bg-[#FFF7ED] px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Hapus
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* SUB-MENU PENGATURAN DISPLAY MASJID 3: DURASI TIAP SLIDE (BARU) */}
        {isSuperAdmin && activeTab === "durasi_slide" && (
          <div className="space-y-4 sm:space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1">
                <p className={PAGE_EYEBROW_CLASS}>Pengaturan Display Masjid</p>
                <h1 className={PAGE_TITLE_CLASS} style={FONT_DISPLAY_STYLE}>
                  Durasi Tiap Slide
                </h1>
                <p className={PAGE_SUBTITLE_CLASS}>
                  Atur waktu tampil (dalam detik) secara terpisah untuk setiap foto poster atau video di layar TV. Kosongkan kolom agar mengikuti durasi default global.
                </p>
              </div>
              <button
                type="button"
                onClick={() => pilihMenu("media")}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-white/90 hover:bg-[#E6F1FA] border border-[#8CC0EB] text-[#1B5E94] text-xs sm:text-[13px] font-bold leading-none inline-flex items-center justify-center gap-2 shadow-sm transition cursor-pointer shrink-0"
              >
                <ImageIcon className="w-4 h-4" />
                Kelola Poster &amp; Video
              </button>
            </div>

            {/* RINGKASAN & DEFAULT GLOBAL */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 sm:gap-4">
              {/* Kartu 1: Durasi Default Global */}
              <div className="bg-white/85 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-4 sm:p-5 shadow-md space-y-2.5">
                <div className={KPI_LABEL_CLASS + " text-[#1B5E94]"}>
                  Durasi Default Global
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <input
                      type="number"
                      min={1}
                      max={3600}
                      step={1}
                      value={defaultDurasiInput}
                      onChange={(e) => setDefaultDurasiInput(e.target.value)}
                      className={INPUT_CLASS + " pr-14 font-bold tabular-nums"}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#334E68] pointer-events-none">
                      detik
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={savingDefaultDurasi}
                    onClick={simpanDefaultDurasi}
                    className="px-3.5 py-2.5 rounded-xl bg-[#1B5E94] hover:bg-[#144770] disabled:opacity-60 text-white text-xs font-bold leading-none transition cursor-pointer shrink-0"
                  >
                    {savingDefaultDurasi ? "..." : "Simpan"}
                  </button>
                </div>
                <p className={META_TEXT_CLASS}>
                  Berlaku untuk slide yang kolom durasinya dikosongkan.
                </p>
              </div>

              {/* Kartu 2: Slide dengan Durasi Kustom */}
              <div className="bg-white/85 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-4 sm:p-5 shadow-md flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className={KPI_LABEL_CLASS + " text-[#19876A]"}>
                    Slide Durasi Kustom
                  </div>
                  <div
                    className="text-2xl sm:text-3xl font-extrabold text-[#0B2545] tabular-nums mt-2"
                    style={FONT_DISPLAY_STYLE}
                  >
                    {ringkasanDurasiSlide.jumlahKustom}{" "}
                    <span className="text-base sm:text-lg font-semibold text-[#334E68]">
                      / {mediaList.length}
                    </span>
                  </div>
                  <p className={META_TEXT_CLASS + " mt-1"}>
                    {Math.max(
                      0,
                      mediaList.length - ringkasanDurasiSlide.jumlahKustom
                    )}{" "}
                    slide memakai default global
                  </p>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center shrink-0">
                  <Timer className="w-6 h-6 text-[#19876A]" />
                </div>
              </div>

              {/* Kartu 3: Total 1 Siklus Putar */}
              <div className="bg-white/85 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-4 sm:p-5 shadow-md flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className={KPI_LABEL_CLASS + " text-[#1B5E94]"}>
                    Total 1 Siklus Tayang
                  </div>
                  <div
                    className="text-2xl sm:text-3xl font-extrabold text-[#0B2545] tabular-nums mt-2"
                    style={FONT_DISPLAY_STYLE}
                  >
                    {mediaList.length > 0
                      ? formatDurasiRingkas(
                          ringkasanDurasiSlide.totalSiklusDetik
                        )
                      : "0 detik"}
                  </div>
                  <p className={META_TEXT_CLASS + " mt-1"}>
                    Akumulasi waktu seluruh {mediaList.length} slide sebelum berulang
                  </p>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-[#E6F1FA] border border-[#8CC0EB]/70 flex items-center justify-center shrink-0">
                  <Clock className="w-6 h-6 text-[#1B5E94]" />
                </div>
              </div>
            </div>

            {/* VISUALISASI PROPORSI WAKTU TAYANG */}
            {mediaList.length > 0 &&
              ringkasanDurasiSlide.totalSiklusDetik > 0 && (
                <div className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-4 sm:p-5 shadow-md space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={KPI_LABEL_CLASS + " text-[#0B2545]"}>
                      Distribusi Waktu dalam 1 Siklus Layar TV
                    </span>
                    <span className={META_TEXT_CLASS + " tabular-nums"}>
                      Total {formatDurasiRingkas(ringkasanDurasiSlide.totalSiklusDetik)}
                    </span>
                  </div>
                  <div className="w-full h-3.5 sm:h-4 rounded-full bg-slate-200/80 overflow-hidden flex gap-0.5">
                    {ringkasanDurasiSlide.segmen.map((seg, idx) => {
                      const persen =
                        (seg.durasi / ringkasanDurasiSlide.totalSiklusDetik) *
                        100;
                      const warna =
                        WARNA_SEGMEN_DURASI[idx % WARNA_SEGMEN_DURASI.length];
                      return (
                        <div
                          key={seg.id}
                          title={
                            "Slide #" +
                            (idx + 1) +
                            " — " +
                            seg.judul +
                            ": " +
                            formatDurasiRingkas(seg.durasi) +
                            (seg.isKustom ? " (Kustom)" : " (Default)")
                          }
                          className={
                            "h-full transition-all duration-300 " + warna
                          }
                          style={{ width: Math.max(persen, 1) + "%" }}
                        />
                      );
                    })}
                  </div>
                  <p className="text-[11px] font-medium text-[#334E68]">
                    Arahkan kursor ke segmen warna untuk melihat proporsi durasi tiap slide.
                  </p>
                </div>
              )}

            {/* DAFTAR EDITOR DURASI PER INDIVIDU SLIDE */}
            <div className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl overflow-hidden shadow-md">
              <div className="px-4 sm:px-5 py-3.5 border-b border-[#0B2545]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2
                    className={SECTION_TITLE_CLASS}
                    style={FONT_DISPLAY_STYLE}
                  >
                    Pengaturan Waktu Setiap Slide Foto / Video
                  </h2>
                  <p className={CARD_SUBTITLE_CLASS + " mt-0.5"}>
                    Masukkan angka 1–3600 detik, pilih tombol cepat, atau kosongkan untuk ikut default ({formatDurasiRingkas(defaultSlideDetik)}).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {ringkasanDurasiSlide.jumlahBerubah > 0 && (
                    <span className="px-2.5 py-1.5 rounded-full bg-[#FFF7ED] border border-[#FED7AA] text-[#C2410C] text-[11px] font-bold leading-none tabular-nums">
                      {ringkasanDurasiSlide.jumlahBerubah} belum disimpan
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={savingAllDurasi || mediaList.length === 0}
                    onClick={resetSemuaDurasiKeDefault}
                    className="px-3.5 py-2 rounded-xl bg-white border border-[#8CC0EB] hover:bg-[#FFF7ED] hover:border-[#FED7AA] hover:text-[#C2410C] disabled:opacity-50 text-[#0B2545] text-xs font-semibold leading-none inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset ke Default
                  </button>
                  <button
                    type="button"
                    disabled={
                      savingAllDurasi ||
                      mediaList.length === 0 ||
                      ringkasanDurasiSlide.jumlahBerubah === 0
                    }
                    onClick={simpanSemuaDurasi}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#4D92C6] via-[#3A7CB8] to-[#235F92] hover:brightness-105 disabled:opacity-50 text-white text-xs font-bold leading-none inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingAllDurasi ? "Menyimpan..." : "Simpan Semua"}
                  </button>
                </div>
              </div>

              {mediaList.length === 0 ? (
                <div className="px-4 py-10 text-center space-y-3">
                  <p className={BODY_TEXT_CLASS + " text-[#334E68]"}>
                    Belum ada foto poster atau video yang terdaftar di display.
                  </p>
                  <button
                    type="button"
                    onClick={() => pilihMenu("media")}
                    className="px-4 py-2.5 rounded-xl bg-[#1B5E94] hover:bg-[#144770] text-white text-xs font-bold leading-none inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Tambah Poster atau Video
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#0B2545]/10">
                  {mediaList.map((m, idx) => {
                    const key = String(m.id);
                    const ytId =
                      m.tipe === "youtube"
                        ? extractYouTubeId(m.url_media)
                        : null;
                    const savedStr =
                      m.durasi_detik && Number(m.durasi_detik) > 0
                        ? String(Math.round(Number(m.durasi_detik)))
                        : "";
                    const rawVal = draftDurasi[key] ?? savedStr;
                    const parsed = parseDurasiInput(rawVal);
                    const normalizedDraft = parsed.valid
                      ? parsed.nilai === null
                        ? ""
                        : String(parsed.nilai)
                      : rawVal.trim();
                    const isDirty = normalizedDraft !== savedStr;
                    const isSavingThis = savingDurasiId === m.id;
                    const isVideo =
                      m.tipe === "youtube" || m.tipe === "video_mp4";
                    const presets = isVideo
                      ? PRESET_DURASI_VIDEO
                      : PRESET_DURASI_GAMBAR;

                    return (
                      <div
                        key={m.id}
                        className={
                          "p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-4 transition " +
                          (isDirty ? "bg-[#FFF7ED]/35" : "hover:bg-[#F0EFE0]/50")
                        }
                      >
                        {/* Thumbnail & Info Slide */}
                        <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                          <span
                            className="w-7 h-7 rounded-full bg-[#4688BD]/15 text-[#1B5E94] text-xs font-bold leading-none flex items-center justify-center shrink-0 tabular-nums mt-1 sm:mt-0"
                            title={"Slide #" + (idx + 1)}
                          >
                            {idx + 1}
                          </span>

                          <div className="relative w-24 sm:w-32 aspect-video rounded-xl overflow-hidden bg-gradient-to-br from-[#1B5E94] to-[#0B2545] flex items-center justify-center shrink-0 border border-[#8CC0EB]/60">
                            {m.tipe === "gambar" ? (
                              <img
                                src={m.url_media}
                                alt={m.judul}
                                className="w-full h-full object-cover"
                              />
                            ) : ytId ? (
                              <>
                                <img
                                  src={
                                    "https://img.youtube.com/vi/" +
                                    ytId +
                                    "/hqdefault.jpg"
                                  }
                                  alt={m.judul}
                                  className="w-full h-full object-cover opacity-85"
                                />
                                <div className="absolute inset-0 flex items-center justify-center bg-[#0B2545]/25">
                                  <PlayCircle className="w-7 h-7 text-white drop-shadow" />
                                </div>
                              </>
                            ) : (
                              <PlayCircle className="w-7 h-7 text-white/85" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={
                                  "px-2 py-0.5 rounded-full bg-[#0B2545]/10 text-[#0B2545] " +
                                  BADGE_UPPER_CLASS
                                }
                              >
                                {getLabelTipeMedia(m.tipe)}
                              </span>
                              {parsed.valid && parsed.nilai !== null ? (
                                <span
                                  className={
                                    "px-2 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#19876A] tabular-nums " +
                                    BADGE_LABEL_CLASS
                                  }
                                >
                                  Kustom • {formatDurasiRingkas(parsed.nilai)}
                                </span>
                              ) : (
                                <span
                                  className={
                                    "px-2 py-0.5 rounded-full bg-[#E6F1FA] border border-[#8CC0EB]/70 text-[#1B5E94] tabular-nums " +
                                    BADGE_LABEL_CLASS
                                  }
                                >
                                  Default • {formatDurasiRingkas(defaultSlideDetik)}
                                </span>
                              )}
                              {isDirty && (
                                <span
                                  className={
                                    "px-2 py-0.5 rounded-full bg-[#FFF7ED] border border-[#FED7AA] text-[#C2410C] " +
                                    BADGE_LABEL_CLASS
                                  }
                                >
                                  Belum disimpan
                                </span>
                              )}
                            </div>

                            <h3
                              className={
                                CARD_TITLE_CLASS + " line-clamp-2 break-words"
                              }
                              style={FONT_DISPLAY_STYLE}
                            >
                              {m.judul}
                            </h3>

                            {isVideo && (
                              <p className="text-[11px] font-medium text-[#334E68] leading-snug">
                                Durasi kustom membatasi waktu tampil video sebelum pindah ke slide berikutnya.
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Kontrol Input, Preset & Tombol Simpan Per Item */}
                        <div className="flex flex-col gap-2 lg:w-[24rem] shrink-0">
                          <div className="flex items-center gap-2">
                            <div className="relative flex-1 min-w-0">
                              <input
                                type="number"
                                min={1}
                                max={3600}
                                step={1}
                                inputMode="numeric"
                                placeholder={
                                  "Default (" + defaultSlideDetik + " dtk)"
                                }
                                value={rawVal}
                                onChange={(e) =>
                                  setDraftDurasi((prev) => ({
                                    ...prev,
                                    [key]: e.target.value,
                                  }))
                                }
                                aria-label={"Durasi slide " + m.judul}
                                className={
                                  INPUT_CLASS +
                                  " pr-14 font-bold tabular-nums " +
                                  (!parsed.valid
                                    ? "border-[#EA580C] focus:border-[#EA580C] focus:ring-[#EA580C]/30"
                                    : "")
                                }
                              />
                              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#334E68] pointer-events-none">
                                detik
                              </span>
                            </div>

                            <button
                              type="button"
                              disabled={
                                !isDirty ||
                                !parsed.valid ||
                                isSavingThis ||
                                savingAllDurasi
                              }
                              onClick={() => simpanDurasiItem(m)}
                              className="px-4 py-2.5 rounded-xl bg-[#1B5E94] hover:bg-[#144770] disabled:opacity-45 text-white text-xs font-bold leading-none inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
                            >
                              <Save className="w-3.5 h-3.5" />
                              {isSavingThis ? "..." : "Simpan"}
                            </button>
                          </div>

                          {!parsed.valid && (
                            <p className="text-[11px] font-semibold text-[#C2410C]">
                              Masukkan angka bulat antara 1–3600 detik atau kosongkan.
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setDraftDurasi((prev) => ({
                                  ...prev,
                                  [key]: "",
                                }))
                              }
                              className={
                                "px-2.5 py-1 rounded-lg text-[11px] font-semibold leading-none border transition cursor-pointer " +
                                (normalizedDraft === ""
                                  ? "bg-[#1B5E94] border-[#1B5E94] text-white"
                                  : "bg-white/90 border-[#8CC0EB]/80 text-[#1E3A5F] hover:bg-[#E6F1FA]")
                              }
                            >
                              Default
                            </button>
                            {presets.map((detik) => {
                              const aktif = normalizedDraft === String(detik);
                              return (
                                <button
                                  key={detik}
                                  type="button"
                                  onClick={() =>
                                    setDraftDurasi((prev) => ({
                                      ...prev,
                                      [key]: String(detik),
                                    }))
                                  }
                                  className={
                                    "px-2.5 py-1 rounded-lg text-[11px] font-semibold leading-none border tabular-nums transition cursor-pointer " +
                                    (aktif
                                      ? "bg-[#19876A] border-[#19876A] text-white"
                                      : "bg-white/90 border-[#8CC0EB]/80 text-[#1E3A5F] hover:bg-[#ECFDF5] hover:text-[#19876A]")
                                  }
                                >
                                  {getLabelPreset(detik)}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SUB-MENU PENGATURAN DISPLAY MASJID 4: RUNNING TEXT */}
        {isSuperAdmin && activeTab === "running" && (
          <div className="space-y-4 sm:space-y-5">
            <div className="space-y-1">
              <p className={PAGE_EYEBROW_CLASS}>Pengaturan Display Masjid</p>
              <h1 className={PAGE_TITLE_CLASS} style={FONT_DISPLAY_STYLE}>
                Running Text
              </h1>
              <p className={PAGE_SUBTITLE_CLASS}>
                Teks berjalan yang tampil di bagian bawah (footer) layar TV.
              </p>
            </div>

            <PengaturanKecepatanRunningText isSuperAdmin={isSuperAdmin} />

            <form
              onSubmit={tambahRunning}
              className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-4 sm:p-6 shadow-md space-y-3"
            >
              <div className="flex items-center justify-between pb-2.5 border-b border-[#0B2545]/10">
                <h2 className={SECTION_TITLE_CLASS} style={FONT_DISPLAY_STYLE}>
                  Tambah Teks Berjalan (Footer TV)
                </h2>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  required
                  placeholder="Ketik teks berjalan baru untuk Masjid Asy-Syifa'..."
                  value={teksRun}
                  onChange={(e) => setTeksRun(e.target.value)}
                  className={INPUT_CLASS + " flex-1"}
                />
                <button
                  type="submit"
                  disabled={savingRun}
                  className={
                    "w-full sm:w-auto bg-gradient-to-r from-[#4D92C6] via-[#3A7CB8] to-[#235F92] hover:brightness-105 disabled:opacity-70 text-white px-5 py-3 rounded-xl inline-flex items-center justify-center gap-1.5 shadow-md transition cursor-pointer shrink-0 " +
                    BTN_PRIMARY_TEXT_CLASS
                  }
                >
                  <Plus className="w-4 h-4" />
                  {savingRun ? "Menambah..." : "Tambah Teks"}
                </button>
              </div>
            </form>

            <div className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl overflow-hidden shadow-md">
              <div className="px-4 sm:px-5 py-3.5 border-b border-[#0B2545]/10 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className={CARD_TITLE_CLASS} style={FONT_DISPLAY_STYLE}>
                    Daftar Teks Berjalan Aktif
                  </h3>
                  <p className={CARD_SUBTITLE_CLASS + " mt-0.5"}>
                    Geser ikon pegangan atau gunakan panah untuk mengatur urutan tampil (pertama, kedua, ketiga, dst.) di layar TV.
                  </p>
                </div>
                <span className="text-[11px] sm:text-xs font-bold leading-none text-[#1B5E94] bg-[#4688BD]/15 px-2.5 py-1.5 rounded-full shrink-0 tabular-nums">
                  {reorderingRun ? "Menyimpan..." : runningList.length + " item"}
                </span>
              </div>

              {runningList.length === 0 ? (
                <div
                  className={
                    "px-4 py-8 text-center text-[#334E68] " + BODY_TEXT_CLASS
                  }
                >
                  Belum ada teks berjalan. Layar TV akan menampilkan teks bawaan masjid.
                </div>
              ) : (
                <div className="divide-y divide-[#0B2545]/10">
                  {runningList.map((r, idx) => {
                    const sedangDiseret = dragRunIndex === idx;
                    const jadiTarget =
                      dragOverRunIndex === idx &&
                      dragRunIndex !== null &&
                      dragRunIndex !== idx;
                    return (
                      <div
                        key={r.id}
                        ref={(el) => {
                          runningRowRefs.current[idx] = el;
                        }}
                        className={
                          "px-3 sm:px-5 py-3.5 flex items-center justify-between gap-2 sm:gap-3 transition-all " +
                          (sedangDiseret
                            ? "bg-[#E6F1FA]/90 opacity-65 scale-[0.99] shadow-inner"
                            : jadiTarget
                            ? "bg-[#8CC0EB]/25 ring-2 ring-inset ring-[#1B5E94]"
                            : "hover:bg-[#F0EFE0]/60")
                        }
                      >
                        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                          <button
                            type="button"
                            disabled={reorderingRun || runningList.length <= 1}
                            onPointerDown={(e) => handleRunningPointerDown(e, idx)}
                            onPointerMove={handleRunningPointerMove}
                            onPointerUp={(e) => akhiriDragRunning(e, false)}
                            onPointerCancel={(e) => akhiriDragRunning(e, true)}
                            title="Geser untuk mengubah urutan"
                            aria-label={"Geser urutan running text " + (idx + 1)}
                            className="p-1.5 -ml-1 rounded-lg text-[#4688BD] hover:text-[#1B5E94] hover:bg-[#8CC0EB]/25 disabled:opacity-30 cursor-grab active:cursor-grabbing touch-none select-none shrink-0"
                          >
                            <GripVertical className="w-5 h-5" />
                          </button>

                          <span
                            aria-label={"Urutan " + (idx + 1)}
                            title={"Urutan " + (idx + 1)}
                            className="w-7 h-7 rounded-full bg-[#4688BD]/15 text-[#1B5E94] text-xs font-bold leading-none flex items-center justify-center shrink-0 tabular-nums"
                          >
                            {idx + 1}
                          </span>

                          <span
                            className={
                              BODY_TEXT_CLASS +
                              " font-medium text-[#0B2545] break-words min-w-0"
                            }
                          >
                            {r.teks}
                          </span>
                        </div>

                        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={reorderingRun || idx === 0}
                            onClick={() => geserRunningItem(idx, idx - 1)}
                            title="Geser ke atas"
                            aria-label="Geser ke atas"
                            className="p-1.5 rounded-lg text-[#1B5E94] hover:bg-[#8CC0EB]/25 disabled:opacity-30 transition cursor-pointer"
                          >
                            <ChevronUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={
                              reorderingRun || idx === runningList.length - 1
                            }
                            onClick={() => geserRunningItem(idx, idx + 1)}
                            title="Geser ke bawah"
                            aria-label="Geser ke bawah"
                            className="p-1.5 rounded-lg text-[#1B5E94] hover:bg-[#8CC0EB]/25 disabled:opacity-30 transition cursor-pointer"
                          >
                            <ChevronDown className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title="Hapus teks berjalan"
                            aria-label="Hapus teks berjalan"
                            onClick={() =>
                              hapusBaris("running_text", r.id, "running text")
                            }
                            className="p-1.5 rounded-lg text-[#D85F2A] hover:bg-[#FFF7ED] transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* FOOTER (HANYA DI BAGIAN PALING BAWAH HALAMAN) */}
      <footer className="relative z-10 w-full mt-auto pt-4">
        <div
          aria-hidden="true"
          className="absolute inset-0 backdrop-blur-sm pointer-events-none"
          style={FOOTER_GRADIENT_STYLE}
        />
        <div className="relative w-full px-4 sm:px-6 lg:px-8 py-3.5 text-center">
          <p className={FOOTER_TEXT_CLASS}>
            Masjid Asy-Syifa Muhammadiyah Lamongan | ©2026 Ahmad Farih Maulidan. All right reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
