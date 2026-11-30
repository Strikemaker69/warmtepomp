export type HeatingType = "floor" | "radiators" | "mixed";

export const HEATING_TYPES: HeatingType[] = ["floor", "radiators", "mixed"];

// Annual averages for air-to-water heat pumps in the Fraunhofer ISE field test (existing homes).
export const FIELD_AVERAGE = { floor: 3.7, radiators: 3.1 };

export const DHW_THRESHOLDS = { good: 3, ok: 2.5 };

// Rough daily heating COP guide by average outside temperature: above "good" is good,
// between "ok" and "good" is normal, below "ok" is worth a look. Calibrated so the
// field-test annual averages fall in the normal range around 5 °C. "mixed" (floor heating and
// radiators in one house) sits halfway between the two.
const MODEL: Record<HeatingType, { base: number; slope: number; margin: number }> = {
  floor: { base: 3.8, slope: 0.08, margin: 0.6 },
  radiators: { base: 3.2, slope: 0.07, margin: 0.5 },
  mixed: { base: 3.5, slope: 0.075, margin: 0.55 },
};

export const GUIDE_TEMPERATURES = [-10, -5, 0, 5, 10];

const round1 = (v: number): number => Math.round(v * 10) / 10;

export function copThresholds(type: HeatingType, outside: number): { good: number; ok: number } {
  const { base, slope, margin } = MODEL[type];
  const good = base + slope * Math.max(-15, Math.min(15, outside));
  return { good: round1(good), ok: round1(good - margin) };
}

const STORAGE_KEY = "heatingType";

export function storedHeatingType(): HeatingType {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return HEATING_TYPES.find((type) => type === stored) ?? "floor";
  } catch {
    return "floor";
  }
}

export function storeHeatingType(type: HeatingType): void {
  try {
    localStorage.setItem(STORAGE_KEY, type);
  } catch {
    // Not persisted; the choice still applies to this page view.
  }
}
