import { copThresholds, DHW_THRESHOLDS, type HeatingType } from "@/lib/cop";
import { getLang, locale, t, type Key } from "@/lib/i18n";

type Point = [number, number];
type Row = Record<string, number | string | null>;
type DeviceMessage = { code: string; timestamp: string; priority: string };
type WeeklyTips = { period_start: string; period_end: string; nl: string; de: string; en: string | null };
type Data = {
  latestTs: string | null;
  latest: Record<string, number>;
  messages: DeviceMessage[];
  tips: WeeklyTips | null;
  daily: Row[];
  monthly: Row[];
  series: Record<string, Point[]>;
  bucketSeconds: number;
};
type Series = { name: string; color: string; points: Point[] };
type Stack = { name: string; color: string; values: (number | null)[] };
type TipRow = { color?: string; label: string; value: string };
type Status = "good" | "warning" | "critical";

const SVG_NS = "http://www.w3.org/2000/svg";
const MARGIN = { top: 10, right: 16, bottom: 26, left: 40 };

let fmt1: Intl.NumberFormat;
let fmtCop: Intl.NumberFormat;
let fmtTime: Intl.DateTimeFormat;
let fmtDay: Intl.DateTimeFormat;
let fmtDayTime: Intl.DateTimeFormat;
let fmtMonth: Intl.DateTimeFormat;

