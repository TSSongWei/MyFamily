-- =========================================================
-- 家序 · 微信提醒定时任务
-- 在 Supabase SQL Editor 执行一次。
-- 把 <PROJECT_REF> 和 <CRON_SECRET> 替换成实际值。
-- 需要项目已启用 pg_cron / pg_net。
-- =========================================================

create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

do $$
begin
  perform cron.unschedule('family-reminders-push');
exception when others then null;
end $$;

select cron.schedule(
  'family-reminders-push',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/push-reminders',
    headers := '{"Content-Type":"application/json","x-cron-secret":"<CRON_SECRET>"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 15000
  );
  $$
);
