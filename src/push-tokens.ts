import { readFile } from "node:fs/promises";
import { loadEnv, requireEnv, supabaseUrl } from "./env.ts";
import { requestToken } from "./vicare.ts";

// Copies the local ViCare token to Supabase and runs the cloud recorder once.
export async function pushTokens(): Promise<void> {
  const serviceKey = requireEnv("SUPABASE_SECRET_KEY");
  const cronSecret = requireEnv("CRON_SECRET");

  let refreshToken: string;
  try {
    refreshToken = (JSON.parse(await readFile(new URL("../.tokens.json", import.meta.url), "utf8")) as { refresh_token: string })
      .refresh_token;
  } catch {
    throw new Error("Not logged in to ViCare. Run: yarn relogin");
  }

  // Refreshing first proves the local token still works, so a stale one never overwrites the cloud copy.
  const tokens = await requestToken({ grant_type: "refresh_token", refresh_token: refreshToken }, refreshToken);

  const res = await fetch(`${supabaseUrl()}/rest/v1/vicare_tokens`, {
    method: "POST",
    headers: { apikey: serviceKey, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({
      id: 1,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: new Date(tokens.expires_at).toISOString(),
    }),
  });
  if (!res.ok) throw new Error(`Saving the ViCare token to Supabase failed: ${res.status} ${await res.text()}`);
  console.log("ViCare token saved to Supabase.");

  const check = await fetch(`${supabaseUrl()}/functions/v1/record`, { method: "POST", headers: { "x-cron-secret": cronSecret } });
  const body = await check.text();
  if (!check.ok) throw new Error(`Test run of the cloud recorder failed: ${check.status} ${body}`);
  console.log(`Test run of the cloud recorder succeeded: ${body}`);
}

if (import.meta.main) {
  loadEnv();
  await pushTokens();
}
