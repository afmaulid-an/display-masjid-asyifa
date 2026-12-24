import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export interface PengaturanMasjid {
  id: number;
  nama_masjid: string;
  alamat: string;
  lokasi_nama: string;
  lat: number;
  lng: number;
  iqomah_subuh: number;
  iqomah_dzuhur: number;
  iqomah_ashar: number;
  iqomah_maghrib: number;
  iqomah_isya: number;
  durasi_slide_detik: number;
  kecepatan_running_text?: number;
}

export interface Pengumuman {
  id: string;
  judul: string;
  isi: string;
  aktif: boolean;
  created_at: string;
}

export interface RunningText {
  id: string;
  teks: string;
  urutan: number;
  aktif: boolean;
}

export interface MediaDisplay {
  id: string;
  judul: string;
  tipe: "gambar" | "youtube" | "video_mp4";
  url_media: string;
  aktif: boolean;
  created_at: string;
}

export interface TransaksiKas {
  id: string;
  tanggal: string;
  jenis: "pemasukan" | "debet";
  uraian?: string | null;
  kategori?: string | null;
  nominal: number;
  keterangan: string | null;
  created_at: string;
}

export function formatRupiah(angka: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(angka);
}

export const KATEGORI_PEMASUKAN = [
  "Kotak Infak",
  "Infak Online",
  "Sewa Hall",
  "Donatur",
] as const;

export const KATEGORI_PENGELUARAN = [
  "Kegiatan Masjid",
  "Operasional",
  "Sosial & Dakwah",
] as const;
