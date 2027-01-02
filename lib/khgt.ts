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

function ambilJam(val: unknown): string {
  if (typeof val === "string") {
    const match = val.match(/(\d{1,2}:\d{2})/);
    if (match) {
      const [h, m] = match[1].split(":");
      return `${h.padStart(2, "0")}:${m}`;
    }
  }
  if (val && typeof val === "object") {
    const obj = val as Record<string, unknown>;
    return ambilJam(obj.time ?? obj.formatted ?? obj.waktu ?? obj.value);
  }
  return "--:--";
}

function cariFieldWaktu(
  obj: Record<string, unknown>,
  kandidat: string[]
): string {
  for (const key of Object.keys(obj)) {
    if (kandidat.includes(key.toLowerCase())) {
      const hasil = ambilJam(obj[key]);
      if (hasil !== "--:--") return hasil;
    }
  }
  return "--:--";
}

function isTeksHijriahValid(val: unknown): val is string {
  if (typeof val !== "string") return false;
  const bersih = val
    .replace(/\s*\(?\bKHGT\b\)?\s*/gi, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return bersih.length > 0 && bersih.toLowerCase() !== "kalender hijriah";
}

function ekstrakJadwalRekursif(
  node: unknown,
  tanggalISO: string,
  depth = 0
): Record<string, unknown> | null {
  if (!node || typeof node !== "object" || depth > 5) return null;

  if (Array.isArray(node)) {
    const cocokTanggal = node.find((item) => {
      if (!item || typeof item !== "object") return false;
      const rec = item as Record<string, unknown>;
      return String(rec.date || rec.tanggal || rec.gregorian || "").startsWith(
        tanggalISO
      );
    });
    return (
      ekstrakJadwalRekursif(cocokTanggal || node[0], tanggalISO, depth + 1) ||
      null
    );
  }

  const rec = node as Record<string, unknown>;
  const subuh = cariFieldWaktu(rec, ["subuh", "fajr", "shubuh"]);
  const maghrib = cariFieldWaktu(rec, ["maghrib", "magrib"]);

  if (subuh !== "--:--" && maghrib !== "--:--") {
    return rec;
  }

  for (const val of Object.values(rec)) {
    const ditemukan = ekstrakJadwalRekursif(val, tanggalISO, depth + 1);
    if (ditemukan) return ditemukan;
  }

  return null;
}

export async function cariLokasiKHGT(keyword: string): Promise<LokasiKHGT[]> {
  const res = await fetch("/api/khgt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "search", q: keyword }),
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
  const cacheKey = `khgt_v2_${lat}_${lng}_${tanggalISO}`;

  try {
    const res = await fetch("/api/khgt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "schedule",
        lat,
        lng,
        date: tanggalISO,
      }),
    });

    if (!res.ok) throw new Error("Gagal memuat API proxy KHGT");
    const { sholat: jsonSholat, calendar: jsonCal } = await res.json();

    const timesObj = ekstrakJadwalRekursif(jsonSholat, tanggalISO) || {};

    const kandidatHijriah = [
      timesObj.hijri,
      jsonCal?.data?.hijri_formatted,
      timesObj.hijri_formatted,
    ];
    const hijriahValid = kandidatHijriah.find(isTeksHijriahValid)?.trim();

    const hasil: JadwalSholatHarian = {
      subuh: cariFieldWaktu(timesObj, ["subuh", "fajr", "shubuh"]),
      syuruq: cariFieldWaktu(timesObj, [
        "syuruq",
        "terbit",
        "sunrise",
        "syuru",
      ]),
      dzuhur: cariFieldWaktu(timesObj, ["dzuhur", "zuhur", "dhuhr", "dhuhur"]),
      ashar: cariFieldWaktu(timesObj, ["ashar", "asar", "asr"]),
      maghrib: cariFieldWaktu(timesObj, ["maghrib", "magrib"]),
      isya: cariFieldWaktu(timesObj, ["isya", "isha"]),
      hijriah: hijriahValid || "Kalender Hijriah KHGT",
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
      let existingHijriValid = false;
      const existingRaw = localStorage.getItem(cacheKey);
      if (existingRaw) {
        try {
          const parsed = JSON.parse(existingRaw) as JadwalSholatHarian;
          existingHijriValid = isTeksHijriahValid(parsed.hijriah);
        } catch {
          existingHijriValid = false;
        }
      }
      if (hijriahValid || !existingHijriValid) {
        localStorage.setItem(cacheKey, JSON.stringify(hasil));
      }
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
