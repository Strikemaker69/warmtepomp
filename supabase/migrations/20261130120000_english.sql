alter table public.push_subscriptions drop constraint push_subscriptions_lang_check;
alter table public.push_subscriptions add constraint push_subscriptions_lang_check check (lang in ('nl', 'de', 'en'));

alter table public.weekly_tips add column en text;
