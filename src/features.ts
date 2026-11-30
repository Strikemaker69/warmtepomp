import { apiGet } from "./vicare.ts";

export type Device = { id: string; modelId: string; deviceType: string; status: string };
export type Property = { type: string; value: unknown; unit?: string };
export type Feature = { feature: string; isEnabled: boolean; properties: Record<string, Property> };
export type DeviceSnapshot = {
  installationId: number;
  gatewaySerial: string;
  timeZone: string;
  device: Device;
  features: Feature[];
};

type Installation = {
  id: number;
  address?: { geolocation?: { timeZone?: string } };
  gateways: { serial: string; devices: Device[] }[];
};

export async function fetchSnapshot(): Promise<DeviceSnapshot[]> {
  const { data: installations } = await apiGet<{ data: Installation[] }>(
    "/iot/v2/equipment/installations?includeGateways=true",
  );
  const snapshot: DeviceSnapshot[] = [];
  for (const installation of installations) {
    const timeZone = installation.address?.geolocation?.timeZone ?? "Europe/Amsterdam";
    for (const gateway of installation.gateways) {
      for (const device of gateway.devices) {
        const path = `/iot/v2/features/installations/${installation.id}/gateways/${gateway.serial}/devices/${device.id}/features`;
        const { data: features } = await apiGet<{ data: Feature[] }>(path);
        snapshot.push({ installationId: installation.id, gatewaySerial: gateway.serial, timeZone, device, features });
      }
    }
  }
  return snapshot;
}
