export interface JadwalSholatHarian {
  subuh: string;
  syuruq: string;
  dzuhur: string;
  ashar: string;
  maghrib: string;
  isya: string;
  hijriah: string;
  masehi: string;
}

export interface LokasiKHGT {
  lat: number;
  lng: number;
  display_name: string;
}

const BASE_API = "https://api-khgt.muhammadiyah.or.id/api";

function ambilJam(val: unknown): string {
  if (typeof val !== "string") return "--:--";
  const match = val.match(/(\d{2}:\d{2})/);
  return match ? match[1] : val.slice(0, 5);
}

export async function cariLokasiKHGT(keyword: string): Promise<LokasiKHGT[]> {
  const res = await fetch(`${BASE_API}/sholat/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q: keyword }),
  });
  if (!res.ok) return [];
  const json = await res.json();
  const list = Array.isArray(json?.data) ? json.data : [];
  return list.map((item: Record<string, unknown>) => ({
    lat: Number(item.lat),
    lng: Number(item.lng),
    display_name: String(item.display_name || item.name || "Lokasi Tanpa Nama"),
  }));
}

export async function fetchJadwalKHGT(
  lat: number,
  lng: number,
  tanggalISO: string
): Promise<JadwalSholatHarian | null> {
  const cacheKey = `khgt_cache_${lat}_${lng}_${tanggalISO}`;

  try {
    const [resSholat, resCal] = await Promise.all([
      fetch(`${BASE_API}/sholat/schedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lat,
          lng,
          date: tanggalISO,
          mode: "daily",
        }),
      }),
      fetch(`${BASE_API}/calendar/today?date=${tanggalISO}`),
    ]);

    const jsonSholat = await resSholat.json();
    const jsonCal = resCal.ok ? await resCal.json() : null;

    const rawData = Array.isArray(jsonSholat?.data)
      ? jsonSholat.data[0]
      : jsonSholat?.data?.times || jsonSholat?.data || {};

    const times = rawData?.times || rawData?.jadwal || rawData;

    const hasil: JadwalSholatHarian = {
      subuh: ambilJam(times.subuh ?? times.fajr ?? times.Subuh ?? times.Fajr),
      syuruq: ambilJam(
        times.syuruq ??
          times.terbit ??
          times.sunrise ??
          times.Syuruq ??
          times.Sunrise
      ),
      dzuhur: ambilJam(
        times.dzuhur ?? times.zuhur ?? times.dhuhr ?? times.Dzuhur ?? times.Dhuhr
      ),
      ashar: ambilJam(
        times.ashar ?? times.asar ?? times.asr ?? times.Ashar ?? times.Asr
      ),
      maghrib: ambilJam(times.maghrib ?? times.Maghrib),
      isya: ambilJam(times.isya ?? times.isha ?? times.Isya ?? times.Isha),
      hijriah:
        jsonCal?.data?.hijri_formatted ||
        rawData?.hijri_formatted ||
        "Kalender Hijriah KHGT",
      masehi:
        jsonCal?.data?.masehi_formatted ||
        new Date(tanggalISO).toLocaleDateString("id-ID", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        }),
    };

    if (typeof window !== "undefined" && hasil.subuh !== "--:--") {
      localStorage.setItem(cacheKey, JSON.stringify(hasil));
    }

    return hasil;
  } catch {
    if (typeof window !== "undefined") {
      const cached = localStorage.getItem(cacheKey);
      if (cached) return JSON.parse(cached) as JadwalSholatHarian;
    }
    return null;
  }
}
