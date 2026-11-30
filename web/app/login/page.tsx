"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { detectLang, setLang, t, type Lang } from "@/lib/i18n";
import LangToggle from "@/components/LangToggle";

export default function LoginPage() {
  const [lang, setLangState] = useState<Lang>("nl");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setLangState(detectLang());
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = hash.get("access_token");
    const refreshToken = hash.get("refresh_token");
    if (!accessToken || !refreshToken) return;
    void createClient()
      .auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
      .then(({ error }) => (error ? setMessage(error.message) : window.location.replace("/")));
  }, []);

  useEffect(() => setLang(lang), [lang]);

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const { error } = await createClient().auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    setBusy(false);
    setMessage(error?.message ?? "");
    if (!error) setStep("code");
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const { error } = await createClient().auth.verifyOtp({ email, token: code.trim(), type: "email" });
    setBusy(false);
    if (error) setMessage(error.message);
    else window.location.replace("/");
  }

  return (
    <main className="login">
      <header>
        <h1>{t("app.title", {}, lang)}</h1>
        <LangToggle lang={lang} onChange={setLangState} />
      </header>
      {step === "email" ? (
        <form onSubmit={sendCode}>
          <label htmlFor="email" className="label">{t("login.email", {}, lang)}</label>
          <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button type="submit" disabled={busy}>{busy ? t("login.sending", {}, lang) : t("login.send", {}, lang)}</button>
        </form>
      ) : (
        <form onSubmit={verifyCode}>
          <label htmlFor="code" className="label">{t("login.codeLabel", { email }, lang)}</label>
          <input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button type="submit" disabled={busy}>{busy ? t("login.checking", {}, lang) : t("login.submit", {}, lang)}</button>
          <p className="note">{t("login.linkHint", {}, lang)}</p>
        </form>
      )}
      {message && <p className="note" role="alert">{t("login.failed", { message }, lang)}</p>}
    </main>
  );
}
