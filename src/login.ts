import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { clientId, IAM_URL, REDIRECT_URI, requestToken } from "./vicare.ts";

function openBrowser(url: string): void {
  const [command, args] =
    process.platform === "win32"
      ? ["cmd", ["/c", "start", '""', `"${url}"`]]
      : process.platform === "darwin"
        ? ["open", [url]]
        : ["xdg-open", [url]];
  spawn(command, args, { stdio: "ignore", detached: true, windowsVerbatimArguments: true }).on("error", () => {}).unref();
}

// Logs in to ViCare in the browser (OAuth PKCE) and stores the tokens in .tokens.json.
export function login(): Promise<void> {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const authUrl =
    `${IAM_URL}/authorize?` +
    new URLSearchParams({
      client_id: clientId(),
      redirect_uri: REDIRECT_URI,
      scope: "IoT User offline_access",
      response_type: "code",
      code_challenge: challenge,
      code_challenge_method: "S256",
    });

  return new Promise((resolve, reject) => {
    const server = createServer(async (req, res) => {
      const code = new URL(req.url ?? "/", REDIRECT_URI).searchParams.get("code");
      if (!code) {
        res.writeHead(404).end();
        return;
      }
      try {
        await requestToken({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: REDIRECT_URI });
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" }).end("Logged in. You can close this window.");
        console.log("Logged in to ViCare.");
        resolve();
      } catch (error) {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }).end(String(error));
        reject(error);
      } finally {
        server.close();
      }
    });
    server.on("error", reject);
    server.listen(4200, () => {
      console.log(`Opening your browser to log in to ViCare. If nothing opens, visit:\n${authUrl}\n`);
      openBrowser(authUrl);
    });
  });
}

if (import.meta.main) await login();
