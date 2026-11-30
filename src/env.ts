import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const ENV_FILE = fileURLToPath(new URL("../.env", import.meta.url));

export function loadEnv(): void {
  if (!existsSync(ENV_FILE)) {
    throw new Error("No .env file found. Copy .env.example to .env and fill it in (see README).");
  }
  process.loadEnvFile(ENV_FILE);
}

export function env(name: string): string {
  return (process.env[name] ?? "").trim();
}

export function requireEnv(name: string): string {
  const value = env(name);
  if (!value) throw new Error(`${name} is empty in .env (see README).`);
  return value;
}

export function supabaseUrl(): string {
  return `https://${requireEnv("SUPABASE_PROJECT_REF")}.supabase.co`;
}

// Updates or appends KEY=value in .env without touching the other lines.
export function saveEnv(name: string, value: string): void {
  const text = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8").replace(/^﻿/, "") : "";
  const line = `${name}=${value}`;
  const pattern = new RegExp(`^${name}=.*$`, "m");
  const next = pattern.test(text) ? text.replace(pattern, line) : `${text.replace(/\n?$/, "\n")}${line}\n`;
  writeFileSync(ENV_FILE, next);
  process.env[name] = value;
}