function updateFormatters(): void {
  const loc = locale();
  fmt1 = new Intl.NumberFormat(loc, { maximumFractionDigits: 1 });
  fmtCop = new Intl.NumberFormat(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  fmtTime = new Intl.DateTimeFormat(loc, { hour: "2-digit", minute: "2-digit" });
  fmtDay = new Intl.DateTimeFormat(loc, { day: "numeric", month: "short" });
  fmtDayTime = new Intl.DateTimeFormat(loc, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  fmtMonth = new Intl.DateTimeFormat(loc, { month: "long", year: "numeric" });
}

let rangeDays = 7;
let data: Data | null = null;
let heatingType: HeatingType = "floor";

export function setHeatingType(type: HeatingType): void {
  heatingType = type;
  render();
}

const $ = (id: string): HTMLElement | null => document.getElementById(id);
const color = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

async function load(): Promise<void> {
  const res = await fetch(`/api/data?days=${rangeDays}`);
  if (res.status === 401 || res.redirected) {
    window.location.href = "/login";
    return;
  }
  if (!res.ok) {
    const meta = $("meta");
    if (meta) {
      meta.textContent = t("meta.failed");
      meta.setAttribute("role", "alert");
    }
    return;
  }
  $("meta")?.removeAttribute("role");
  data = (await res.json()) as Data;
  render();
}

export function render(): void {
  updateFormatters();
  if (!data || !$("summary")) return;
  const d = data;
  ($("meta") as HTMLElement).textContent = d.latestTs
    ? t("meta.last", { time: fmtDayTime.format(new Date(d.latestTs)) })
    : t("meta.none");
  renderSummary(d);
  renderTips(d);
  renderNow(d);
  renderMessages(d);
  renderDaily(d);
  renderSeries(d);
  renderTables(d);
  for (const button of document.querySelectorAll<HTMLButtonElement>("#range button")) {
    button.setAttribute("aria-pressed", String(Number(button.dataset.days) === rangeDays));
  }
}

function el(id: string): HTMLElement {
  return $(id) as HTMLElement;
}

function latest(d: Data, feature: string, property = "value"): number | undefined {
  const v = d.latest[`${feature}/${property}`];
  return typeof v === "number" ? v : undefined;
}

function ratio(a: number | undefined, b: number | undefined): number | undefined {
  return a !== undefined && b !== undefined && b > 0 ? a / b : undefined;
}

function sum(...values: (number | undefined)[]): number | undefined {
  return values.some((v) => v === undefined) ? undefined : values.reduce<number>((s, v) => s + (v ?? 0), 0);
}

function verdict(cop: number | undefined, good: number, ok: number): [Status, string, string] | null {
  if (cop === undefined) return null;
  if (cop >= good) return ["good", "✓", t("verdict.good")];
  if (cop >= ok) return ["warning", "!", t("verdict.ok")];
  return ["critical", "✕", t("verdict.bad")];
}

function renderSummary(d: Data): void {
  const rod = "heating.heatingRod.power.consumption.summary";

  // ViCare's electricity counters can lag days behind its heat counters, so heat and
  // electricity come from the measured daily totals instead.
  const last7 = completeDays(d).slice(-7);
  const today = localToday();
  const thisMonth = d.daily.filter((r) => String(r.date).startsWith(today.slice(0, 7)));
  const total = (rows: Row[], ...keys: string[]): number | undefined =>
    rows.length ? rows.reduce((s, r) => s + keys.reduce((k, key) => k + (num(r, key) ?? 0), 0), 0) : undefined;

  const heat7 = total(last7, "heat_heating");
  const power7 = total(last7, "power_heating");
  const rod7 = latest(d, `${rod}.heating`, "lastSevenDays");
  const cop7 = ratio(heat7, power7);
  const copDhw7 = ratio(total(last7, "heat_dhw"), total(last7, "power_dhw"));

  const heatMonth = total(thisMonth, "heat_heating", "heat_dhw");
  const powerMonth = total(thisMonth, "power_heating", "power_dhw");
  const rodMonth = sum(latest(d, `${rod}.heating`, "currentMonth"), latest(d, `${rod}.dhw`, "currentMonth"));
  const copMonth = ratio(heatMonth, powerMonth);

  const starts = latest(d, "heating.compressors.0.statistics", "starts");
  const hours = latest(d, "heating.compressors.0.statistics", "hours");
  const runPerStart = ratio(hours, starts);
  const rodStarts = latest(d, "heating.heatingRod.statistics", "starts");
  const rodHours = latest(d, "heating.heatingRod.statistics", "hours");

  const container = el("summary");
  container.replaceChildren();

  const outside7 = averageOutside(d) ?? latest(d, "heating.sensors.temperature.outside");
  const thresholds = outside7 === undefined ? undefined : copThresholds(heatingType, outside7);
  const hero = tile(container, t("tile.cop7"), cop7 === undefined ? "–" : fmtCop.format(cop7), [
    t("tile.cop7.sub", { heat: fmt1.format(heat7 ?? 0), power: fmt1.format(power7 ?? 0) }),
    rod7 ? t("tile.rodUsed", { kwh: fmt1.format(rod7) }) : t("tile.rodUnused"),
    ...(thresholds && outside7 !== undefined
      ? [t("cop.verdictSub", { good: fmtCop.format(thresholds.good), temp: fmt1.format(outside7), type: t(`heating.${heatingType}`) })]
      : []),
  ]);
  hero.classList.add("hero");
  if (thresholds) addBadge(hero, verdict(cop7, thresholds.good, thresholds.ok));

  const dhw = tile(container, t("tile.copDhw"), copDhw7 === undefined ? "–" : fmtCop.format(copDhw7), [t("tile.copDhw.sub")]);
  addBadge(dhw, verdict(copDhw7, DHW_THRESHOLDS.good, DHW_THRESHOLDS.ok));

  tile(container, t("tile.copMonth"), copMonth === undefined ? "–" : fmtCop.format(copMonth), [
    t("tile.copMonth.sub", { heat: fmt1.format(heatMonth ?? 0), power: fmt1.format(powerMonth ?? 0) }),
  ]);
  tile(container, t("tile.rodMonth"), rodMonth === undefined ? "–" : `${fmt1.format(rodMonth)} kWh`, [
    t("tile.rodMonth.sub1"),
    t("tile.rodMonth.sub2", { starts: rodStarts ?? "–", hours: rodHours ?? "–" }),
  ]);
  tile(container, t("tile.runtime"), runPerStart === undefined ? "–" : t("tile.runtime.value", { hours: fmt1.format(runPerStart) }), [
    t("tile.runtime.sub", { starts: starts ?? "–", hours: hours ?? "–" }),
  ]);
}

function localToday(): string {
  return new Intl.DateTimeFormat("en-CA").format(new Date());
}

function completeDays(d: Data): Row[] {
  const today = localToday();
  return d.daily.filter((r) => String(r.date) < today);
}

function averageOutside(d: Data): number | undefined {
  const temps = completeDays(d)
    .slice(-7)
    .map((r) => num(r, "outside"))
    .filter((v): v is number => v !== null);
  return temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : undefined;
}

function tile(parent: HTMLElement, label: string, value: string, subs: string[]): HTMLElement {
  const card = document.createElement("div");
  card.className = "card";
  const labelEl = document.createElement("div");
  labelEl.className = "label";
  labelEl.textContent = label;
  const valueEl = document.createElement("div");
  valueEl.className = "value";
  valueEl.textContent = value;
  card.append(labelEl, valueEl);
  for (const text of subs) {
    const sub = document.createElement("div");
    sub.className = "sub";
    sub.textContent = text;
    card.append(sub);
  }
  parent.append(card);
  return card;
}

function addBadge(card: HTMLElement, result: [Status, string, string] | null): void {
  if (!result) return;
  const [status, icon, text] = result;
  const badge = document.createElement("span");
  badge.className = `badge ${status}`;
  const i = document.createElement("i");
  i.textContent = icon;
  badge.append(i, text);
  card.querySelector(".value")?.append(badge);
}

function renderTips(d: Data): void {
  const container = el("tips");
  container.replaceChildren();
  if (!d.tips) {
    empty(container, t("tips.none"));
    return;
  }
  const period = document.createElement("div");
  period.className = "label";
  period.textContent = t("tips.period", {
    from: fmtDay.format(parseDate(d.tips.period_start)),
    to: fmtDay.format(parseDate(d.tips.period_end)),
  });
  const text = document.createElement("div");
  text.className = "tips-text";
  const lang = getLang();
  text.textContent = lang === "de" ? d.tips.de : lang === "en" ? (d.tips.en ?? d.tips.nl) : d.tips.nl;
  container.append(period, text);
}

function renderNow(d: Data): void {
  const powerIn = latest(d, "heating.power.consumption.current");
  const heatOut = latest(d, "heating.heat.production.current");
  const items: [Key, number | undefined, string][] = [
    ["now.outside", latest(d, "heating.sensors.temperature.outside"), "°C"],
    ["now.supply", latest(d, "heating.secondaryCircuit.sensors.temperature.supply"), "°C"],
    ["now.return", latest(d, "heating.sensors.temperature.return"), "°C"],
    ["now.dhw", latest(d, "heating.dhw.sensors.temperature.dhwCylinder"), "°C"],
    ["now.power", powerIn, "kW"],
    ["now.heat", heatOut, "kW"],
    ["now.cop", ratio(heatOut, powerIn), ""],
    ["now.compressor", latest(d, "heating.compressors.0.speed.current"), t("unit.rps")],
  ];
  const container = el("now");
  container.replaceChildren();
  for (const [key, value, unit] of items) {
    const row = document.createElement("div");
    const b = document.createElement("b");
    b.textContent = value === undefined ? "–" : `${fmt1.format(value)} ${unit}`.trim();
    row.append(t(key), b);
    container.append(row);
  }
}

function renderMessages(d: Data): void {
  const container = el("messages");
  container.replaceChildren();
  if (d.messages.length === 0) {
    empty(container, t("msg.none"));
    return;
  }
  const list = document.createElement("div");
  list.className = "now";
  for (const m of d.messages) {
    const row = document.createElement("div");
    const label = document.createElement("span");
    const known = ["error", "warning", "service", "status", "info"].includes(m.priority);
    const priority = known ? t(`msg.priority.${m.priority}` as Key) : m.priority;
    label.textContent = `${m.code} · ${priority}`;
    if (!["status", "info"].includes(m.priority)) label.className = "alert";
    const time = document.createElement("b");
    time.textContent = m.timestamp ? fmtDayTime.format(new Date(m.timestamp)) : "–";
    row.append(label, time);
    list.append(row);
  }
  const note = document.createElement("p");
  note.className = "note";
  note.textContent = t("msg.note");
  container.append(list, note);
}

function num(row: Row, key: string): number | null {
  const v = row[key];
  return typeof v === "number" ? v : null;
}

function parseDate(date: string): Date {
  const [y, m, day] = date.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, day ?? 1);
}

function renderDaily(d: Data): void {
  const rows = completeDays(d);
  const labels = rows.map((r) => fmtDay.format(parseDate(String(r.date))));

  columnChart(el("chart-daily-power"), labels, [
    { name: t("series.heating"), color: color("--series-1"), values: rows.map((r) => num(r, "power_heating")) },
    { name: t("series.dhw"), color: color("--series-2"), values: rows.map((r) => num(r, "power_dhw")) },
    {
      name: t("series.rod"),
      color: color("--series-3"),
      values: rows.map((r) => (num(r, "rod_heating") ?? 0) + (num(r, "rod_dhw") ?? 0)),
    },
  ]);

  columnChart(
    el("chart-daily-rod"),
    labels,
    [
      { name: t("series.rodHeating"), color: color("--series-1"), values: rows.map((r) => num(r, "rod_heating")) },
      { name: t("series.rodDhw"), color: color("--series-2"), values: rows.map((r) => num(r, "rod_dhw")) },
    ],
    {
      allZeroMessage: t("chart.rod.none"),
      extraRows: (i) => {
        const outside = num(rows[i] ?? {}, "outside");
        return outside === null ? [] : [{ label: t("tip.outsideAvg"), value: `${fmt1.format(outside)} °C` }];
      },
    },
  );

  const dayPoints = (key: string): Point[] =>
    rows.flatMap((r) => {
      const v = num(r, key);
      return v === null ? [] : [[parseDate(String(r.date)).getTime(), v] as Point];
    });
  lineChart(
    el("chart-daily-cop"),
    [
      { name: t("series.heating"), color: color("--series-1"), points: dayPoints("cop_heating") },
      { name: t("series.dhw"), color: color("--series-2"), points: dayPoints("cop_dhw") },
    ],
    { digits: 1, unit: "", daily: true, gapMs: 2 * 86_400_000 },
  );

  scatterChart(
    el("chart-scatter"),
    (outside) => copThresholds(heatingType, outside),
    rows.flatMap((r) => {
      const x = num(r, "outside");
      const y = num(r, "cop_heating");
      return x === null || y === null ? [] : [{ x, y, label: fmtDay.format(parseDate(String(r.date))) }];
    }),
  );
}

function renderSeries(d: Data): void {
  const gapMs = d.bucketSeconds * 1000 * 4;
  lineChart(
    el("chart-temps"),
    [
      { name: t("series.supply"), color: color("--series-1"), points: d.series.supply ?? [] },
      { name: t("series.dhw"), color: color("--series-2"), points: d.series.dhw ?? [] },
      { name: t("series.outside"), color: color("--series-3"), points: d.series.outside ?? [] },
    ],
    { digits: 1, unit: "°C", daily: false, gapMs },
  );
  lineChart(
    el("chart-power"),
    [
      { name: t("series.heatOut"), color: color("--series-1"), points: d.series.heatOut ?? [] },
      { name: t("series.powerIn"), color: color("--series-2"), points: d.series.powerIn ?? [] },
    ],
    { digits: 2, unit: "kW", daily: false, gapMs, zero: true },
  );
}

function renderTables(d: Data): void {
  const cop = (heat: number | null, power: number | null): string =>
    heat !== null && power ? fmtCop.format(heat / power) : "–";
  const kwh = (v: number | null): string => (v === null ? "–" : fmt1.format(v));
  const energyHeaders: Key[] = ["table.heatH", "table.powerH", "table.copH", "table.heatD", "table.powerD", "table.copD", "table.rod"];
  const energyCells = (r: Row) => [
    kwh(num(r, "heat_heating")),
    kwh(num(r, "power_heating")),
    cop(num(r, "heat_heating"), num(r, "power_heating")),
    kwh(num(r, "heat_dhw")),
    kwh(num(r, "power_dhw")),
    cop(num(r, "heat_dhw"), num(r, "power_dhw")),
    kwh((num(r, "rod_heating") ?? 0) + (num(r, "rod_dhw") ?? 0)),
  ];

  table(
    el("monthly"),
    [t("table.month"), ...energyHeaders.map((k) => t(k))],
    [...d.monthly].reverse().map((r) => [fmtMonth.format(parseDate(`${r.month}-01`)), ...energyCells(r)]),
  );

  table(
    el("daily-table"),
    [t("table.day"), t("table.outside"), ...energyHeaders.map((k) => t(k))],
    [...d.daily].reverse().map((r) => [fmtDay.format(parseDate(String(r.date))), kwh(num(r, "outside")), ...energyCells(r)]),
  );
}

function table(container: HTMLElement, headers: string[], rows: string[][]): void {
  container.replaceChildren();
  if (rows.length === 0) {
    empty(container, t("empty.table"));
    return;
  }
  const tableEl = document.createElement("table");
  const head = tableEl.createTHead().insertRow();
  for (const h of headers) {
    const th = document.createElement("th");
    th.textContent = h;
    head.append(th);
  }
  const body = tableEl.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const cell of row) tr.insertCell().textContent = cell;
  }
  container.append(tableEl);
}

