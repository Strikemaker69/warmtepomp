import { mkdir, writeFile } from "node:fs/promises";
import { fetchSnapshot, type Property } from "./features.ts";

const snapshot = await fetchSnapshot();

for (const { device, features } of snapshot) {
  console.log(`\n=== ${device.modelId} (${device.deviceType}, device ${device.id}, ${device.status}) ===`);
  for (const feature of features) {
    const values = Object.entries(feature.properties ?? {}).map(([name, p]) => `${name}=${formatValue(p)}`);
    if (feature.isEnabled && values.length > 0) console.log(`${feature.feature}: ${values.join(", ")}`);
  }
}

await mkdir(new URL("../data/", import.meta.url), { recursive: true });
const file = new URL(`../data/snapshot-${new Date().toISOString().replace(/[:.]/g, "-")}.json`, import.meta.url);
await writeFile(file, JSON.stringify(snapshot, null, 2));
console.log(`\nSaved ${file.pathname}`);

function formatValue(p: Property): string {
  const unit = p.unit ? ` ${p.unit}` : "";
  if (Array.isArray(p.value)) {
    const head = p.value.slice(0, 7).join("|");
    return `[${head}${p.value.length > 7 ? "|…" : ""}]${unit}`;
  }
  if (typeof p.value === "object" && p.value !== null) return JSON.stringify(p.value);
  return `${String(p.value)}${unit}`;
}
