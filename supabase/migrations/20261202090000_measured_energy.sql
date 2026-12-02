-- ViCare's electricity counters can lag days behind its heat counters, which makes COP values
-- from the counters meaningless. Energy is integrated from our own 10-minute samples instead.
alter table public.measurements add column valve real;

-- Each sample's power is held until the next sample, capped at 30 minutes so a gap in
-- collection does not count as running. Samples with the 4/3-way valve on hot water count as
-- hot water (see 20261202100000_valve_threshold.sql); without a valve reading everything counts as heating.
create view public.measured_daily with (security_invoker = true) as
with zone as (
  select coalesce((select s.time_zone from public.latest_snapshot s where s.id = 1), 'Europe/Amsterdam') as name
),
samples as (
  select
    (m.ts at time zone zone.name)::date as date,
    coalesce(m.valve >= 50, false) as dhw,
    m.power_in,
    m.heat_out,
    m.outside,
    least(extract(epoch from lead(m.ts) over (order by m.ts) - m.ts), 1800) / 3600.0 as hours
  from public.measurements m, zone
)
select
  date,
  round(sum(heat_out * hours) filter (where not dhw)::numeric, 1)::real as heat_heating,
  round(sum(power_in * hours) filter (where not dhw)::numeric, 1)::real as power_heating,
  round(sum(heat_out * hours) filter (where dhw)::numeric, 1)::real as heat_dhw,
  round(sum(power_in * hours) filter (where dhw)::numeric, 1)::real as power_dhw,
  round(avg(outside)::numeric, 1)::real as outside
from samples
group by date;

drop view public.daily_summary;
create view public.daily_summary with (security_invoker = true) as
select
  d.date,
  d.heat_heating,
  d.power_heating,
  r.rod_heating,
  d.heat_dhw,
  d.power_dhw,
  r.rod_dhw,
  d.outside
from public.measured_daily d
left join (
  select
    date,
    sum(kwh) filter (where metric = 'rod.heating') as rod_heating,
    sum(kwh) filter (where metric = 'rod.dhw') as rod_dhw
  from public.daily_energy
  group by date
) r using (date);

-- Months that recording covers from the first day use the measured values; earlier months
-- only exist in ViCare's counters.
drop view public.monthly_summary;
create view public.monthly_summary with (security_invoker = true) as
with counters as (
  select
    month,
    sum(kwh) filter (where metric = 'heat.heating') as heat_heating,
    sum(kwh) filter (where metric = 'power.heating') as power_heating,
    sum(kwh) filter (where metric = 'rod.heating') as rod_heating,
    sum(kwh) filter (where metric = 'heat.dhw') as heat_dhw,
    sum(kwh) filter (where metric = 'power.dhw') as power_dhw,
    sum(kwh) filter (where metric = 'rod.dhw') as rod_dhw
  from public.monthly_energy
  group by month
),
measured as (
  select
    to_char(date, 'YYYY-MM') as month,
    sum(heat_heating) as heat_heating,
    sum(power_heating) as power_heating,
    sum(heat_dhw) as heat_dhw,
    sum(power_dhw) as power_dhw
  from public.measured_daily
  group by 1
  having min(date) > (select min(date) from public.measured_daily)
     and extract(day from min(date)) = 1
)
select
  c.month,
  case when m.month is null then c.heat_heating else m.heat_heating end as heat_heating,
  case when m.month is null then c.power_heating else m.power_heating end as power_heating,
  c.rod_heating,
  case when m.month is null then c.heat_dhw else m.heat_dhw end as heat_dhw,
  case when m.month is null then c.power_dhw else m.power_dhw end as power_dhw,
  c.rod_dhw,
  m.month is not null as measured
from counters c
left join measured m using (month);