// ---------- chart primitives ----------

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
  parent?: Element,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  parent?.append(node);
  return node;
}

function empty(container: HTMLElement, message: string): void {
  const div = document.createElement("div");
  div.className = "empty";
  div.textContent = message;
  container.append(div);
}

function legend(container: HTMLElement, items: { name: string; color: string }[], box = false): void {
  if (items.length < 2) return;
  const div = document.createElement("div");
  div.className = "legend";
  for (const item of items) {
    const span = document.createElement("span");
    const i = document.createElement("i");
    if (box) i.className = "box";
    i.style.background = item.color;
    span.append(i, item.name);
    div.append(span);
  }
  container.append(div);
}

function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const raw = (max - min) / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
  const ticks: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= Math.ceil(max / step) * step + step / 2; v += step) {
    ticks.push(Number(v.toFixed(10)));
  }
  return ticks;
}

function createFrame(container: HTMLElement, height: number) {
  const width = Math.max(200, container.clientWidth);
  const title = container.closest(".card")?.querySelector("h3")?.textContent ?? "";
  const svg = svgEl("svg", { width, height, role: "img", "aria-label": `${title}. ${t("chart.tableHint")}` }, container);
  svg.style.touchAction = "pan-y";
  const innerW = width - MARGIN.left - MARGIN.right;
  const innerH = height - MARGIN.top - MARGIN.bottom;
  return { svg, width, height, innerW, innerH };
}

