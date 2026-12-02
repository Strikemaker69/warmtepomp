import { createClient } from "jsr:@supabase/supabase-js@2";
import { notifyAll } from "../_shared/push.ts";

const IAM_URL = "https://iam.viessmann-climatesolutions.com/idp/v3";
const API_URL = "https://api.viessmann-climatesolutions.com";
const CLIENT_ID = Deno.env.get("VICARE_CLIENT_ID") ?? "";
const CRON_SECRET = Deno.env.get("CRON_SECRET") ?? "";

const supabase = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

const MEASUREMENTS: Record<string, [feature: string, property: string]> = {
  outside: ["heating.sensors.temperature.outside", "value"],
  supply: ["heating.secondaryCircuit.sensors.temperature.supply", "value"],
  return_temp: ["heating.sensors.temperature.return", "value"],
  dhw: ["heating.dhw.sensors.temperature.dhwCylinder", "value"],
  power_in: ["heating.power.consumption.current", "value"],
  heat_out: ["heating.heat.production.current", "value"],
  flow: ["heating.sensors.volumetricFlow.allengra", "value"],
  compressor_speed: ["heating.compressors.0.speed.current", "value"],
  compressor_starts: ["heating.compressors.0.statistics", "starts"],
  compressor_hours: ["heating.compressors.0.statistics", "hours"],
  rod_starts: ["heating.heatingRod.statistics", "starts"],
  rod_hours: ["heating.heatingRod.statistics", "hours"],
  defrosting: ["heating.outdoor.defrosting", "active"],
  valve: ["heating.secondaryCircuit.valves.fourThreeWay", "current"],
};

const SUMMARIES: Record<string, string> = {
  "heating.power.consumption.summary.heating": "power.heating",
  "heating.power.consumption.summary.dhw": "power.dhw",
  "heating.power.consumption.summary.cooling": "power.cooling",
  "heating.heat.production.summary.heating": "heat.heating",
  "heating.heat.production.summary.dhw": "heat.dhw",
  "heating.heat.production.summary.cooling": "heat.cooling",
  "heating.heatingRod.power.consumption.summary.heating": "rod.heating",
  "heating.heatingRod.power.consumption.summary.dhw": "rod.dhw",
};

const QUIET_PRIORITIES = new Set(["status", "info"]);
const PRIORITY_LABEL: Record<string, { nl: string; de: string; en: string }> = {
  error: { nl: "storing", de: "Störung", en: "fault" },
  warning: { nl: "waarschuwing", de: "Warnung", en: "warning" },
  service: { nl: "servicemelding", de: "Wartungsmeldung", en: "service message" },
};

type Property = { value: unknown };
type Feature = { feature: string; properties: Record<string, Property> };
type Device = { id: string; deviceType: string };
type Installation = {
  id: number;
  address?: { geolocation?: { timeZone?: string } };
  gateways: { serial: string; devices: Device[] }[];
};
type DeviceMessage = { code: string; timestamp: string; priority: string };

async function accessToken(): Promise<string> {
  const { data, error } = await supabase.from("vicare_tokens").select("*").eq("id", 1).single();
  if (error) throw error;
  if (new Date(data.expires_at).getTime() - 60_000 > Date.now()) return data.access_token;

  const res = await fetch(`${IAM_URL}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, grant_type: "refresh_token", refresh_token: data.refresh_token }),
  });
  if (!res.ok) throw new Error(`Token refresh failed: ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number };
  const { error: saveError } = await supabase.from("vicare_tokens").upsert({
    id: 1,
    access_token: body.access_token,
    refresh_token: body.refresh_token ?? data.refresh_token,
    expires_at: new Date(Date.now() + body.expires_in * 1000).toISOString(),
  });
  if (saveError) throw saveError;
  return body.access_token;
}

