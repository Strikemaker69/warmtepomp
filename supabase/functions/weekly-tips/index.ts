import Anthropic from "npm:@anthropic-ai/sdk@1.14.0";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { notifyAll } from "../_shared/push.ts";

const CRON_SECRET = Deno.env.get("CRON_SECRET") ?? "";
const supabase = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const anthropic = new Anthropic();

const SETTING_PATTERN =
  /heating\.curve|temperature\.levels|operating\.programs\.(normal|reduced|comfort)Heating|operating\.modes\.active|dhw\.temperature|dhw\.operating\.modes\.active|hysteresis|summerEco|heatingRod|configuration\.|device\.variant|compressors\.0\.statistics/;

const HEATPUMP_DESCRIPTION =
  Deno.env.get("HEATPUMP_DESCRIPTION") || "a Viessmann air-to-water heat pump (model and settings are in the data)";

const SYSTEM_PROMPT = `You analyse a week of data from ${HEATPUMP_DESCRIPTION} for its owners, who are not installers.

Write a short weekly review with concrete, practical tips about settings they can change themselves in the ViCare app (heating curve slope/shift, room temperature setpoints, schedules, hot water temperature and mode, hysteresis). Rules:
- Start with a one-sentence verdict on how efficient the week was (COP for heating and hot water, use of the electric heater), compared with the previous week if data allows.
- Give at most three tips, ordered by expected impact. Each tip names the setting, the current value, the suggested value, and why, based on the numbers provided. Suggest small steps (e.g. curve slope -0.1, hot water -2 °C).
- Only suggest changes that the data supports. If everything looks good, say so and give no tips.
- Never suggest disabling legionella/hygiene protection, frost protection, or anything that needs an installer password; say "ask your installer" for those.
- Clearly separate observations (facts from the data) from suggestions. Note when data is incomplete (e.g. first days of logging, counters that look inconsistent).
- Plain text with short paragraphs and "- " bullets, no markdown headings, at most about 200 words per language.
- Write the same content three times: in Dutch ("nl"), German ("de") and English ("en"). Use "jullie"/"ihr"/"you" (informal).`;

const OUTPUT_SCHEMA = {
  type: "object",
  properties: { nl: { type: "string" }, de: { type: "string" }, en: { type: "string" } },
  required: ["nl", "de", "en"],
  additionalProperties: false,
};

async function collectData() {
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [daily, monthly, latest, week, previousTips] = await Promise.all([
    supabase.from("daily_summary").select("*").gte("date", since).order("date"),
    supabase.from("monthly_summary").select("*").order("month"),
    supabase.from("latest_snapshot").select("ts, values, messages").single(),
    supabase
      .from("measurements")
      .select("ts, outside, supply, return_temp, dhw, power_in, heat_out, compressor_starts, compressor_hours, rod_starts, rod_hours, defrosting")
      .gte("ts", weekAgo)
      .order("ts"),
    supabase.from("weekly_tips").select("created_at, nl").order("created_at", { ascending: false }).limit(1),
  ]);
  for (const r of [daily, monthly, latest, week, previousTips]) if (r.error) throw r.error;

  const rows = week.data ?? [];
  const first = rows[0];
  const last = rows[rows.length - 1];
  const avg = (key: string) => {
    const vs = rows.map((r) => r[key as keyof typeof r]).filter((v): v is number => typeof v === "number");
    return vs.length ? Math.round((vs.reduce((a, b) => a + b, 0) / vs.length) * 10) / 10 : null;
  };
  const delta = (key: "compressor_starts" | "compressor_hours" | "rod_starts" | "rod_hours") =>
    first && last && first[key] !== null && last[key] !== null ? (last[key] as number) - (first[key] as number) : null;

  const values = (latest.data?.values ?? {}) as Record<string, unknown>;
  const settings = Object.fromEntries(Object.entries(values).filter(([k]) => SETTING_PATTERN.test(k)));

  return {
    period: { from: first?.ts ?? null, to: last?.ts ?? null, samples: rows.length },
    lastSevenDays: {
      averages: {
        outside_c: avg("outside"),
        supply_c: avg("supply"),
        return_c: avg("return_temp"),
        dhw_c: avg("dhw"),
        power_in_kw: avg("power_in"),
        heat_out_kw: avg("heat_out"),
      },
      minOutside_c: rows.reduce<number | null>((m, r) => (r.outside !== null && (m === null || r.outside < m) ? r.outside : m), null),
      compressorStarts: delta("compressor_starts"),
      compressorHours: delta("compressor_hours"),
      heatingRodStarts: delta("rod_starts"),
      heatingRodHours: delta("rod_hours"),
      defrostSamples: rows.filter((r) => r.defrosting).length,
    },
    dailyEnergyKwh: daily.data,
    monthlyEnergyKwh: monthly.data,
    viessmannSummaries: Object.fromEntries(Object.entries(values).filter(([k]) => /summary|scop|spf/.test(k))),
    currentSettings: settings,
    deviceMessages: latest.data?.messages ?? [],
    previousReview: previousTips.data?.[0]?.nl ?? null,
  };
}

async function generateTips(): Promise<{ nl: string; de: string; en: string }> {
  const data = await collectData();
  const response = await anthropic.beta.messages.create({
    model: "claude-sonnet-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema: OUTPUT_SCHEMA } },
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `Heat pump data (JSON). Energy in kWh, temperatures in °C, settings as reported by the ViCare API (key = feature/property).\n\n${JSON.stringify(data)}`,
      },
    ],
  });
  if (response.stop_reason === "refusal") throw new Error(`Model refused: ${response.stop_details?.category ?? "unknown"}`);
  if (response.stop_reason === "max_tokens") throw new Error("Response truncated");
  const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const parsed = JSON.parse(text) as { nl: string; de: string; en: string };
  return parsed;
}

Deno.serve(async (req) => {
  if (!CRON_SECRET || req.headers.get("x-cron-secret") !== CRON_SECRET) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const tips = await generateTips();
    const end = new Date();
    const start = new Date(end.getTime() - 7 * 86_400_000);
    const { error } = await supabase.from("weekly_tips").insert({
      period_start: start.toISOString().slice(0, 10),
      period_end: end.toISOString().slice(0, 10),
      nl: tips.nl,
      de: tips.de,
      en: tips.en,
    });
    if (error) throw error;
    await notifyAll(
      supabase,
      {
        nl: { title: "Weekanalyse warmtepomp", body: tips.nl.split("\n")[0]!.slice(0, 160) },
        de: { title: "Wochenanalyse Wärmepumpe", body: tips.de.split("\n")[0]!.slice(0, 160) },
        en: { title: "Weekly heat pump review", body: tips.en.split("\n")[0]!.slice(0, 160) },
      },
      "weekly-tips",
    );
    return Response.json({ ok: true });
  } catch (error) {
    console.error(error);
    return Response.json({ ok: false, error: String(error) }, { status: 500 });
  }
});