function yAxis(svg: SVGSVGElement, ticks: number[], y: (v: number) => number, innerW: number): void {
  const step = ticks.length > 1 ? (ticks[1] as number) - (ticks[0] as number) : 1;
  const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  for (const t of ticks) {
    svgEl("line", {
      x1: MARGIN.left, x2: MARGIN.left + innerW, y1: y(t), y2: y(t),
      stroke: color("--grid"), "stroke-width": 1, "shape-rendering": "crispEdges",
    }, svg);
    const label = svgEl("text", { x: MARGIN.left - 8, y: y(t) + 4, "text-anchor": "end" }, svg);
    label.textContent = new Intl.NumberFormat(locale(), { maximumFractionDigits: digits }).format(t);
  }
}

function xLabel(svg: SVGSVGElement, x: number, text: string, height: number, anchor = "middle"): void {
  const label = svgEl("text", { x, y: height - 6, "text-anchor": anchor }, svg);
  label.textContent = text;
}

type Tooltip = {
  show: (title: string, rows: TipRow[], x: number, y: number) => void;
  hide: () => void;
  onHide: (callback: () => void) => void;
};

const tooltips = new Map<HTMLElement, Tooltip>();

function tooltip(container: HTMLElement): Tooltip {
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.hidden = true;
  tip.setAttribute("aria-hidden", "true");
  container.append(tip);
  const hideCallbacks: (() => void)[] = [];
  const api: Tooltip = {
    show(title, rows, x, y) {
      tip.replaceChildren();
      const t = document.createElement("div");
      t.className = "t";
      t.textContent = title;
      tip.append(t);
      for (const row of rows) {
        const r = document.createElement("div");
        r.className = "r";
        const i = document.createElement("i");
        if (row.color) i.style.background = row.color;
        const b = document.createElement("b");
        b.textContent = row.value;
        r.append(i, row.label, b);
        tip.append(r);
      }
      tip.hidden = false;
      const maxLeft = container.clientWidth - tip.offsetWidth;
      const left = x + 14 + tip.offsetWidth > container.clientWidth ? x - tip.offsetWidth - 14 : x + 14;
      tip.style.left = `${Math.max(0, Math.min(maxLeft, left))}px`;
      tip.style.top = `${Math.max(0, y - tip.offsetHeight / 2)}px`;
    },
    hide() {
      tip.hidden = true;
      for (const callback of hideCallbacks) callback();
    },
    onHide(callback) {
      hideCallbacks.push(callback);
    },
  };
  tooltips.set(container, api);
  return api;
}

