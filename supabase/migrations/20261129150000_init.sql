create table public.measurements (
  ts timestamptz primary key,
  outside real,
  supply real,
  return_temp real,
  dhw real,
  power_in real,
  heat_out real,
  flow real,
  compressor_speed real,
  compressor_starts integer,
  compressor_hours integer,
  rod_starts integer,
  rod_hours integer,
  defrosting boolean
);

create table public.latest_snapshot (
  id smallint primary key default 1 check (id = 1),
  ts timestamptz not null,
  time_zone text not null,
  "values" jsonb not null
);

create table public.daily_energy (
  date date not null,
  metric text not null,
  kwh real not null,
  primary key (date, metric)
);

create table public.monthly_energy (
  month text not null,
  metric text not null,
  kwh real not null,
  primary key (month, metric)
);

create table public.vicare_tokens (
  id smallint primary key default 1 check (id = 1),
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null
);

alter table public.measurements enable row level security;
alter table public.latest_snapshot enable row level security;
alter table public.daily_energy enable row level security;
alter table public.monthly_energy enable row level security;
alter table public.vicare_tokens enable row level security;

create policy "authenticated read" on public.measurements for select to authenticated using (true);
create policy "authenticated read" on public.latest_snapshot for select to authenticated using (true);
create policy "authenticated read" on public.daily_energy for select to authenticated using (true);
create policy "authenticated read" on public.monthly_energy for select to authenticated using (true);

create view public.daily_summary with (security_invoker = true) as
select
  e.date,
  sum(e.kwh) filter (where e.metric = 'heat.heating') as heat_heating,
  sum(e.kwh) filter (where e.metric = 'power.heating') as power_heating,
  sum(e.kwh) filter (where e.metric = 'rod.heating') as rod_heating,
  sum(e.kwh) filter (where e.metric = 'heat.dhw') as heat_dhw,
  sum(e.kwh) filter (where e.metric = 'power.dhw') as power_dhw,
  sum(e.kwh) filter (where e.metric = 'rod.dhw') as rod_dhw,
  (
    select round(avg(m.outside)::numeric, 1)
    from public.measurements m
    where (m.ts at time zone coalesce((select s.time_zone from public.latest_snapshot s where s.id = 1), 'Europe/Amsterdam'))::date = e.date
  ) as outside
from public.daily_energy e
group by e.date;

create view public.monthly_summary with (security_invoker = true) as
select
  month,
  sum(kwh) filter (where metric = 'heat.heating') as heat_heating,
  sum(kwh) filter (where metric = 'power.heating') as power_heating,
  sum(kwh) filter (where metric = 'rod.heating') as rod_heating,
  sum(kwh) filter (where metric = 'heat.dhw') as heat_dhw,
  sum(kwh) filter (where metric = 'power.dhw') as power_dhw,
  sum(kwh) filter (where metric = 'rod.dhw') as rod_dhw
from public.monthly_energy
group by month;

create extension if not exists pg_cron;
create extension if not exists pg_net;
