"use client";

import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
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
import {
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
} from "lucide-react";

type TransaksiKasRow = TransaksiKas & {
  uraian?: string | null;
  keterangan?: string | null;
};

type NotifState = {
  teks: string;
  tipe: "sukses" | "error";
} | null;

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

function extractYouTubeId(url: string): string | null {
  const regExp =
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
  const match = url.match(regExp);
  return match ? match[1] : null;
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

const INPUT_CLASS =
  "w-full bg-white/90 border border-[#8CC0EB]/80 rounded-xl px-3.5 py-2.5 text-sm text-[#0B2545] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#4688BD]/40 focus:border-[#4688BD] transition";

const LABEL_CLASS =
  "text-xs font-bold text-[#1E3A5F] block mb-1.5 tracking-wide";

export default function AdminMasjidPage() {
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [authError, setAuthError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [notif, setNotif] = useState<NotifState>(null);
  const notifTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<"pengaturan" | "kas" | "media" | "running">(
    "pengaturan"
  );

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

  const [keywordKota, setKeywordKota] = useState("Lamongan");
  const [hasilKota, setHasilKota] = useState<LokasiKHGT[]>([]);
  const [mencariKota, setMencariKota] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const [runningList, setRunningList] = useState<RunningText[]>([]);
  const [mediaList, setMediaList] = useState<MediaDisplay[]>([]);
  const [kasList, setKasList] = useState<TransaksiKas[]>([]);

  const [teksRun, setTeksRun] = useState("");
  const [savingRun, setSavingRun] = useState(false);

  const [judulMedia, setJudulMedia] = useState("");
  const [tipeMedia, setTipeMedia] = useState<"gambar" | "youtube">("gambar");
  const [urlYoutube, setUrlYoutube] = useState("");
  const [filePoster, setFilePoster] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const [tglKas, setTglKas] = useState(formatTanggalLokal(new Date()));
  const [jenisKas, setJenisKas] = useState<"pemasukan" | "debet">("pemasukan");
  const [kategoriKas, setKategoriKas] = useState<string>(KATEGORI_PEMASUKAN[0]);
  const [nominalKas, setNominalKas] = useState("");
  const [ketKas, setKetKas] = useState("");
  const [savingKas, setSavingKas] = useState(false);

  const opsiKategori: readonly string[] =
    jenisKas === "pemasukan" ? KATEGORI_PEMASUKAN : KATEGORI_PENGELUARAN;

  const ringkasanKas = useMemo(() => {
    let totalMasuk = 0;
    let totalKeluar = 0;
    kasList.forEach((t) => {
      const nom = Number(t.nominal) || 0;
      if (t.jenis === "pemasukan") totalMasuk += nom;
      else totalKeluar += nom;
    });
    return {
      totalMasuk,
      totalKeluar,
      saldoAkhir: totalMasuk - totalKeluar,
    };
  }, [kasList]);

  const tampilkanNotif = (teks: string, tipe: "sukses" | "error" = "sukses") => {
    if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
    setNotif({ teks, tipe });
    notifTimerRef.current = setTimeout(() => setNotif(null), 3800);
  };

  useEffect(() => {
    return () => {
      if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
    };
  }, []);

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

    if (resSet.data) setSettings(resSet.data);
    if (resRun.data) setRunningList(resRun.data);
    if (resMed.data) setMediaList(resMed.data);
    if (resKas.data) setKasList(resKas.data);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user?.email) {
        setUserEmail(data.session.user.email);
        fetchSemua();
      }
    });
  }, [fetchSemua]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setLoggingIn(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailInput,
        password: passwordInput,
      });
      if (error) {
        setAuthError("Email atau kata sandi salah.");
      } else if (data.user?.email) {
        setUserEmail(data.user.email);
        fetchSemua();
      }
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setUserEmail(null);
  };

  const handleCariKota = async () => {
    if (!keywordKota.trim()) return;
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
    setSavingSettings(true);
    try {
      const { error } = await supabase
        .from("pengaturan_masjid")
        .upsert(settings);
      if (error) {
        tampilkanNotif("Gagal menyimpan pengaturan: " + error.message, "error");
      } else {
        tampilkanNotif(
          "Pengaturan Masjid Asy-Syifa' & jadwal KHGT berhasil disimpan."
        );
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const tambahRunning = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teksRun.trim()) return;
    setSavingRun(true);
    try {
      const { error } = await supabase
        .from("running_text")
        .insert({ teks: teksRun.trim(), urutan: runningList.length + 1 });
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

  const tambahMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!judulMedia.trim()) return;
    if (tipeMedia === "gambar" && !filePoster) {
      tampilkanNotif("Silakan pilih file gambar terlebih dahulu.", "error");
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
      });
      if (insErr) throw insErr;

      setJudulMedia("");
      setUrlYoutube("");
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
    if (!nominalKas || Number(nominalKas) <= 0) return;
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
      <div className="relative min-h-screen flex items-center justify-center p-4 overflow-hidden">
        <div
          aria-hidden="true"
          className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: "url('/masjid4.jpeg')" }}
        />
        <div
          aria-hidden="true"
          className="fixed inset-0 z-0 bg-[#F0EFE0]/80 backdrop-blur-sm"
        />

        <form
          onSubmit={handleLogin}
          className="relative z-10 w-full max-w-md bg-white/85 backdrop-blur-md border border-[#8CC0EB] rounded-3xl p-7 sm:p-8 space-y-5 shadow-2xl"
        >
          <div className="flex flex-col items-center text-center">
            <img
              src="/logo-masjid.png"
              alt="Logo Masjid Asy-Syifa' Muhammadiyah Lamongan"
              className="h-16 w-auto object-contain mix-blend-multiply mb-3"
            />
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#4688BD]/15 text-[#1B5E94] text-[11px] font-bold uppercase tracking-wider">
              Panel Administrator
            </span>
            <p className="text-sm text-[#334E68] mt-2">
              Masuk dengan akun Takmir untuk mengelola layar TV Masjid Asy-Syifa&apos; Lamongan.
            </p>
          </div>

          {authError && (
            <div className="flex items-center gap-2 bg-[#FFF7ED] border border-[#FED7AA] text-[#C2410C] text-sm p-3 rounded-xl font-medium">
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
            className="w-full bg-gradient-to-r from-[#4D92C6] via-[#3A7CB8] to-[#235F92] hover:brightness-105 disabled:opacity-70 text-white font-bold py-3 rounded-xl shadow-lg transition cursor-pointer"
          >
            {loggingIn ? "Memeriksa akun..." : "Masuk Dashboard Admin"}
          </button>
        </form>
      </div>
    );
  }

  const daftarTab = [
    {
      id: "pengaturan" as const,
      label: "Identitas & KHGT",
      icon: Settings,
      count: null as number | null,
    },
    {
      id: "kas" as const,
      label: "Keuangan & Grafik Kas",
      icon: Wallet,
      count: kasList.length,
    },
    {
      id: "media" as const,
      label: "Poster & Video",
      icon: ImageIcon,
      count: mediaList.length,
    },
    {
      id: "running" as const,
      label: "Running Text",
      icon: ScrollText,
      count: runningList.length,
    },
  ];

  /* HALAMAN UTAMA ADMIN */
  return (
    <div className="relative min-h-screen text-[#0B2545] pb-12">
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

      {/* HEADER ATAS */}
      <header className="relative z-20 bg-gradient-to-r from-[#8CC0EB]/90 via-[#8CC0EB]/75 to-[#D9ECF9]/90 border-b border-[#4688BD]/30 backdrop-blur-md shadow-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/logo-masjid.png"
              alt="Logo Masjid Asy-Syifa' Muhammadiyah Lamongan"
              className="h-11 sm:h-12 w-auto object-contain mix-blend-multiply shrink-0"
            />
            <div className="hidden sm:block h-8 w-px bg-[#0B2545]/20 shrink-0" />
            <div className="min-w-0">
              <div
                className="text-sm sm:text-base font-bold text-[#0B2545] leading-tight"
                style={{
                  fontFamily: "var(--font-roboto-slab), Georgia, serif",
                }}
              >
                Panel Administrator
              </div>
              <div className="text-xs text-[#1E3A5F] truncate">
                {userEmail}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 bg-[#1B5E94] hover:bg-[#144770] text-white px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold shadow-md transition"
            >
              <Tv className="w-4 h-4" />
              <span>Buka Layar Display</span>
            </a>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 bg-white/80 hover:bg-[#FFF7ED] hover:text-[#C2410C] hover:border-[#FED7AA] border border-[#8CC0EB] text-[#0B2545] px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold shadow-sm transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* NOTIFIKASI */}
        {notif && (
          <div
            className={
              "flex items-center gap-2.5 px-4 py-3 rounded-2xl text-sm font-semibold shadow-md border backdrop-blur-md " +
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
            <span>{notif.teks}</span>
          </div>
        )}

        {/* RINGKASAN KAS MASJID (Selaras dengan TV Display) */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="bg-gradient-to-br from-[#4D92C6] via-[#3A7CB8] to-[#235F92] border border-white/40 rounded-2xl px-5 py-4 text-white shadow-lg flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white/90 uppercase tracking-wider">
                Saldo Kas Masjid
              </div>
              <div
                className="text-xl sm:text-2xl font-extrabold mt-1 tabular-nums truncate"
                style={{
                  fontFamily: "var(--font-roboto-slab), Georgia, serif",
                }}
              >
                {formatRupiah(ringkasanKas.saldoAkhir)}
              </div>
            </div>
            <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5 text-white" />
            </div>
          </div>

          <div className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl px-5 py-4 shadow-md flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#19876A] uppercase tracking-wider">
                Total Pemasukan
              </div>
              <div
                className="text-xl sm:text-2xl font-extrabold text-[#0B2545] mt-1 tabular-nums truncate"
                style={{
                  fontFamily: "var(--font-roboto-slab), Georgia, serif",
                }}
              >
                {formatRupiah(ringkasanKas.totalMasuk)}
              </div>
            </div>
            <div className="w-11 h-11 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5 text-[#19876A]" />
            </div>
          </div>

          <div className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl px-5 py-4 shadow-md flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#D85F2A] uppercase tracking-wider">
                Total Pengeluaran
              </div>
              <div
                className="text-xl sm:text-2xl font-extrabold text-[#0B2545] mt-1 tabular-nums truncate"
                style={{
                  fontFamily: "var(--font-roboto-slab), Georgia, serif",
                }}
              >
                {formatRupiah(ringkasanKas.totalKeluar)}
              </div>
            </div>
            <div className="w-11 h-11 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center shrink-0">
              <TrendingDown className="w-5 h-5 text-[#D85F2A]" />
            </div>
          </div>
        </section>

        {/* NAVIGASI TAB */}
        <nav className="bg-white/75 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-1.5 shadow-sm flex flex-wrap gap-1.5">
          {daftarTab.map((item) => {
            const Icon = item.icon;
            const aktif = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={
                  "flex-1 min-w-[9.5rem] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer " +
                  (aktif
                    ? "bg-gradient-to-r from-[#4D92C6] to-[#235F92] text-white shadow-md"
                    : "text-[#1E3A5F] hover:bg-[#8CC0EB]/25 hover:text-[#0B2545]")
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
                {item.count !== null && (
                  <span
                    className={
                      "px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums " +
                      (aktif
                        ? "bg-white/25 text-white"
                        : "bg-[#4688BD]/15 text-[#1B5E94]")
                    }
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* TAB: IDENTITAS & LOKASI KHGT */}
        {tab === "pengaturan" && (
          <form onSubmit={simpanPengaturan} className="space-y-4">
            <div className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-5 sm:p-6 shadow-md space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b border-[#0B2545]/10">
                <Settings className="w-4 h-4 text-[#1B5E94]" />
                <h2
                  className="text-base font-bold text-[#0B2545]"
                  style={{
                    fontFamily: "var(--font-roboto-slab), Georgia, serif",
                  }}
                >
                  Identitas Masjid
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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

            <div className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-5 sm:p-6 shadow-md space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b border-[#0B2545]/10">
                <MapPin className="w-4 h-4 text-[#1B5E94]" />
                <h2
                  className="text-base font-bold text-[#0B2545]"
                  style={{
                    fontFamily: "var(--font-roboto-slab), Georgia, serif",
                  }}
                >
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
                  className="bg-[#1B5E94] hover:bg-[#144770] disabled:opacity-70 text-white px-5 py-2.5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer shrink-0"
                >
                  <Search className="w-4 h-4" />
                  {mencariKota ? "Mencari..." : "Cari Lokasi"}
                </button>
              </div>

              {hasilKota.length > 0 && (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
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
                      className="w-full text-left text-xs bg-[#F0EFE0]/80 hover:bg-[#8CC0EB]/30 p-3 rounded-xl border border-[#8CC0EB]/70 text-[#0B2545] transition cursor-pointer"
                    >
                      <strong className="text-[#0B2545]">
                        {lok.display_name}
                      </strong>{" "}
                      <span className="text-[#334E68]">
                        ({lok.lat}, {lok.lng})
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="bg-[#F0EFE0]/85 border border-[#8CC0EB]/60 rounded-xl px-4 py-2.5 text-xs text-[#1E3A5F] flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Lokasi Aktif:{" "}
                  <strong className="text-[#0B2545]">
                    {settings.lokasi_nama}
                  </strong>
                </span>
                <span className="font-mono text-[#334E68]">
                  Lat: {settings.lat} | Lng: {settings.lng}
                </span>
              </div>
            </div>

            <div className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-5 sm:p-6 shadow-md space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b border-[#0B2545]/10">
                <Clock className="w-4 h-4 text-[#1B5E94]" />
                <h2
                  className="text-base font-bold text-[#0B2545]"
                  style={{
                    fontFamily: "var(--font-roboto-slab), Georgia, serif",
                  }}
                >
                  Jeda Iqomah &amp; Durasi Slide
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                {[
                  { key: "iqomah_subuh", label: "Subuh (Mnt)" },
                  { key: "iqomah_dzuhur", label: "Dzuhur (Mnt)" },
                  { key: "iqomah_ashar", label: "Ashar (Mnt)" },
                  { key: "iqomah_maghrib", label: "Maghrib (Mnt)" },
                  { key: "iqomah_isya", label: "Isya (Mnt)" },
                  { key: "durasi_slide_detik", label: "Durasi Slide (Dtk)" },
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
                      className={INPUT_CLASS + " font-mono font-bold"}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="bg-gradient-to-r from-[#4D92C6] via-[#3A7CB8] to-[#235F92] hover:brightness-105 disabled:opacity-70 text-white font-bold px-6 py-3 rounded-xl inline-flex items-center gap-2 shadow-lg transition cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {savingSettings ? "Menyimpan..." : "Simpan Pengaturan"}
              </button>
            </div>
          </form>
        )}

        {/* TAB: KEUANGAN & GRAFIK KAS */}
        {tab === "kas" && (
          <div className="space-y-5">
            <form
              onSubmit={tambahKas}
              className="bg-white/80 backdrop-blur-md border border-[#8CC0EB]/80 rounded-2xl p-5 sm:p-6 shadow-md space-y-4"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#0B2545]/10">
                <h2
                  className="text-base font-bold text-[#0B2545]"
                  style={{
                    fontFamily: "var(--font-roboto-slab), Georgia, serif",
                  }}
                >
                  Catat Transaksi Kas Baru
                </h2>
                <span className="text-[11px] font-semibold text-[#1B5E94]">
                  Sinkron otomatis ke grafik TV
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
                    className={INPUT_CLASS + " font-mono font-bold"}
                  />
                  {Number(nominalKas) > 0 && (
                    <span className="block text-[11px] font-semibold text-[#1B5E94] mt-1">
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
