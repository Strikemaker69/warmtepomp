create function public.measurement_series(since timestamptz, bucket_seconds integer)
returns table (t timestamptz, outside real, supply real, dhw real, power_in real, heat_out real)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    to_timestamp(floor(extract(epoch from m.ts) / bucket_seconds) * bucket_seconds) as t,
    avg(m.outside)::real,
    avg(m.supply)::real,
    avg(m.dhw)::real,
    avg(m.power_in)::real,
    avg(m.heat_out)::real
  from public.measurements m
  where m.ts >= since
  group by 1
  order by 1;
$$;

revoke execute on function public.measurement_series(timestamptz, integer) from public, anon;
grant execute on function public.measurement_series(timestamptz, integer) to authenticated;
