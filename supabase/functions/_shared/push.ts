import webpush from "npm:web-push@3.6.7";
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";

webpush.setVapidDetails(
  Deno.env.get("SITE_URL") || "https://example.com",
  Deno.env.get("VAPID_PUBLIC_KEY") ?? "",
  Deno.env.get("VAPID_PRIVATE_KEY") ?? "",
);

type Text = { title: string; body: string };
export type LocalizedNotification = { nl: Text; de: Text; en: Text };

type Subscription = { endpoint: string; p256dh: string; auth: string; lang: string };

export async function notifyAll(supabase: SupabaseClient, notification: LocalizedNotification, tag: string): Promise<void> {
  const { data, error } = await supabase.from("push_subscriptions").select("endpoint, p256dh, auth, lang");
  if (error) throw error;
  await Promise.all(
    ((data ?? []) as Subscription[]).map(async (s) => {
      const text = s.lang === "de" ? notification.de : s.lang === "en" ? notification.en : notification.nl;
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ ...text, tag, url: "/" }),
        );
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await supabase.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
        } else {
          console.error("Push failed", status, e);
        }
      }
    }),
  );
}
