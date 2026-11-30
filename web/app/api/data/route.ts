import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

type SeriesRow = { t: string; outside: number | null; supply: number | null; dhw: number | null; power_in: number | null; heat_out: number | null };

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const days = Math.min(400, Math.max(1, Number(request.nextUrl.searchParams.get("days")) || 7));
  const bucketSeconds = Math.max(600, Math.round((days * 86_400) / 400));
  const since = new Date(Date.now() - days * 86_400_000).toISOString();

  const [latest, daily, monthly, series, tips] = await Promise.all([
    supabase.from("latest_snapshot").select("ts, values, messages").maybeSingle(),
    supabase.from("daily_summary").select("*").order("date"),
    supabase.from("monthly_summary").select("*").order("month"),
    supabase.rpc("measurement_series", { since, bucket_seconds: bucketSeconds }),
    supabase
      .from("weekly_tips")
      .select("period_start, period_end, nl, de, en")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const error = latest.error ?? daily.error ?? monthly.error ?? series.error ?? tips.error;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = (series.data ?? []) as SeriesRow[];
  const pick = (key: keyof Omit<SeriesRow, "t">): [number, number][] =>
    rows.flatMap((r) => (r[key] === null ? [] : [[Date.parse(r.t), Math.round((r[key] as number) * 100) / 100]]));

  const cop = (heat: number | null, power: number | null) => (heat !== null && power ? Math.round((heat / power) * 100) / 100 : null);

  return NextResponse.json({
    latestTs: latest.data?.ts ?? null,
    latest: latest.data?.values ?? {},
    messages: latest.data?.messages ?? [],
    tips: tips.data ?? null,
    daily: (daily.data ?? []).map((r) => ({
      ...r,
      cop_heating: cop(r.heat_heating, r.power_heating),
      cop_dhw: cop(r.heat_dhw, r.power_dhw),
    })),
    monthly: monthly.data ?? [],
    series: {
      outside: pick("outside"),
      supply: pick("supply"),
      dhw: pick("dhw"),
      powerIn: pick("power_in"),
      heatOut: pick("heat_out"),
    },
    bucketSeconds,
  });
}