function nearest(points: Point[], t: number): Point | undefined {
  let lo = 0;
  let hi = points.length - 1;
  if (hi < 0) return undefined;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((points[mid] as Point)[0] < t) lo = mid;
    else hi = mid;
  }
  const a = points[lo] as Point;
  const b = points[hi] as Point;
  return Math.abs(a[0] - t) <= Math.abs(b[0] - t) ? a : b;
}

function lineChart(
  container: HTMLElement,
  series: Series[],
  opts: { digits: number; unit: string; daily: boolean; gapMs: number; zero?: boolean },
): void {
  container.replaceChildren();
  const all = series.flatMap((s) => s.points);
  if (all.length < 2) {
    empty(container, t("empty.few"));
    return;
  }
  legend(container, series);
  const height = 230;
  const { svg, innerW, innerH } = createFrame(container, height);
  const ts = all.map((p) => p[0]);
  const vs = all.map((p) => p[1]);
  let tMin = Math.min(...ts);
  let tMax = Math.max(...ts);
  if (tMin === tMax) {
    tMin -= 3_600_000;
    tMax += 3_600_000;
  }
  const ticks = niceTicks(opts.zero ? Math.min(0, ...vs) : Math.min(...vs), Math.max(...vs));
  const yMin = ticks[0] as number;
  const yMax = ticks[ticks.length - 1] as number;
  const x = (t: number) => MARGIN.left + ((t - tMin) / (tMax - tMin)) * innerW;
  const y = (v: number) => MARGIN.top + innerH - ((v - yMin) / (yMax - yMin)) * innerH;

  yAxis(svg, ticks, y, innerW);
  const span = tMax - tMin;
  const tickCount = Math.max(2, Math.floor(innerW / 90));
  for (let i = 0; i <= tickCount; i++) {
    const t = tMin + (span * i) / tickCount;
    const text = !opts.daily && span <= 36 * 3_600_000 ? fmtTime.format(t) : fmtDay.format(t);
    xLabel(svg, x(t), text, height, i === 0 ? "start" : i === tickCount ? "end" : "middle");
  }

  for (const s of series) {
    let d = "";
    let prev: Point | undefined;
    for (const p of s.points) {
      d += `${!prev || p[0] - prev[0] > opts.gapMs ? "M" : "L"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`;
      prev = p;
    }
    svgEl("path", {
      d, fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round",
    }, svg);
    if (s.points.length === 1) {
      const p = s.points[0] as Point;
      svgEl("circle", { cx: x(p[0]), cy: y(p[1]), r: 4, fill: s.color, stroke: color("--surface-1"), "stroke-width": 2 }, svg);
    }
  }

  const cross = svgEl("line", { y1: MARGIN.top, y2: MARGIN.top + innerH, stroke: color("--axis"), "stroke-width": 1, visibility: "hidden" }, svg);
  const dots = series.map((s) =>
    svgEl("circle", { r: 4, fill: s.color, stroke: color("--surface-1"), "stroke-width": 2, visibility: "hidden" }, svg),
  );
  const tip = tooltip(container);
  const hit = svgEl("rect", { x: MARGIN.left, y: MARGIN.top, width: innerW, height: innerH, fill: "transparent" }, svg);
  const valueFmt = new Intl.NumberFormat(locale(), { minimumFractionDigits: opts.digits, maximumFractionDigits: opts.digits });

  const showAt = (event: PointerEvent) => {
    const box = svg.getBoundingClientRect();
    const px = event.clientX - box.left;
    const t = tMin + ((px - MARGIN.left) / innerW) * (tMax - tMin);
    const anchor = nearest(series.find((s) => s.points.length > 0)?.points ?? [], t);
    if (!anchor) return;
    const rows: TipRow[] = [];
    series.forEach((s, i) => {
      const p = nearest(s.points, anchor[0]);
      const dot = dots[i] as SVGCircleElement;
      if (!p || Math.abs(p[0] - anchor[0]) > opts.gapMs) {
        dot.setAttribute("visibility", "hidden");
        return;
      }
      dot.setAttribute("cx", String(x(p[0])));
      dot.setAttribute("cy", String(y(p[1])));
      dot.setAttribute("visibility", "visible");
      rows.push({ color: s.color, label: s.name, value: `${valueFmt.format(p[1])} ${opts.unit}`.trim() });
    });
    cross.setAttribute("x1", String(x(anchor[0])));
    cross.setAttribute("x2", String(x(anchor[0])));
    cross.setAttribute("visibility", "visible");
    const title = opts.daily ? fmtDay.format(anchor[0]) : fmtDayTime.format(anchor[0]);
    tip.show(title, rows, x(anchor[0]), event.clientY - box.top);
  };
  hit.addEventListener("pointerdown", showAt);
  hit.addEventListener("pointermove", showAt);
  hit.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && tip.hide());
  tip.onHide(() => {
    cross.setAttribute("visibility", "hidden");
    for (const dot of dots) dot.setAttribute("visibility", "hidden");
  });
}

