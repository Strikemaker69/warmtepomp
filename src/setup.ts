import { spawnSync } from "node:child_process";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { env, loadEnv, requireEnv, saveEnv, supabaseUrl } from "./env.ts";
import { login } from "./login.ts";
import { pushTokens } from "./push-tokens.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TEMP_DIR = "supabase/.temp";
const SUPABASE_CLI = "supabase@3.4.0";

type ApiKey = { name: string; type: string; api_key: string };

function step(text: string): void {
  console.log(`\n=== ${text}`);
}

function supabase(args: string[], options: { capture?: boolean; allowFail?: boolean; extraEnv?: Record<string, string> } = {}): string {
  // Arguments never contain spaces, so a plain command string works on every platform.
  const result = spawnSync(`npx --yes ${SUPABASE_CLI} ${args.join(" ")}`, {
    cwd: ROOT,
    shell: true,
    stdio: options.capture ? ["inherit", "pipe", "pipe"] : "inherit",
    encoding: "utf8",
    env: { ...process.env, ...options.extraEnv },
  });
  if (result.status !== 0 && !options.allowFail) {
    throw new Error(`"supabase ${args[0]} ${args[1] ?? ""}" failed. Read the message above, fix it and run yarn setup again.`);
  }
  return result.status === 0 ? (result.stdout ?? "") : "";
}

function generateMissingSecrets(): void {
  if (!env("CRON_SECRET")) saveEnv("CRON_SECRET", randomBytes(24).toString("hex"));
  if (!env("VAPID_PUBLIC_KEY") || !env("VAPID_PRIVATE_KEY")) {
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const pub = publicKey.export({ format: "jwk" });
    const raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x ?? "", "base64url"), Buffer.from(pub.y ?? "", "base64url")]);
    saveEnv("VAPID_PUBLIC_KEY", raw.toString("base64url"));
    saveEnv("VAPID_PRIVATE_KEY", privateKey.export({ format: "jwk" }).d ?? "");
  }
}

function fetchApiKeys(): void {
  const output = supabase(["projects", "api-keys", "--reveal", "-o", "json"], { capture: true });
  const keys = JSON.parse(output.slice(output.indexOf("["))) as ApiKey[];
  const publishable = keys.find((k) => k.type === "publishable") ?? keys.find((k) => k.name === "anon");
  const secret = keys.find((k) => k.type === "secret") ?? keys.find((k) => k.name === "service_role");
  if (!publishable || !secret) throw new Error("Could not read the API keys of your Supabase project.");
  saveEnv("SUPABASE_PUBLISHABLE_KEY", publishable.api_key);
  saveEnv("SUPABASE_SECRET_KEY", secret.api_key);
}

function storeVaultSecrets(): void {
  const secrets = JSON.stringify({ cron_secret: requireEnv("CRON_SECRET"), project_url: supabaseUrl() });
  const file = `${TEMP_DIR}/vault.sql`;
  writeFileSync(
    `${ROOT}${file}`,
    `do $$
declare
  secrets constant jsonb := '${secrets}';
  k text;
begin
  for k in select jsonb_object_keys(secrets) loop
    if exists (select 1 from vault.secrets where name = k) then
      perform vault.update_secret((select id from vault.secrets where name = k), secrets ->> k);
    else
      perform vault.create_secret(secrets ->> k, k);
    end if;
  end loop;
end $$;
`,
  );
  try {
    supabase(["db", "query", "--remote", "--yes", "-f", file]);
  } finally {
    rmSync(`${ROOT}${file}`, { force: true });
  }
}

function setFunctionSecrets(): void {
  const names = ["VICARE_CLIENT_ID", "CRON_SECRET", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "SITE_URL", "ANTHROPIC_API_KEY", "HEATPUMP_DESCRIPTION"];
  const lines = names.filter((name) => env(name)).map((name) => `${name}=${JSON.stringify(env(name))}`);
  const file = `${TEMP_DIR}/functions.env`;
  writeFileSync(`${ROOT}${file}`, `${lines.join("\n")}\n`);
  try {
    supabase(["secrets", "set", "--yes", "--env-file", file]);
  } finally {
    rmSync(`${ROOT}${file}`, { force: true });
  }
}

async function createLoginUser(): Promise<void> {
  const res = await fetch(`${supabaseUrl()}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: requireEnv("SUPABASE_SECRET_KEY"), "Content-Type": "application/json" },
    body: JSON.stringify({ email: requireEnv("LOGIN_EMAIL"), email_confirm: true }),
  });
  const body = await res.text();
  if (res.ok) console.log(`Dashboard user ${env("LOGIN_EMAIL")} created.`);
  else if (res.status === 422 && /already/i.test(body)) console.log(`Dashboard user ${env("LOGIN_EMAIL")} already exists.`);
  else throw new Error(`Creating the dashboard user failed: ${res.status} ${body}`);
}

async function connectViCare(): Promise<void> {
  try {
    await pushTokens();
  } catch (error) {
    console.log(`${error instanceof Error ? error.message : String(error)}\nLogging in to ViCare first.`);
    await login();
    await pushTokens();
  }
}

function writeWebEnv(): void {
  const values = {
    NEXT_PUBLIC_SUPABASE_URL: supabaseUrl(),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: requireEnv("SUPABASE_PUBLISHABLE_KEY"),
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: requireEnv("VAPID_PUBLIC_KEY"),
  };
  const text = Object.entries(values)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  writeFileSync(`${ROOT}web/.env.local`, `${text}\n`);
  console.log(`\nValues for Vercel (Settings -> Environment Variables), also saved in web/.env.local:\n\n${text}\n`);
}

loadEnv();
for (const name of ["VICARE_CLIENT_ID", "SUPABASE_PROJECT_REF", "LOGIN_EMAIL"]) requireEnv(name);
const siteUrl = env("SITE_URL").replace(/\/+$/, "");
if (siteUrl !== env("SITE_URL")) saveEnv("SITE_URL", siteUrl);
mkdirSync(`${ROOT}${TEMP_DIR}`, { recursive: true });

step("1/9 Generating secrets that are still empty in .env");
generateMissingSecrets();

step("2/9 Checking your Supabase login");
if (!supabase(["projects", "list", "-o", "json"], { capture: true, allowFail: true })) supabase(["login"]);

step("3/9 Linking this folder to your Supabase project");
supabase(["link", "--project-ref", requireEnv("SUPABASE_PROJECT_REF")]);

step("4/9 Reading the API keys of your project");
fetchApiKeys();

step("5/9 Creating the database tables and schedules");
supabase(["db", "push", "--remote", "--yes"]);
storeVaultSecrets();

step("6/9 Uploading the cloud functions and their settings");
setFunctionSecrets();
supabase(["functions", "deploy", "--use-api", "--no-verify-jwt", "--yes"]);

step("7/9 Configuring login (email code, no public sign-ups)");
const site = siteUrl || "http://localhost:3000";
supabase(["config", "push", "--yes"], { extraEnv: { SITE_URL: site, AUTH_CALLBACK_URL: `${site}/auth/callback` } });
await createLoginUser();

step("8/9 Connecting your ViCare account");
await connectViCare();

step("9/9 Done");
writeWebEnv();
if (!siteUrl) {
  console.log(
    "Next: deploy the dashboard to Vercel with the values above (see README, step 5).\n" +
      "Then put its address in .env as SITE_URL and run yarn setup once more.",
  );
} else {
  console.log(`All set. Open ${siteUrl} and log in with ${env("LOGIN_EMAIL")}.`);
}
