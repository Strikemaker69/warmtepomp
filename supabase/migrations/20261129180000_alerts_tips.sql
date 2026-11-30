alter table public.latest_snapshot add column messages jsonb not null default '[]'::jsonb;

create table public.push_subscriptions (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lang text not null default 'nl' check (lang in ('nl', 'de')),
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;
create policy "own subscriptions" on public.push_subscriptions
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create table public.alert_state (
  key text primary key,
  value jsonb not null
);
alter table public.alert_state enable row level security;

create table public.weekly_tips (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  period_start date not null,
  period_end date not null,
  nl text not null,
  de text not null
);
alter table public.weekly_tips enable row level security;
create policy "authenticated read" on public.weekly_tips for select to authenticated using (true);

select cron.schedule(
  'weekly-tips',
  '0 6 * * 1',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/weekly-tips',
    headers := jsonb_build_object(
      'x-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    timeout_milliseconds := 120000
  );
  $$
);
