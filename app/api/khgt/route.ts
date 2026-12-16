import { NextRequest, NextResponse } from "next/server";

const BASE_API = "https://api-khgt.muhammadiyah.or.id/api";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, q, lat, lng, date } = body;

    if (action === "search") {
      const res = await fetch(`${BASE_API}/sholat/search`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ q }),
        cache: "no-store",
      });
      const data = await res.json();
      return NextResponse.json(data, { status: res.status });
    }

    if (action === "schedule") {
      const [resSholat, resCal] = await Promise.all([
        fetch(`${BASE_API}/sholat/schedule`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            lat: Number(lat),
            lng: Number(lng),
            date,
            mode: "daily",
            tz: 7,
          }),
          cache: "no-store",
        }),
        fetch(`${BASE_API}/calendar/today?date=${encodeURIComponent(date)}`, {
          headers: { Accept: "application/json" },
          cache: "no-store",
        }),
      ]);

      const sholat = await resSholat.json();
      const calendar = resCal.ok ? await resCal.json() : null;

      return NextResponse.json({ sholat, calendar });
    }

    return NextResponse.json({ error: "Action tidak valid" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: "Gagal terhubung ke server KHGT", detail: String(err) },
      { status: 500 }
    );
  }
}