function roundedTopRect(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

function columnChart(
  container: HTMLElement,
  labels: string[],
  stacks: Stack[],
  opts: { allZeroMessage?: string; extraRows?: (i: number) => TipRow[] } = {},
): void {
  container.replaceChildren();
  const totals = labels.map((_, i) => stacks.reduce((s, st) => s + (st.values[i] ?? 0), 0));
  if (labels.length === 0) {
    empty(container, t("empty.daily"));
    return;
  }
  if (totals.every((t) => t === 0)) {
    empty(container, opts.allZeroMessage ?? t("empty.daily"));
    return;
  }
  legend(container, stacks, true);
  const height = 230;
  const { svg, innerW, innerH } = createFrame(container, height);
  const ticks = niceTicks(0, Math.max(...totals));
  const yMax = ticks[ticks.length - 1] as number;
  const y = (v: number) => MARGIN.top + innerH - (v / yMax) * innerH;
  yAxis(svg, ticks, y, innerW);

  const band = innerW / labels.length;
  const barW = Math.max(3, Math.min(24, band * 0.6));
  const labelEvery = Math.ceil(56 / band);
  const tip = tooltip(container);

  labels.forEach((label, i) => {
    const cx = MARGIN.left + band * i + band / 2;
    const segments = stacks
      .map((st) => ({ st, v: st.values[i] ?? 0 }))
      .filter((seg) => seg.v > 0);
    let base = 0;
    segments.forEach((seg, j) => {
      const top = y(base + seg.v);
      const bottom = y(base) - (j > 0 ? 2 : 0);
      const h = Math.max(0, bottom - top);
      const isTop = j === segments.length - 1;
      if (isTop) svgEl("path", { d: roundedTopRect(cx - barW / 2, top, barW, h, 4), fill: seg.st.color }, svg);
      else svgEl("rect", { x: cx - barW / 2, y: top, width: barW, height: h, fill: seg.st.color }, svg);
      base += seg.v;
    });
    if (i % labelEvery === 0) xLabel(svg, cx, label, height);

    const hit = svgEl("rect", { x: cx - band / 2, y: MARGIN.top, width: band, height: innerH, fill: "transparent" }, svg);
    const showAt = (event: PointerEvent) => {
      const box = svg.getBoundingClientRect();
      const rows: TipRow[] = stacks.map((st) => ({ color: st.color, label: st.name, value: `${fmt1.format(st.values[i] ?? 0)} kWh` }));
      rows.push({ label: t("tip.total"), value: `${fmt1.format(totals[i] ?? 0)} kWh` });
      rows.push(...(opts.extraRows?.(i) ?? []));
      tip.show(label, rows, cx, event.clientY - box.top);
    };
    hit.addEventListener("pointerdown", showAt);
    hit.addEventListener("pointermove", showAt);
    hit.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && tip.hide());
  });
}

