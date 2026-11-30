import { readFile, writeFile } from "node:fs/promises";
import { loadEnv, requireEnv } from "./env.ts";

export const REDIRECT_URI = "http://localhost:4200/";
export const IAM_URL = "https://iam.viessmann-climatesolutions.com/idp/v3";
const API_URL = "https://api.viessmann-climatesolutions.com";
const TOKEN_FILE = new URL("../.tokens.json", import.meta.url);

type Tokens = { access_token: string; refresh_token: string; expires_at: number };
type TokenResponse = { access_token: string; refresh_token?: string; expires_in: number };

export function clientId(): string {
  if (!process.env.VICARE_CLIENT_ID) loadEnv();
  return requireEnv("VICARE_CLIENT_ID");
}

export async function requestToken(params: Record<string, string>, previousRefreshToken?: string): Promise<Tokens> {
  const res = await fetch(`${IAM_URL}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId(), ...params }),
  });
  if (!res.ok) throw new Error(`Token request failed: ${res.status} ${await res.text()}`);
  const body = (await res.json()) as TokenResponse;
  const refreshToken = body.refresh_token ?? previousRefreshToken;
  if (!refreshToken) throw new Error("No refresh token received");
  const tokens: Tokens = {
    access_token: body.access_token,
    refresh_token: refreshToken,
    expires_at: Date.now() + body.expires_in * 1000,
  };
  await writeFile(TOKEN_FILE, JSON.stringify(tokens, null, 2));
  return tokens;
}

async function getAccessToken(): Promise<string> {
  let tokens: Tokens;
  try {
    tokens = JSON.parse(await readFile(TOKEN_FILE, "utf8")) as Tokens;
  } catch {
    throw new Error("Not logged in to ViCare. Run: yarn relogin");
  }
  if (tokens.expires_at - 60_000 > Date.now()) return tokens.access_token;
  const refreshed = await requestToken(
    { grant_type: "refresh_token", refresh_token: tokens.refresh_token },
    tokens.refresh_token,
  );
  return refreshed.access_token;
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { Authorization: `Bearer ${await getAccessToken()}` },
  });
  if (!res.ok) throw new Error(`GET ${path} failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}