async function apiGet<T>(path: string, token: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`GET ${path} failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

function localDate(ms: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(ms);
}

function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

async function getState<T>(key: string): Promise<T | null> {
  const { data } = await supabase.from("alert_state").select("value").eq("key", key).maybeSingle();
  return (data?.value as T | undefined) ?? null;
}

async function setState(key: string, value: unknown): Promise<void> {
  const { error } = await supabase.from("alert_state").upsert({ key, value });
  if (error) throw error;
}

function extractMessages(features: Feature[]): DeviceMessage[] {
  const messages: DeviceMessage[] = [];
  for (const feature of features) {
    if (!/^device\.messages\.\w+\.raw$/.test(feature.feature)) continue;
    const entries = feature.properties.entries?.value;
    if (!Array.isArray(entries)) continue;
    for (const entry of entries as Record<string, unknown>[]) {
      if (typeof entry.errorCode !== "string") continue;
      messages.push({
        code: entry.errorCode,
        timestamp: String(entry.timestamp ?? ""),
        priority: String(entry.priority ?? "unknown"),
      });
    }
  }
  return messages.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

async function alertOnChanges(rodStartsBefore: number | null, rodStartsNow: number | null, outside: number | null, messages: DeviceMessage[]) {
  if (rodStartsBefore !== null && rodStartsNow !== null && rodStartsNow > rodStartsBefore) {
    const temp = outside === null ? "–" : outside.toFixed(1);
    const tempComma = temp.replace(".", ",");
    await notifyAll(
      supabase,
      {
        nl: { title: "Elektrisch element aangeslagen", body: `Buiten ${tempComma} °C. Het element verwarmt direct elektrisch (COP 1).` },
        de: { title: "Heizstab eingeschaltet", body: `Außen ${tempComma} °C. Der Heizstab heizt direkt elektrisch (COP 1).` },
        en: { title: "Electric heater switched on", body: `Outside ${temp} °C. The backup heater heats directly with electricity (COP 1).` },
      },
      "heating-rod",
    );
  }

  const keys = messages.map((m) => `${m.code}|${m.timestamp}`);
  const seen = await getState<string[]>("seen_messages");
  if (seen) {
    const fresh = messages.filter((m) => !seen.includes(`${m.code}|${m.timestamp}`) && !QUIET_PRIORITIES.has(m.priority));
    if (fresh.length > 0) {
      const label = PRIORITY_LABEL[fresh[0]!.priority] ?? { nl: "melding", de: "Meldung", en: "message" };
      const codes = fresh.map((m) => m.code).join(", ");
      await notifyAll(
        supabase,
        {
          nl: { title: "Melding van de warmtepomp", body: `Nieuwe ${label.nl}: ${codes}` },
          de: { title: "Meldung der Wärmepumpe", body: `Neue ${label.de}: ${codes}` },
          en: { title: "Heat pump message", body: `New ${label.en}: ${codes}` },
        },
        "device-message",
      );
    }
  }
  await setState("seen_messages", keys);
}

async function record(): Promise<number> {
  const token = await accessToken();
  const { data: installations } = await apiGet<{ data: Installation[] }>(
    "/iot/v2/equipment/installations?includeGateways=true",
    token,
  );
  const installation = installations[0];
  if (!installation) throw new Error("No installation found");
  const gateway = installation.gateways.find((g) => g.devices.some((d) => d.deviceType === "heating"));
  const device = gateway?.devices.find((d) => d.deviceType === "heating");
  if (!gateway || !device) throw new Error("No heating device found");
  const timeZone = installation.address?.geolocation?.timeZone ?? "Europe/Amsterdam";

  const { data: features } = await apiGet<{ data: Feature[] }>(
    `/iot/v2/features/installations/${installation.id}/gateways/${gateway.serial}/devices/${device.id}/features`,
    token,
  );

  const values: Record<string, number | string> = {};
  for (const feature of features) {
    for (const [name, p] of Object.entries(feature.properties ?? {})) {
      const v = typeof p.value === "boolean" ? Number(p.value) : p.value;
      if (typeof v === "number" || typeof v === "string") values[`${feature.feature}/${name}`] = v;
    }
  }
  const numeric = (key: string): number | null => (typeof values[key] === "number" ? (values[key] as number) : null);
  const messages = extractMessages(features);

  const now = Date.now();
  const ts = new Date(now).toISOString();
  const measurement: Record<string, unknown> = { ts };
  for (const [column, [feature, property]] of Object.entries(MEASUREMENTS)) {
    const v = numeric(`${feature}/${property}`);
    measurement[column] = column === "defrosting" ? (v === null ? null : v === 1) : v;
  }

  const today = localDate(now, timeZone);
  const thisMonth = today.slice(0, 7);
  const daily: { date: string; metric: string; kwh: number }[] = [];
  const monthly: { month: string; metric: string; kwh: number }[] = [];
  for (const [feature, metric] of Object.entries(SUMMARIES)) {
    const day = numeric(`${feature}/currentDay`);
    const current = numeric(`${feature}/currentMonth`);
    const last = numeric(`${feature}/lastMonth`);
    if (day !== null) daily.push({ date: today, metric, kwh: day });
    if (current !== null) monthly.push({ month: thisMonth, metric, kwh: current });
    if (last !== null) monthly.push({ month: previousMonth(thisMonth), metric, kwh: last });
  }

  const { data: previous } = await supabase
    .from("measurements")
    .select("rod_starts")
    .order("ts", { ascending: false })
    .limit(1)
    .maybeSingle();

  const results = await Promise.all([
    supabase.from("measurements").insert(measurement),
    supabase.from("latest_snapshot").upsert({ id: 1, ts, time_zone: timeZone, values, messages }),
    supabase.from("daily_energy").upsert(daily),
    supabase.from("monthly_energy").upsert(monthly),
  ]);
  for (const { error } of results) if (error) throw error;

  try {
    await alertOnChanges(
      (previous?.rod_starts as number | null | undefined) ?? null,
      measurement.rod_starts as number | null,
      measurement.outside as number | null,
      messages,
    );
  } catch (error) {
    console.error("Alerting failed", error);
  }
  return Object.keys(values).length;
}

Deno.serve(async (req) => {
  if (!CRON_SECRET || req.headers.get("x-cron-secret") !== CRON_SECRET) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const count = await record();
    if (await getState<boolean>("recorder_failing")) await setState("recorder_failing", false);
    return Response.json({ ok: true, values: count });
  } catch (error) {
    console.error(error);
    try {
      if (!(await getState<boolean>("recorder_failing"))) {
        await setState("recorder_failing", true);
        await notifyAll(
          supabase,
          {
            nl: { title: "Warmtepomp niet bereikbaar", body: "Gegevens ophalen mislukt. Mogelijk is de ViCare-login verlopen: voer npm run relogin uit." },
            de: { title: "Wärmepumpe nicht erreichbar", body: "Datenabruf fehlgeschlagen. Eventuell ist die ViCare-Anmeldung abgelaufen: npm run relogin ausführen." },
            en: { title: "Heat pump unreachable", body: "Collecting data failed. The ViCare login may have expired: run npm run relogin." },
          },
          "recorder-failing",
        );
      }
    } catch (notifyError) {
      console.error("Failure alert failed", notifyError);
    }
    return Response.json({ ok: false, error: String(error) }, { status: 500 });
  }
});
