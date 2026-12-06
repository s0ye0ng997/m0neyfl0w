-- M0NEY FL0W 푸시 알림 (Supabase SQL Editor에서 한 번 실행하세요. 여러 번 실행해도 안전합니다.)
-- 보내는 알림: ① 기록 리마인더(매일 고른 시간) ② 월급날(당일 오전 9시) ③ 결제일(전날 저녁 8시)
--
-- 개인정보 원칙
-- - 서버는 내역(금액·분류·메모)을 모릅니다. 기기가 내역을 보고 ‘앞으로 90일 안의 월급날·결제일 날짜’만 계산해서 보내요.
-- - 기기마다 무작위 토큰을 만들어 기기에만 두고, 서버에는 그 해시만 저장해요. 카카오 계정과 연결하지 않아요.
--   그래서 ‘이 기기에서만 쓰기’ 사용자도 알림을 받을 수 있고, 서버에서 누구의 기기인지 알 수 없어요.
-- - 알림 문구에는 금액·분류가 들어가지 않아요(잠금 화면에 보여도 안전하게).
-- - 알림을 모두 끄면 서버 기록을 바로 지우고, 180일 동안 앱을 열지 않은 기기는 자동으로 지워요.
--
-- 함께 필요한 것: supabase/functions/send-push 코드 (Supabase에는 이름 ‘quick-function’으로 배포돼 있어요)

begin;

create extension if not exists pg_net;

-- ── 1. 알림 받는 기기 ──
create table if not exists public.push_devices (
  token_hash  text primary key,                 -- 기기 토큰의 SHA-256 (토큰 원본은 기기에만)
  endpoint    text not null unique,             -- 브라우저 푸시 서비스 주소(구글·애플·모질라·MS)
  p256dh      text not null,                    -- 알림 내용을 암호화하는 기기 공개키
  auth        text not null,
  tz          text not null default 'Asia/Seoul',
  remind_on   boolean not null default false,
  remind_at   time not null default '21:00',
  pay_on      boolean not null default false,
  bill_on     boolean not null default false,
  pay_dates   date[] not null default '{}',     -- 앞으로의 월급날(최대 12개)
  bill_dates  date[] not null default '{}',     -- 앞으로의 결제일(최대 60개)
  last_remind date,
  last_pay    date,
  last_bill   date,
  fails       int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.push_devices enable row level security;
revoke all on public.push_devices from anon, authenticated;

-- 같은 접속지에서 하루에 저장할 수 있는 횟수 제한(도배 방지, 이틀 뒤 삭제)
create table if not exists public.push_limits (
  day         date not null,
  client_hash text not null,
  n           int not null default 0,
  primary key (day, client_hash)
);
alter table public.push_limits enable row level security;
revoke all on public.push_limits from anon, authenticated;

-- 날짜 목록 정리: 어제~120일 뒤만, 중복 없이, 개수 제한
create or replace function public._push_dates(p date[], p_max int)
returns date[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(d order by d), '{}') from (
    select distinct d from unnest(coalesce(p, '{}')) d
    where d between (now() at time zone 'Asia/Seoul')::date - 1 and (now() at time zone 'Asia/Seoul')::date + 120
    order by d limit p_max
  ) s
$$;
revoke all on function public._push_dates(date[], int) from public, anon, authenticated;

-- ── 2. 기기 등록·설정 저장 (로그인 없이도 부를 수 있어요. 토큰을 아는 기기만 자기 기록을 바꿔요) ──
create or replace function public.push_save(
  p_token text, p_endpoint text, p_p256dh text, p_auth text, p_tz text,
  p_remind_on boolean, p_remind_at text, p_pay_on boolean, p_bill_on boolean,
  p_pay_dates date[] default '{}', p_bill_dates date[] default '{}')
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  d date := (now() at time zone 'Asia/Seoul')::date;
  th text;
  hits int;
  owner text;
  tz text := 'Asia/Seoul';
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'bad_token'; end if;
  -- 브라우저 푸시 서비스 주소만 받아요(다른 서버로 요청을 보내게 하는 악용 방지)
  if p_endpoint is null or char_length(p_endpoint) > 1000
     or p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[A-Za-z0-9_:./%~+=-]+$'
  then raise exception 'bad_endpoint'; end if;
  if p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{80,100}={0,2}$' or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{16,32}={0,2}$' then raise exception 'bad_keys'; end if;
  if p_remind_at is null or p_remind_at !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'bad_time'; end if;
  if p_tz is not null and char_length(p_tz) <= 64 and exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz) then tz := p_tz; end if;

  insert into public.push_limits as l (day, client_hash, n) values (d, public._client_hash(), 1)
  on conflict (day, client_hash) do update set n = l.n + 1 returning n into hits;
  if hits > 300 then raise exception '잠시 후 다시 시도해 주세요'; end if;

  th := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select token_hash into owner from public.push_devices where endpoint = p_endpoint;
  if owner is not null and owner <> th then raise exception 'endpoint_taken'; end if;
  if owner is null and not exists (select 1 from public.push_devices where token_hash = th)
     and (select count(*) from public.push_devices) >= 200000 then raise exception '잠시 후 다시 시도해 주세요'; end if;

  insert into public.push_devices as p (token_hash, endpoint, p256dh, auth, tz, remind_on, remind_at, pay_on, bill_on, pay_dates, bill_dates)
  values (th, p_endpoint, p_p256dh, p_auth, tz, coalesce(p_remind_on, false), p_remind_at::time, coalesce(p_pay_on, false), coalesce(p_bill_on, false),
          public._push_dates(p_pay_dates, 12), public._push_dates(p_bill_dates, 60))
  on conflict (token_hash) do update set
    endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth, tz = excluded.tz,
    remind_on = excluded.remind_on, remind_at = excluded.remind_at, pay_on = excluded.pay_on, bill_on = excluded.bill_on,
    pay_dates = excluded.pay_dates, bill_dates = excluded.bill_dates,
    -- 리마인더 시간을 바꾸면 오늘 다시 받을 수 있게
    last_remind = case when p.remind_at <> excluded.remind_at then null else p.last_remind end,
    fails = 0, updated_at = now();

  if random() < 0.02 then
    delete from public.push_limits where day < d - 1;
    delete from public.push_devices where updated_at < now() - interval '180 days';
  end if;
