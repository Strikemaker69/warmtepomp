"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { t, type Lang } from "@/lib/i18n";

type State = "loading" | "unsupported" | "denied" | "off" | "on";

function vapidKey(): Uint8Array<ArrayBuffer> {
  const base64 = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "").replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function saveSubscription(subscription: PushSubscription, lang: Lang): Promise<void> {
  const json = subscription.toJSON();
  const { error } = await createClient()
    .from("push_subscriptions")
    .upsert({ endpoint: subscription.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth, lang });
  if (error) throw error;
}

export default function PushControl({ lang }: { lang: Lang }) {
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState("");

  const currentSubscription = useCallback(async () => {
    const registration = await navigator.serviceWorker.register("/sw.js");
    return { registration, subscription: await registration.pushManager.getSubscription() };
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setState("unsupported");
      return;
    }
    void currentSubscription().then(({ subscription }) => {
      if (Notification.permission === "denied") setState("denied");
      else setState(subscription ? "on" : "off");
    });
  }, [currentSubscription]);

  useEffect(() => {
    if (state !== "on") return;
    void currentSubscription().then(({ subscription }) => subscription && saveSubscription(subscription, lang));
  }, [lang, state, currentSubscription]);

  async function enable() {
    setError("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState("denied");
        return;
      }
      const { registration } = await currentSubscription();
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKey() });
      await saveSubscription(subscription, lang);
      setState("on");
    } catch (e) {
      setError(t("push.failed", { message: e instanceof Error ? e.message : String(e) }));
    }
  }

  async function disable() {
    const { subscription } = await currentSubscription();
    if (subscription) {
      await createClient().from("push_subscriptions").delete().eq("endpoint", subscription.endpoint);
      await subscription.unsubscribe();
    }
    setState("off");
  }

  if (state === "loading") return null;
  return (
    <div className="push">
      {state === "unsupported" && <p className="note">{t("push.unsupported")}</p>}
      {state === "denied" && <p className="note">{t("push.denied")}</p>}
      {state === "off" && (
        <>
          <button className="button" onClick={enable}>{t("push.enable")}</button>
          <p className="note">{t("push.explain")}</p>
        </>
      )}
      {state === "on" && (
        <p className="note">
          {t("push.enabled")}{" "}
          <button className="link" onClick={disable}>{t("push.disable")}</button>
        </p>
      )}
      {error && <p className="note" role="alert">{error}</p>}
    </div>
  );
}
