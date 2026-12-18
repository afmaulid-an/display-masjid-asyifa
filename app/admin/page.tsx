"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  supabase,
  PengaturanMasjid,
  Pengumuman,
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
  Tv,
} from "lucide-react";

type TransaksiKasRow = TransaksiKas & {
  uraian?: string | null;
  keterangan?: string | null;
};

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

export default function AdminMasjidPage() {
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [authError, setAuthError] = useState("");
  const [notif, setNotif] = useState("");

  const [tab, setTab] = useState<
    "pengaturan" | "pengumuman" | "running" | "media" | "kas"
  >("pengaturan");

  const [settings, setSettings] = useState<PengaturanMasjid>({
    id: 1,
    nama_masjid: "Masjid Asyifa",
    alamat: "Kota Lamongan, Kab. Lamongan, Jawa Timur",
    lokasi_nama: "Kota Lamongan, Jawa Timur",
    lat: -7.1190,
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

  const [pengumumanList, setPengumumanList] = useState<Pengumuman[]>([]);
  const [runningList, setRunningList] = useState<RunningText[]>([]);
  const [mediaList, setMediaList] = useState<MediaDisplay[]>([]);
  const [kasList, setKasList] = useState<TransaksiKas[]>([]);

  const [judulPeng, setJudulPeng] = useState("");
  const [isiPeng, setIsiPeng] = useState("");
  const [teksRun, setTeksRun] = useState("");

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

  const opsiKategori: readonly string[] =
    jenisKas === "pemasukan" ? KATEGORI_PEMASUKAN : KATEGORI_PENGELUARAN;

  const tampilkanNotif = (pesan: string) => {
    setNotif(pesan);
    setTimeout(() => setNotif(""), 3500);
  };

  const fetchSemua = useCallback(async () => {
    const [resSet, resPeng, resRun, resMed, resKas] = await Promise.all([
      supabase.from("pengaturan_masjid").select("*").eq("id", 1).single(),
      supabase.from("pengumuman").select("*").order("created_at", { ascending: false }),
      supabase.from("running_text").select("*").order("urutan", { ascending: true }),
      supabase.from("media_display").select("*").order("created_at", { ascending: false }),
      supabase.from("transaksi_kas").select("*").order("tanggal", { ascending: false }),
    ]);

    if (resSet.data) setSettings(resSet.data);
    if (resPeng.data) setPengumumanList(resPeng.data);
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
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setUserEmail(null);
  };

  const handleCariKota = async () => {
    if (!keywordKota.trim()) return;
    const res = await cariLokasiKHGT(keywordKota);
    setHasilKota(res);
  };

  const simpanPengaturan = async (e: React.FormEvent) => {
    e.preventDefault();
    await supabase.from("pengaturan_masjid").upsert(settings);
    tampilkanNotif("Pengaturan Masjid Asyifa & jadwal KHGT berhasil disimpan!");
  };

  const tambahPengumuman = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!judulPeng || !isiPeng) return;
    await supabase.from("pengumuman").insert({ judul: judulPeng, isi: isiPeng });
    setJudulPeng("");
    setIsiPeng("");
    fetchSemua();
    tampilkanNotif("Pengumuman ditambahkan ke layar TV.");
  };

  const tambahRunning = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teksRun) return;
    await supabase
      .from("running_text")
      .insert({ teks: teksRun, urutan: runningList.length + 1 });
    setTeksRun("");
    fetchSemua();
    tampilkanNotif("Running text ditambahkan.");
  };

  const tambahMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!judulMedia) return;
    setUploading(true);

    try {
      let finalUrl = urlYoutube;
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
      await supabase.from("media_display").insert({
        judul: judulMedia,
        tipe: tipeMedia,
        url_media: finalUrl,
      });

      setJudulMedia("");
      setUrlYoutube("");
      setFilePoster(null);
      fetchSemua();
      tampilkanNotif("Media poster/video berhasil ditayangkan.");
    } catch {
      tampilkanNotif("Gagal mengunggah media. Periksa ukuran file atau bucket Supabase.");
    } finally {
      setUploading(false);
    }
  };

  const tambahKas = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nominalKas) return;
    const { error } = await supabase.from("transaksi_kas").insert({
      tanggal: tglKas,
      jenis: jenisKas,
      kategori: kategoriKas,
      nominal: Number(nominalKas),
      keterangan: ketKas.trim(),
    });
    if (error) {
      tampilkanNotif("Gagal menyimpan transaksi: " + error.message);
      return;
    }
    setNominalKas("");
    setKetKas("");
    fetchSemua();
    tampilkanNotif("Transaksi kas disimpan & grafik TV diperbarui.");
  };

  if (!userEmail) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-2xl"
        >
          <h1 className="text-2xl font-bold text-white">Admin Masjid Asyifa</h1>
          <p className="text-sm text-slate-400">
            Masuk dengan akun Takmir / Administrator untuk mengatur layar TV Masjid Asyifa Lamongan.
          </p>
          {authError && (
            <div className="bg-rose-950 border border-rose-700 text-rose-200 text-sm p-3 rounded-xl">
              {authError}
            </div>
          )}
          <div>
            <label className="text-xs text-slate-400 block mb-1">Email</label>
            <input
              type="email"
              required
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white"
            />
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">Password</label>
            <input
              type="password"
              required
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white"
            />
          </div>
          <button
            type="submit"
            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 rounded-xl transition"
          >
            Masuk Dashboard Admin
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-white">
            Panel Administrator — Masjid Asyifa
          </h1>
          <p className="text-xs text-slate-400">Login sebagai: {userEmail}</p>
        </div>
        <div className="flex items-center gap-3">
          <a
            href="/"
            target="_blank"
            className="flex items-center gap-2 bg-emerald-700 hover:bg-emerald-600 px-4 py-2 rounded-xl text-sm font-semibold"
          >
            <Tv className="w-4 h-4" /> Buka Layar Display
          </a>
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 bg-slate-800 hover:bg-rose-800 px-4 py-2 rounded-xl text-sm"
          >
            <LogOut className="w-4 h-4" /> Keluar
          </button>
        </div>
      </div>

      {notif && (
        <div className="mt-4 flex items-center gap-2 bg-emerald-950 border border-emerald-600 text-emerald-200 px-4 py-3 rounded-xl text-sm">
          <CheckCircle2 className="w-5 h-5 text-emerald-400" /> {notif}
        </div>
      )}

      <div className="flex flex-wrap gap-2 my-6">
        {[
          { id: "pengaturan", label: "Identitas & Lokasi KHGT" },
          { id: "kas", label: "Keuangan & Grafik Kas" },
          { id: "media", label: "Poster & Video" },
          { id: "pengumuman", label: "Pengumuman Teks" },
          { id: "running", label: "Running Text" },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id as typeof tab)}
            className={
              "px-4 py-2 rounded-xl text-sm font-semibold transition " +
              (tab === item.id
                ? "bg-emerald-600 text-white"
                : "bg-slate-900 text-slate-400 hover:text-white")
            }
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "pengaturan" && (
        <form
          onSubmit={simpanPengaturan}
          className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-slate-400 block mb-1">Nama Masjid</label>
              <input
                type="text"
                value={settings.nama_masjid}
                onChange={(e) =>
                  setSettings({ ...settings, nama_masjid: e.target.value })
                }
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Alamat Lengkap Masjid</label>
              <input
                type="text"
                value={settings.alamat}
                onChange={(e) =>
                  setSettings({ ...settings, alamat: e.target.value })
                }
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2"
              />
            </div>
          </div>

          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
            <label className="text-xs font-bold uppercase text-emerald-400 block">
              Cari Titik Koordinat Kecamatan / Kelurahan (API KHGT Muhammadiyah)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Ketik kecamatan/kelurahan di Lamongan (misal: Lamongan, Babat, Paciran)..."
                value={keywordKota}
                onChange={(e) => setKeywordKota(e.target.value)}
                className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm"
              />
              <button
                type="button"
                onClick={handleCariKota}
                className="bg-emerald-600 hover:bg-emerald-500 px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-1.5"
              >
                <Search className="w-4 h-4" /> Cari
              </button>
            </div>
            {hasilKota.length > 0 && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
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
                    className="w-full text-left text-xs bg-slate-800 hover:bg-emerald-900/50 p-2.5 rounded-lg border border-slate-700"
                  >
                    <strong>{lok.display_name}</strong> ({lok.lat}, {lok.lng})
                  </button>
                ))}
              </div>
            )}
            <p className="text-xs text-slate-400">
              Lokasi Aktif: <strong className="text-white">{settings.lokasi_nama}</strong> | Lat: {settings.lat}, Lng: {settings.lng}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
            {[
              { key: "iqomah_subuh", label: "Iqomah Subuh (Mnt)" },
              { key: "iqomah_dzuhur", label: "Iqomah Dzuhur (Mnt)" },
              { key: "iqomah_ashar", label: "Iqomah Ashar (Mnt)" },
              { key: "iqomah_maghrib", label: "Iqomah Maghrib (Mnt)" },
              { key: "iqomah_isya", label: "Iqomah Isya (Mnt)" },
              { key: "durasi_slide_detik", label: "Durasi Slide (Detik)" },
            ].map((field) => (
              <div key={field.key}>
                <label className="text-[0.7rem] text-slate-400 block mb-1">
                  {field.label}
                </label>
                <input
                  type="number"
                  value={Number(settings[field.key as keyof PengaturanMasjid])}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      [field.key]: Number(e.target.value),
                    })
                  }
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm"
                />
              </div>
            ))}
          </div>

          <button
            type="submit"
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-6 py-2.5 rounded-xl"
          >
            Simpan Pengaturan
          </button>
        </form>
      )}

      {tab === "kas" && (
        <div className="space-y-6">
          <form
            onSubmit={tambahKas}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Tanggal</label>
                <input
                  type="date"
                  required
                  value={tglKas}
                  onChange={(e) => setTglKas(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Jenis</label>
                <select
                  value={jenisKas}
                  onChange={(e) => {
                    const jenisBaru = e.target.value as "pemasukan" | "debet";
                    setJenisKas(jenisBaru);
                    setKategoriKas(
                      jenisBaru === "pemasukan"
                        ? KATEGORI_PEMASUKAN[0]
                        : KATEGORI_PENGELUARAN[0]
                    );
                  }}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                >
                  <option value="pemasukan">Pemasukan (+)</option>
                  <option value="debet">Pengeluaran / Debet (-)</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Kategori</label>
                <select
                  value={kategoriKas}
                  onChange={(e) => setKategoriKas(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                >
                  {opsiKategori.map((kat) => (
                    <option key={kat} value={kat}>
                      {kat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Nominal (Rp)</label>
                <input
                  type="number"
                  required
                  min={1}
                  placeholder="500000"
                  value={nominalKas}
                  onChange={(e) => setNominalKas(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-9">
                <label className="text-xs text-slate-400 block mb-1">
                  Uraian / Keterangan
                </label>
                <input
                  type="text"
                  placeholder={
                    jenisKas === "pemasukan"
                      ? "Contoh: Infak Kotak Jumat Pekan ke-3"
                      : "Contoh: Kajian Rutin & Konsumsi / Tagihan Listrik & Air"
                  }
                  value={ketKas}
                  onChange={(e) => setKetKas(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="md:col-span-3">
                <button
                  type="submit"
                  className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2 px-4 rounded-xl text-sm flex items-center justify-center gap-1"
                >
                  <Plus className="w-4 h-4" /> Simpan
                </button>
              </div>
            </div>
          </form>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-x-auto">
            <table className="w-full text-left text-sm min-w-[640px]">
              <thead className="bg-slate-800 text-slate-300 text-xs uppercase">
                <tr>
                  <th className="p-3">Tanggal</th>
                  <th className="p-3">Jenis</th>
                  <th className="p-3">Kategori</th>
                  <th className="p-3">Uraian</th>
                  <th className="p-3">Nominal</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {kasList.map((k) => {
                  const row = k as TransaksiKasRow;
                  const uraianText =
                    (row.uraian && row.uraian.trim()) ||
                    (row.keterangan && row.keterangan.trim()) ||
                    "-";
                  return (
                    <tr key={k.id}>
                      <td className="p-3 whitespace-nowrap">{k.tanggal}</td>
                      <td className="p-3 whitespace-nowrap">
                        <span
                          className={
                            "px-2 py-0.5 rounded text-xs font-bold " +
                            (k.jenis === "pemasukan"
                              ? "bg-emerald-950 text-emerald-400"
                              : "bg-rose-950 text-rose-400")
                          }
                        >
                          {k.jenis === "pemasukan" ? "PEMASUKAN" : "PENGELUARAN"}
                        </span>
                      </td>
                      <td className="p-3 whitespace-nowrap">{k.kategori}</td>
                      <td className="p-3 text-slate-300 max-w-xs truncate" title={uraianText}>
                        {uraianText}
                      </td>
                      <td className="p-3 font-mono font-bold whitespace-nowrap">
                        {formatRupiah(Number(k.nominal) || 0)}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <button
                          onClick={async () => {
                            await supabase.from("transaksi_kas").delete().eq("id", k.id);
                            fetchSemua();
                          }}
                          className="text-rose-400 hover:text-rose-300"
                        >
                          <Trash2 className="w-4 h-4 inline" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "media" && (
        <div className="space-y-6">
          <form
            onSubmit={tambahMedia}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Judul Poster / Video</label>
                <input
                  type="text"
                  required
                  value={judulMedia}
                  onChange={(e) => setJudulMedia(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Tipe Konten</label>
                <select
                  value={tipeMedia}
                  onChange={(e) =>
                    setTipeMedia(e.target.value as "gambar" | "youtube")
                  }
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm"
                >
                  <option value="gambar">Upload Flyer / Poster Gambar</option>
                  <option value="youtube">Link Video YouTube</option>
                </select>
              </div>
            </div>

            {tipeMedia === "gambar" ? (
              <div>
                <label className="text-xs text-slate-400 block mb-1">
                  Pilih File Gambar (JPG/PNG - Otomatis Dikompres)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  required
                  onChange={(e) => setFilePoster(e.target.files?.[0] || null)}
                  className="text-sm text-slate-300"
                />
              </div>
            ) : (
              <div>
                <label className="text-xs text-slate-400 block mb-1">
                  URL Video YouTube
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://www.youtube.com/watch?v=..."
                  value={urlYoutube}
                  onChange={(e) => setUrlYoutube(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={uploading}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-2.5 rounded-xl text-sm flex items-center gap-2"
            >
              <Upload className="w-4 h-4" />
              {uploading ? "Mengunggah..." : "Tayangkan ke Display"}
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {mediaList.map((m) => (
              <div
                key={m.id}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <span className="text-[0.65rem] uppercase bg-slate-800 px-2 py-0.5 rounded text-emerald-400 font-bold">
                    {m.tipe}
                  </span>
                  <h3 className="font-bold text-white mt-2">{m.judul}</h3>
                  <p className="text-xs text-slate-400 truncate mt-1">{m.url_media}</p>
                </div>
                <button
                  onClick={async () => {
                    await supabase.from("media_display").delete().eq("id", m.id);
                    fetchSemua();
                  }}
                  className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1 self-end"
                >
                  <Trash2 className="w-4 h-4" /> Hapus
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "pengumuman" && (
        <div className="space-y-6">
          <form
            onSubmit={tambahPengumuman}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <div>
              <label className="text-xs text-slate-400 block mb-1">Judul Pengumuman</label>
              <input
                type="text"
                required
                placeholder="Misal: Petugas Khutbah Jumat Pekan Ini"
                value={judulPeng}
                onChange={(e) => setJudulPeng(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Isi Pengumuman</label>
              <textarea
                rows={3}
                required
                placeholder="Khatib: Ust. Ahmad Fauzi | Imam: Ust. Ridwan..."
                value={isiPeng}
                onChange={(e) => setIsiPeng(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-2.5 rounded-xl text-sm"
            >
              Tambah Pengumuman
            </button>
          </form>

          <div className="space-y-3">
            {pengumumanList.map((p) => (
              <div
                key={p.id}
                className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex justify-between items-start gap-4"
              >
                <div>
                  <h3 className="font-bold text-white">{p.judul}</h3>
                  <p className="text-sm text-slate-300 mt-1 whitespace-pre-line">{p.isi}</p>
                </div>
                <button
                  onClick={async () => {
                    await supabase.from("pengumuman").delete().eq("id", p.id);
                    fetchSemua();
                  }}
                  className="text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "running" && (
        <div className="space-y-6">
          <form
            onSubmit={tambahRunning}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex gap-3"
          >
            <input
              type="text"
              required
              placeholder="Ketik teks berjalan baru untuk Masjid Asyifa..."
              value={teksRun}
              onChange={(e) => setTeksRun(e.target.value)}
              className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm"
            />
            <button
              type="submit"
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-2 rounded-xl text-sm"
            >
              Tambah
            </button>
          </form>

          <div className="space-y-2">
            {runningList.map((r) => (
              <div
                key={r.id}
                className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex justify-between items-center"
              >
                <span className="text-sm text-slate-200">{r.teks}</span>
                <button
                  onClick={async () => {
                    await supabase.from("running_text").delete().eq("id", r.id);
                    fetchSemua();
                  }}
                  className="text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
