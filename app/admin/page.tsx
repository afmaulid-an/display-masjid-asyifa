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
                      <div className="text-xs font-bold