function scatterChart(
  container: HTMLElement,
  band: (outside: number) => { good: number; ok: number },
  points: { x: number; y: number; label: string }[],
): void {
  container.replaceChildren();
  if (points.length < 2) {
    empty(container, t("empty.scatter"));
    return;
  }
  const c = color("--series-1");
  const bandColor = color("--band");
  const type = t(`heating.${heatingType}`);
  legend(container, [
    { name: t("band.days"), color: c },
    { name: t("band.normal", { type }), color: bandColor },
  ], true);
  const height = 230;
  const { svg, innerW, innerH } = createFrame(container, height);
  const xTicks = niceTicks(Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x)));
  const x0 = xTicks[0] as number;
  const x1 = xTicks[xTicks.length - 1] as number;
  const bandEdges = [band(x0), band(x1)];
  const ys = [...points.map((p) => p.y), ...bandEdges.flatMap((b) => [b.good, b.ok])];
  const yTicks = niceTicks(Math.min(...ys), Math.max(...ys));
  const y0 = yTicks[0] as number;
  const y1 = yTicks[yTicks.length - 1] as number;
  const x = (v: number) => MARGIN.left + ((v - x0) / (x1 - x0)) * innerW;
  const y = (v: number) => MARGIN.top + innerH - ((v - y0) / (y1 - y0)) * innerH;
  yAxis(svg, yTicks, y, innerW);
  for (const t of xTicks) xLabel(svg, x(t), `${fmt1.format(t)}°`, height);

  const steps = 24;
  const samples = Array.from({ length: steps + 1 }, (_, i) => x0 + ((x1 - x0) * i) / steps);
  const upper = samples.map((v) => `${x(v).toFixed(1)},${y(band(v).good).toFixed(1)}`);
  const lower = samples.map((v) => `${x(v).toFixed(1)},${y(band(v).ok).toFixed(1)}`).reverse();
  svgEl("polygon", { points: [...upper, ...lower].join(" "), fill: bandColor }, svg);
  const right = band(x1);
  const goodLabel = svgEl("text", { x: MARGIN.left + innerW - 4, y: y(right.good) - 6, "text-anchor": "end", class: "direct" }, svg);
  goodLabel.textContent = `${t("band.good")} ↑`;
  const lowLabel = svgEl("text", { x: MARGIN.left + innerW - 4, y: y(right.ok) + 14, "text-anchor": "end", class: "direct" }, svg);
  lowLabel.textContent = `${t("band.low")} ↓`;

  const tip = tooltip(container);
  for (const p of points) {
    svgEl("circle", { cx: x(p.x), cy: y(p.y), r: 4, fill: c, stroke: color("--surface-1"), "stroke-width": 2 }, svg);
    const hit = svgEl("circle", { cx: x(p.x), cy: y(p.y), r: 10, fill: "transparent" }, svg);
    hit.addEventListener("pointerenter", () =>
      tip.show(p.label, [
        { label: t("tip.outsideAvg"), value: `${fmt1.format(p.x)} °C` },
        { label: "COP", value: fmtCop.format(p.y) },
        { label: t("tip.normalRange"), value: `${fmtCop.format(band(p.x).ok)} – ${fmtCop.format(band(p.x).good)}` },
      ], x(p.x), y(p.y)),
    );
    hit.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && tip.hide());
  }
}

export function startDashboard(): () => void {
  const controller = new AbortController();
  const { signal } = controller;

  for (const button of document.querySelectorAll<HTMLButtonElement>("#range button")) {
    button.addEventListener(
      "click",
      () => {
        rangeDays = Number(button.dataset.days);
        void load();
      },
      { signal },
    );
  }

  let resizeTimer = 0;
  window.addEventListener(
    "resize",
    () => {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(render, 150);
    },
    { signal },
  );
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", render, { signal });
  document.addEventListener(
    "pointerdown",
    (event) => {
      for (const [container, tip] of tooltips) {
        if (!container.contains(event.target as Node)) tip.hide();
      }
    },
    { signal },
  );
  document.addEventListener("visibilitychange", () => !document.hidden && void load(), { signal });

  void load();
  const interval = window.setInterval(() => !document.hidden && void load(), 5 * 60_000);

  return () => {
    controller.abort();
    clearTimeout(resizeTimer);
    clearInterval(interval);
  };
}
