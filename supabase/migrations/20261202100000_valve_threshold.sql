-- The 4/3-way valve reads 100 on hot water and around 55 on space heating, so only
-- positions near 100 count as hot water.
create or replace view public.measured_daily with (security_invoker = true) as
with zone as (
  select coalesce((select s.time_zone from public.latest_snapshot s where s.id = 1), 'Europe/Amsterdam') as name
),
samples as (
  select
    (m.ts at time zone zone.name)::date as date,
    coalesce(m.valve >= 90, false) as dhw,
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