end $$;
revoke all on function public.push_save(text, text, text, text, text, boolean, text, boolean, boolean, date[], date[]) from public;
grant execute on function public.push_save(text, text, text, text, text, boolean, text, boolean, boolean, date[], date[]) to anon, authenticated;

-- 알림 끄기: 서버 기록을 바로 지워요
create or replace function public.push_delete(p_token text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return; end if;
  delete from public.push_devices where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
end $$;
revoke all on function public.push_delete(text) from public;
grant execute on function public.push_delete(text) to anon, authenticated;

-- ── 3. 보낼 차례인 알림 꺼내기 (Edge Function만 부를 수 있어요) ──
-- 한 번 꺼낸 알림은 그날 다시 꺼내지 않아요. 서버가 잠깐 멈췄다 늦게 돌아와도 한밤중에 보내지 않도록 시간 창을 둬요.
create or replace function public.push_claim_due()
returns table (endpoint text, p256dh text, auth text, kind text)
language sql volatile security definer set search_path = '' as $$
  with cur as (
    select d.token_hash, (now() at time zone d.tz) as lt from public.push_devices d
  ), due as (
    select c.token_hash, c.lt::date as ld,
      (d.remind_on and c.lt::time >= d.remind_at and c.lt::time - d.remind_at < interval '2 hours'
        and (d.last_remind is null or d.last_remind < c.lt::date)) as r,
      (d.pay_on and c.lt::date = any(d.pay_dates) and c.lt::time >= '09:00' and c.lt::time < '13:00'
        and (d.last_pay is null or d.last_pay < c.lt::date)) as p,
      (d.bill_on and (c.lt::date + 1) = any(d.bill_dates) and c.lt::time >= '20:00' and c.lt::time < '23:00'
        and (d.last_bill is null or d.last_bill < c.lt::date)) as b
    from cur c join public.push_devices d on d.token_hash = c.token_hash
  ), upd as (
    update public.push_devices d set
      last_remind = case when due.r then due.ld else d.last_remind end,
      last_pay    = case when due.p then due.ld else d.last_pay end,
      last_bill   = case when due.b then due.ld else d.last_bill end
    from due
    where d.token_hash = due.token_hash and (due.r or due.p or due.b)
    returning d.endpoint, d.p256dh, d.auth, due.r, due.p, due.b
  )
  select u.endpoint, u.p256dh, u.auth, k.kind
  from upd u cross join lateral (values ('pay', u.p), ('bill', u.b), ('remind', u.r)) as k(kind, yes)
  where k.yes
$$;
revoke all on function public.push_claim_due() from public, anon, authenticated;
grant execute on function public.push_claim_due() to service_role;

-- 보내기 결과: 기기가 알림을 해지했으면(404·410) 지우고, 계속 실패하면 10번째에 지워요
create or replace function public.push_report(p_endpoint text, p_gone boolean)
returns void language sql volatile security definer set search_path = '' as $$
  delete from public.push_devices where endpoint = p_endpoint and (p_gone or fails >= 9);
  update public.push_devices set fails = fails + 1 where endpoint = p_endpoint and not p_gone;
$$;
revoke all on function public.push_report(text, boolean) from public, anon, authenticated;
grant execute on function public.push_report(text, boolean) to service_role;

-- ── 4. 5분마다 Edge Function 깨우기 ──
-- 호출 비밀 값: Vault에만 두고, Edge Function은 push_cron_ok()로 맞는지 확인해요.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'm0neyfl0w_push_cron') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'm0neyfl0w_push_cron', 'M0NEY FL0W 푸시 발송 호출 비밀 값');
  end if;
end $$;

create or replace function public.push_cron_ok(p_secret text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select decrypted_secret = p_secret from vault.decrypted_secrets where name = 'm0neyfl0w_push_cron'), false)
$$;
revoke all on function public.push_cron_ok(text) from public, anon, authenticated;
grant execute on function public.push_cron_ok(text) to service_role;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'm0neyfl0w-push') then perform cron.unschedule('m0neyfl0w-push'); end if;
end $$;
select cron.schedule('m0neyfl0w-push', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://xinlvvuohkhszokaolvc.supabase.co/functions/v1/quick-function',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'm0neyfl0w_push_cron')),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000)
$job$);

commit;

-- 확인용: 모두 true 가 나오면 준비 끝
select exists (select 1 from pg_extension where extname = 'pg_net') as pg_net_ready,
       to_regclass('public.push_devices') is not null as table_ready,
       exists (select 1 from vault.secrets where name = 'm0neyfl0w_push_cron') as cron_secret_ready,
       exists (select 1 from cron.job where jobname = 'm0neyfl0w-push') as schedule_ready;
