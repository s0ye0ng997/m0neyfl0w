-- M0NEY FL0W 관리자 페이지(/admin/)용 Supabase 설정
-- Supabase 대시보드 → SQL Editor 에 이 파일 전체를 붙여넣고 Run 하세요. 여러 번 실행해도 안전합니다.
--
-- 모든 함수는 security definer 로 실행되지만, 맨 앞에서 호출자가 public.admins 에 있는지 확인합니다.
-- 사용자 내역(vaults.vault)은 비밀번호로 암호화되어 있어 관리자도 내용을 볼 수 없고, 크기·저장 시각만 집계합니다.

create table if not exists public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;  -- 정책 없음: 클라이언트에서 직접 읽기/쓰기 불가
revoke all on public.admins from anon, authenticated;

-- ───────── 관리 작업 기록 ─────────
-- 관리자 작업(정지·삭제·권한 변경·제보 처리)을 남깁니다. 지우거나 고치는 함수는 없습니다.
-- 대상이 나중에 삭제돼도 알아볼 수 있게 당시 이름을 함께 저장합니다.
create table if not exists public.admin_audit (
  id           bigint generated always as identity primary key,
  actor_id     uuid,
  actor_name   text,
  action       text not null,
  target_id    uuid,
  target_name  text,
  detail       jsonb,
  created_at   timestamptz not null default now()
);
create index if not exists admin_audit_created_idx on public.admin_audit (created_at desc);
create index if not exists admin_audit_target_idx on public.admin_audit (target_id, created_at desc);
alter table public.admin_audit enable row level security;
revoke all on public.admin_audit from anon, authenticated;

create or replace function public._user_label(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(raw_user_meta_data->>'nickname', raw_user_meta_data->>'name', raw_user_meta_data->>'full_name',
                  email, raw_user_meta_data->>'email', left(id::text, 8))
  from auth.users where id = p_user;
$$;

create or replace function public._audit(p_action text, p_target uuid default null, p_detail jsonb default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into public.admin_audit(actor_id, actor_name, action, target_id, target_name, detail)
  values (auth.uid(), public._user_label(auth.uid()), p_action, p_target, public._user_label(p_target), p_detail);
end $$;
revoke all on function public._user_label(uuid) from public, anon, authenticated;
revoke all on function public._audit(text,uuid,jsonb) from public, anon, authenticated;

-- 첫 관리자 자동 등록: 이 SQL을 실행한 뒤 30분 안에 /admin/ 에 처음 로그인한 사람이 관리자가 됩니다.
-- (관리자가 이미 한 명이라도 있으면 동작하지 않습니다.)
create table if not exists public.admin_setup (
  id        int primary key default 1 check (id = 1),
  opened_at timestamptz not null default now()
);
alter table public.admin_setup enable row level security;
revoke all on public.admin_setup from anon, authenticated;
insert into public.admin_setup(id, opened_at) values (1, now()) on conflict (id) do update set opened_at = now();

create or replace function public.claim_first_admin()
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null then return false; end if;
  lock table public.admins in exclusive mode;
  if exists (select 1 from public.admins) then return false; end if;
  if not exists (select 1 from public.admin_setup where opened_at > now() - interval '30 minutes') then return false; end if;
  insert into public.admins(user_id) values (auth.uid());
  perform public._audit('admin_claim', auth.uid());
  return true;
end $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public._require_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.admins where user_id = auth.uid()) then
    raise exception '관리자 권한이 없습니다' using errcode = '42501';
  end if;
end $$;

-- 요약 지표
create or replace function public.admin_overview()
returns json language plpgsql stable security definer set search_path = '' as $$
declare r json;
begin
  perform public._require_admin();
  select json_build_object(
    'total_users',      (select count(*) from auth.users),
    'new_today',        (select count(*) from auth.users where created_at >= date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'),
    'new_7d',           (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'new_30d',          (select count(*) from auth.users where created_at >= now() - interval '30 days'),
    'active_7d',        (select count(*) from auth.users where last_sign_in_at >= now() - interval '7 days'),
    'banned',           (select count(*) from auth.users where banned_until > now()),
    'total_vaults',     (select count(*) from public.vaults),
    'users_with_vault', (select count(distinct user_id) from public.vaults),
    'saved_7d',         (select count(distinct user_id) from public.vaults where updated_at::timestamptz >= now() - interval '7 days'),
    'total_bytes',      (select coalesce(sum(pg_column_size(vault)), 0) from public.vaults),
    'max_bytes',        (select coalesce(max(pg_column_size(vault)), 0) from public.vaults),
    'admins',           (select count(*) from public.admins)
  ) into r;
  return r;
end $$;

-- 일별 가입자 수 / 마지막 저장이 그날인 사용자 수 (한국 시간 기준)
create or replace function public.admin_daily(p_days int default 30)
returns table(day date, signups bigint, saved bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  p_days := least(greatest(coalesce(p_days, 30), 1), 365);
  return query
  with days as (
    select generate_series((now() at time zone 'Asia/Seoul')::date - (p_days - 1), (now() at time zone 'Asia/Seoul')::date, interval '1 day')::date as d
  )
  select days.d,
         (select count(*) from auth.users u where (u.created_at at time zone 'Asia/Seoul')::date = days.d),
         (select count(distinct v.user_id) from public.vaults v where (v.updated_at::timestamptz at time zone 'Asia/Seoul')::date = days.d)
  from days order by days.d;
end $$;

-- ───────── 오류·동기화 현황 ─────────
-- 앱(카카오 로그인 사용자)이 저장·동기화에 실패하면 report_sync_error 로 기록합니다.
-- 정상 저장 시각은 vaults.updated_at 을 그대로 씁니다.
create table if not exists public.sync_errors (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  kind        text not null,
  message     text,
  user_agent  text,
  occurred_at timestamptz not null default now(),
  created_at  timestamptz not null default now()
);
create index if not exists sync_errors_occurred_idx on public.sync_errors (occurred_at desc);
create index if not exists sync_errors_user_idx on public.sync_errors (user_id, occurred_at desc);
alter table public.sync_errors enable row level security;
revoke all on public.sync_errors from anon, authenticated;

create or replace function public.report_sync_error(p_kind text, p_message text default null, p_user_agent text default null, p_occurred_at timestamptz default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t timestamptz := least(coalesce(p_occurred_at, now()), now());
begin
  if uid is null then return; end if;
  if p_kind not in ('sync_fail', 'load_fail', 'too_big', 'local_fail', 'save_fail') then return; end if;
  if t < now() - interval '7 days' then t := now(); end if;
  -- 같은 사용자·같은 종류는 1분에 한 번만, 하루 최대 200건
  if exists (select 1 from public.sync_errors where user_id = uid and kind = p_kind and occurred_at > t - interval '1 minute' and occurred_at < t + interval '1 minute') then return; end if;
  if (select count(*) from public.sync_errors where user_id = uid and created_at > now() - interval '1 day') >= 200 then return; end if;
  insert into public.sync_errors(user_id, kind, message, user_agent, occurred_at)
  values (uid, p_kind, left(p_message, 300), left(p_user_agent, 300), t);
  delete from public.sync_errors where user_id = uid and occurred_at < now() - interval '180 days';
end $$;

-- 요약: 기간 내 오류 건수·사용자 수, 지금도 실패 중인 사용자(마지막 오류가 마지막 정상 저장보다 나중), 종류별·일별 집계
create or replace function public.admin_sync_overview(p_days int default 7)
returns json language plpgsql stable security definer set search_path = '' as $$
declare r json; since timestamptz;
begin
  perform public._require_admin();
  p_days := least(greatest(coalesce(p_days, 7), 1), 90);
  since := ((now() at time zone 'Asia/Seoul')::date - (p_days - 1))::timestamp at time zone 'Asia/Seoul';
  with last_err as (
    select user_id, max(occurred_at) as at from public.sync_errors where occurred_at >= since group by user_id
  ), last_ok as (
    select user_id, max(updated_at::timestamptz) as at from public.vaults group by user_id
  )
  select json_build_object(
    'days',            p_days,
    'errors',          (select count(*) from public.sync_errors where occurred_at >= since),
    'users_affected',  (select count(*) from last_err),
    'users_failing',   (select count(*) from last_err e left join last_ok o using (user_id) where o.at is null or e.at > o.at),
    'last_ok_at',      (select max(at) from last_ok),
    'last_error_at',   (select max(occurred_at) from public.sync_errors),
    'synced_users',    (select count(*) from last_ok where at >= since),
    'by_kind', coalesce((select json_agg(k order by k.errors desc) from (
        select kind, count(*) as errors, count(distinct user_id) as users, max(occurred_at) as last_at
        from public.sync_errors where occurred_at >= since group by kind) k), '[]'::json),
    'daily', (select json_agg(d order by d.day) from (
        select g.day::date as day,
               (select count(*) from public.sync_errors s where (s.occurred_at at time zone 'Asia/Seoul')::date = g.day::date) as errors,
               (select count(distinct s.user_id) from public.sync_errors s where (s.occurred_at at time zone 'Asia/Seoul')::date = g.day::date) as users
        from generate_series(since at time zone 'Asia/Seoul', now() at time zone 'Asia/Seoul', interval '1 day') g(day)) d)
  ) into r;
  return r;
end $$;

-- 최근 오류 목록 (p_user 를 주면 그 사용자만)
create or replace function public.admin_sync_errors(p_kind text default null, p_user uuid default null, p_limit int default 50, p_offset int default 0)
returns table(id bigint, user_id uuid, nickname text, email text, kind text, message text, user_agent text,
              occurred_at timestamptz, resolved boolean, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return query
  select s.id, s.user_id,
         coalesce(u.raw_user_meta_data->>'nickname', u.raw_user_meta_data->>'name', u.raw_user_meta_data->>'full_name')::text,
         coalesce(u.email, u.raw_user_meta_data->>'email')::text,
         s.kind, s.message, s.user_agent, s.occurred_at,
         exists (select 1 from public.vaults v where v.user_id = s.user_id and v.updated_at::timestamptz > s.occurred_at),
         count(*) over ()
  from public.sync_errors s left join auth.users u on u.id = s.user_id
  where (nullif(p_kind, '') is null or s.kind = p_kind) and (p_user is null or s.user_id = p_user)
  order by s.occurred_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- ───────── 의견·버그 제보함 ─────────
-- 앱의 "의견·버그 보내기"로 받은 내용. 로그인하지 않은 사용자도 보낼 수 있습니다(도배 방지 제한 있음).
create table if not exists public.feedback (
  id          bigint generated always as identity primary key,
  user_id     uuid references auth.users(id) on delete set null,
  kind        text not null check (kind in ('idea', 'bug')),
  message     text not null,
  contact     text,
  context     jsonb,
  status      text not null default 'new' check (status in ('new', 'checking', 'done')),
  admin_note  text,
  client_hash text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists feedback_created_idx on public.feedback (created_at desc);
create index if not exists feedback_status_idx on public.feedback (status, created_at desc);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;

create or replace function public.submit_feedback(p_kind text, p_message text, p_contact text default null, p_context jsonb default null)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  ip text := split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1);
  h text := md5('m0neyfl0w-feedback:' || coalesce(ip, ''));
  msg text := trim(coalesce(p_message, ''));
  new_id bigint;
begin
  if p_kind not in ('idea', 'bug') then raise exception '종류가 올바르지 않습니다'; end if;
  if char_length(msg) < 2 then raise exception '내용을 2자 이상 적어 주세요'; end if;
  -- 도배 방지: 로그인 사용자는 시간당 10건, 비로그인은 같은 접속지에서 시간당 5건, 비로그인 전체 하루 300건
  if uid is not null then
    if (select count(*) from public.feedback where user_id = uid and created_at > now() - interval '1 hour') >= 10 then raise exception '잠시 후 다시 보내 주세요'; end if;
  else
    if (select count(*) from public.feedback where user_id is null and client_hash = h and created_at > now() - interval '1 hour') >= 5 then raise exception '잠시 후 다시 보내 주세요'; end if;
    if (select count(*) from public.feedback where user_id is null and created_at > now() - interval '1 day') >= 300 then raise exception '잠시 후 다시 보내 주세요'; end if;
  end if;
  insert into public.feedback(user_id, kind, message, contact, context, client_hash)
  values (uid, p_kind, left(msg, 2000), nullif(left(trim(coalesce(p_contact, '')), 100), ''),
          case when p_context is not null and octet_length(p_context::text) <= 2000 then p_context end, h)
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.admin_feedback_counts()
returns json language plpgsql stable security definer set search_path = '' as $$
declare r json;
begin
  perform public._require_admin();
  select json_build_object(
    'new',      count(*) filter (where status = 'new'),
    'checking', count(*) filter (where status = 'checking'),
    'done',     count(*) filter (where status = 'done'),
    'idea',     count(*) filter (where kind = 'idea'),
    'bug',      count(*) filter (where kind = 'bug'),
    'last_7d',  count(*) filter (where created_at >= now() - interval '7 days'),
    'total',    count(*)
  ) into r from public.feedback;
  return r;
end $$;

create or replace function public.admin_feedback_list(p_status text default null, p_kind text default null, p_limit int default 50, p_offset int default 0)
returns table(id bigint, user_id uuid, nickname text, email text, kind text, message text, contact text, context jsonb,
              status text, admin_note text, created_at timestamptz, updated_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return query
  select f.id, f.user_id,
         coalesce(u.raw_user_meta_data->>'nickname', u.raw_user_meta_data->>'name', u.raw_user_meta_data->>'full_name')::text,
         coalesce(u.email, u.raw_user_meta_data->>'email')::text,
         f.kind, f.message, f.contact, f.context, f.status, f.admin_note, f.created_at, f.updated_at,
         count(*) over ()
  from public.feedback f left join auth.users u on u.id = f.user_id
  where (nullif(p_status, '') is null or f.status = p_status) and (nullif(p_kind, '') is null or f.kind = p_kind)
  order by case f.status when 'new' then 0 when 'checking' then 1 else 2 end, f.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

create or replace function public.admin_feedback_update(p_id bigint, p_status text default null, p_note text default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare f public.feedback; new_note text;
begin
  perform public._require_admin();
  if p_status is not null and p_status not in ('new', 'checking', 'done') then raise exception '상태 값이 올바르지 않습니다'; end if;
  select * into f from public.feedback where id = p_id;
  if not found then raise exception '제보를 찾을 수 없습니다'; end if;
  new_note := case when p_note is null then f.admin_note else nullif(left(p_note, 2000), '') end;
  update public.feedback set status = coalesce(p_status, status), admin_note = new_note, updated_at = now() where id = p_id;
  if coalesce(p_status, f.status) <> f.status then
    perform public._audit('feedback_status', f.user_id, jsonb_build_object('feedback_id', p_id, 'from', f.status, 'to', p_status, 'kind', f.kind, 'message', left(f.message, 80)));
  end if;
  if new_note is distinct from f.admin_note then
    perform public._audit('feedback_note', f.user_id, jsonb_build_object('feedback_id', p_id, 'note', left(new_note, 200), 'message', left(f.message, 80)));
  end if;
end $$;

create or replace function public.admin_audit_list(p_action text default null, p_target uuid default null, p_limit int default 50, p_offset int default 0)
returns table(id bigint, actor_id uuid, actor_name text, action text, target_id uuid, target_name text, detail jsonb, created_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return query
  select a.id, a.actor_id, a.actor_name, a.action, a.target_id, a.target_name, a.detail, a.created_at, count(*) over ()
  from public.admin_audit a
  where (nullif(p_action, '') is null or a.action = p_action or (p_action = 'feedback' and a.action like 'feedback_%'))
    and (p_target is null or a.target_id = p_target)
  order by a.created_at desc, a.id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- ───────── 백업·복구 ─────────
-- Supabase 무료 요금제에는 자동 백업이 없어서, 저장 공간(암호화된 상태 그대로)을 이 데이터베이스 안에 따로 복사해 둡니다.
--  · daily          : 매일 새벽 3시(한국)에 바뀐 저장 공간만 복사, 14일 보관 (저장 공간마다 가장 최근 것 1개는 계속 보관)
--  · before_delete  : 관리자가 저장 공간/계정을 지우기 직전 상태, 30일 보관
--  · before_restore : 백업으로 되살리기 직전의 현재 상태, 30일 보관
create table if not exists public.vault_snapshots (
  id               bigint generated always as identity primary key,
  user_id          uuid not null,
  user_label       text,
  name_id          text not null,
  vault            jsonb not null,
  vault_updated_at timestamptz,
  reason           text not null check (reason in ('daily', 'manual', 'before_delete', 'before_restore')),
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null
);
create index if not exists vault_snapshots_key_idx on public.vault_snapshots (user_id, name_id, created_at desc);
create index if not exists vault_snapshots_created_idx on public.vault_snapshots (created_at desc);
alter table public.vault_snapshots enable row level security;
revoke all on public.vault_snapshots from anon, authenticated;

create table if not exists public.backup_runs (
  id          bigint generated always as identity primary key,
  kind        text not null,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  copied      int,
  removed     int,
  ok          boolean,
  error       text
);
alter table public.backup_runs enable row level security;
revoke all on public.backup_runs from anon, authenticated;

-- 한 저장 공간을 보관함에 복사 (내부용)
create or replace function public._snapshot_vault(p_user uuid, p_name_id text, p_reason text)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare new_id bigint;
begin
  insert into public.vault_snapshots(user_id, user_label, name_id, vault, vault_updated_at, reason, expires_at)
  select v.user_id, public._user_label(v.user_id), v.name_id, v.vault, v.updated_at, p_reason,
         now() + case when p_reason in ('daily', 'manual') then interval '14 days' else interval '30 days' end
  from public.vaults v where v.user_id = p_user and v.name_id = p_name_id
  returning id into new_id;
  return new_id;
end $$;

-- 백업 실행: 마지막 백업 이후 바뀐 저장 공간만 복사하고, 기한이 지난 백업을 정리합니다.
create or replace function public.backup_vaults(p_kind text default 'daily')
returns json language plpgsql volatile security definer set search_path = '' as $$
declare run_id bigint; n_copied int := 0; n_removed int := 0;
begin
  insert into public.backup_runs(kind) values (p_kind) returning id into run_id;
  begin
    with changed as (
      select v.* from public.vaults v
      where not exists (select 1 from public.vault_snapshots s
                        where s.user_id = v.user_id and s.name_id = v.name_id and s.vault_updated_at >= v.updated_at)
    ), ins as (
      insert into public.vault_snapshots(user_id, user_label, name_id, vault, vault_updated_at, reason, expires_at)
      select c.user_id, public._user_label(c.user_id), c.name_id, c.vault, c.updated_at, p_kind, now() + interval '14 days' from changed c
      returning 1
    ) select count(*) into n_copied from ins;
    -- 기한 지난 백업 삭제. 단, 아직 있는 저장 공간의 가장 최근 백업은 남깁니다.
    with del as (
      delete from public.vault_snapshots s
      where s.expires_at < now()
        and not (s.id = (select max(s2.id) from public.vault_snapshots s2 where s2.user_id = s.user_id and s2.name_id = s.name_id)
                 and exists (select 1 from public.vaults v where v.user_id = s.user_id and v.name_id = s.name_id))
      returning 1
    ) select count(*) into n_removed from del;
    delete from public.backup_runs where started_at < now() - interval '90 days';
    update public.backup_runs set finished_at = now(), copied = n_copied, removed = n_removed, ok = true where id = run_id;
  exception when others then
    update public.backup_runs set finished_at = now(), ok = false, error = left(sqlerrm, 300) where id = run_id;
  end;
  return json_build_object('copied', n_copied, 'removed', n_removed);
end $$;
revoke all on function public._snapshot_vault(uuid,text,text) from public, anon, authenticated;
revoke all on function public.backup_vaults(text) from public, anon, authenticated;

-- 매일 새벽 3시(한국 = UTC 18시) 자동 백업 예약 (pg_cron). 안 되는 환경이면 건너뜁니다.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('m0neyfl0w-daily-backup', '0 18 * * *', $cmd$select public.backup_vaults('daily')$cmd$);
exception when others then
  raise notice '자동 백업 예약을 건너뜀: %', sqlerrm;
end $$;
-- 설치 직후 첫 백업
select public.backup_vaults('manual') where not exists (select 1 from public.backup_runs);

create or replace function public.admin_backup_status()
returns json language plpgsql stable security definer set search_path = '' as $$
declare r json; cron_on boolean := false; last_run public.backup_runs; last_ok public.backup_runs;
begin
  perform public._require_admin();
  begin
    execute $q$select exists (select 1 from cron.job where jobname = 'm0neyfl0w-daily-backup' and active)$q$ into cron_on;
  exception when others then cron_on := false;
  end;
  select * into last_run from public.backup_runs order by started_at desc limit 1;
  select * into last_ok from public.backup_runs where ok order by started_at desc limit 1;
  select json_build_object(
    'cron_enabled',   cron_on,
    'last_run_at',    last_run.started_at,
    'last_run_ok',    last_run.ok,
    'last_run_error', last_run.error,
    'last_ok_at',     last_ok.finished_at,
    'last_copied',    last_ok.copied,
    'next_run_at',    case when cron_on then (((now() at time zone 'Asia/Seoul')::date + case when (now() at time zone 'Asia/Seoul')::time < '03:00' then 0 else 1 end) + time '03:00') at time zone 'Asia/Seoul' end,
    'vaults',         (select count(*) from public.vaults),
    'covered',        (select count(*) from public.vaults v where exists (select 1 from public.vault_snapshots s where s.user_id = v.user_id and s.name_id = v.name_id and s.vault_updated_at >= v.updated_at)),
    'any_backup',     (select count(*) from public.vaults v where exists (select 1 from public.vault_snapshots s where s.user_id = v.user_id and s.name_id = v.name_id)),
    'snapshots',      (select count(*) from public.vault_snapshots),
    'trash',          (select count(*) from public.vault_snapshots s where s.reason = 'before_delete' and not exists (select 1 from public.vaults v where v.user_id = s.user_id and v.name_id = s.name_id)),
    'bytes',          (select coalesce(sum(pg_column_size(vault)), 0) from public.vault_snapshots),
    'oldest_at',      (select min(created_at) from public.vault_snapshots)
  ) into r;
  return r;
end $$;

create or replace function public.admin_backup_runs(p_limit int default 10)
returns setof public.backup_runs language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return query select * from public.backup_runs order by started_at desc limit least(greatest(coalesce(p_limit, 10), 1), 100);
end $$;

create or replace function public.admin_backup_run_now()
returns json language plpgsql volatile security definer set search_path = '' as $$
declare r json;
begin
  perform public._require_admin();
  r := public.backup_vaults('manual');
  perform public._audit('backup_run', null, r::jsonb);
  return r;
end $$;

-- 백업 목록. p_deleted = true 면 지금은 없는 저장 공간(휴지통)만
create or replace function public.admin_snapshots(p_user uuid default null, p_deleted boolean default false, p_limit int default 50, p_offset int default 0)
returns table(id bigint, user_id uuid, user_label text, name_id text, bytes bigint, vault_updated_at timestamptz, reason text,
              created_at timestamptz, expires_at timestamptz, user_exists boolean, vault_exists boolean, is_current boolean, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return query
  select s.id, s.user_id, coalesce(public._user_label(s.user_id), s.user_label), s.name_id, pg_column_size(s.vault)::bigint,
         s.vault_updated_at, s.reason, s.created_at, s.expires_at,
         exists (select 1 from auth.users u where u.id = s.user_id),
         v.name_id is not null,
         v.name_id is not null and s.vault_updated_at >= v.updated_at,
         count(*) over ()
  from public.vault_snapshots s
  left join public.vaults v on v.user_id = s.user_id and v.name_id = s.name_id
  where (p_user is null or s.user_id = p_user) and (not coalesce(p_deleted, false) or v.name_id is null)
  order by s.created_at desc, s.id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- 백업으로 되살리기. 원래 계정이 지워졌다면 p_target 에 사용자가 새로 로그인한 계정 ID를 넣습니다.
-- (내역은 이름·비밀번호로 암호화돼 있어 계정이 바뀌어도 같은 이름·비밀번호로 열 수 있습니다.)
create or replace function public.admin_restore_snapshot(p_id bigint, p_target uuid default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare snap public.vault_snapshots; target uuid;
begin
  perform public._require_admin();
  select * into snap from public.vault_snapshots where id = p_id;
  if not found then raise exception '백업을 찾을 수 없습니다'; end if;
  target := coalesce(p_target, snap.user_id);
  if not exists (select 1 from auth.users where id = target) then
    raise exception '원래 계정이 삭제되어 있어요. 사용자가 다시 로그인한 뒤 그 계정을 골라 복구하세요.';
  end if;
  perform public._snapshot_vault(target, snap.name_id, 'before_restore');
  insert into public.vaults(user_id, name_id, vault, updated_at) values (target, snap.name_id, snap.vault, now())
  on conflict (user_id, name_id) do update set vault = excluded.vault, updated_at = excluded.updated_at;
  perform public._audit('restore_vault', target, jsonb_build_object('snapshot_id', p_id, 'name_id', snap.name_id, 'from', snap.reason,
                                                                    'backup_of', snap.vault_updated_at, 'original_user', snap.user_label,
                                                                    'moved', target <> snap.user_id));
end $$;

-- 사용자 목록 (검색: 닉네임·이메일·ID)
drop function if exists public.admin_users(text,int,int,text);
create or replace function public.admin_users(p_search text default '', p_limit int default 50, p_offset int default 0, p_sort text default 'created')
returns table(
  id uuid, nickname text, email text, avatar_url text, provider text,
  created_at timestamptz, last_sign_in_at timestamptz, banned_until timestamptz,
  vault_count bigint, vault_bytes bigint, last_saved_at timestamptz,
  is_admin boolean, last_error_at timestamptz, errors_7d bigint, total_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare q text := nullif(trim(coalesce(p_search, '')), '');
begin
  perform public._require_admin();
  return query
  with v as (
    select user_id, count(*) as cnt, sum(pg_column_size(vault))::bigint as bytes, max(updated_at::timestamptz) as last_at
    from public.vaults group by user_id
  ), e as (
    select user_id, max(occurred_at) as last_at, count(*) filter (where occurred_at >= now() - interval '7 days') as cnt7
    from public.sync_errors group by user_id
  ), base as (
    select u.id,
           coalesce(u.raw_user_meta_data->>'nickname', u.raw_user_meta_data->>'name', u.raw_user_meta_data->>'full_name',
                    u.raw_user_meta_data->>'preferred_username', u.raw_user_meta_data->>'user_name')::text as nickname,
           coalesce(u.email, u.raw_user_meta_data->>'email')::text as email,
           coalesce(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture')::text as avatar_url,
           coalesce(u.raw_app_meta_data->>'provider', 'email')::text as provider,
           u.created_at, u.last_sign_in_at, u.banned_until,
           coalesce(v.cnt, 0)::bigint as vault_count, coalesce(v.bytes, 0)::bigint as vault_bytes, v.last_at as last_saved_at,
           exists (select 1 from public.admins a where a.user_id = u.id) as is_admin,
           e.last_at as last_error_at, coalesce(e.cnt7, 0)::bigint as errors_7d
    from auth.users u left join v on v.user_id = u.id left join e on e.user_id = u.id
  ), filtered as (
    select * from base b
    where q is null or b.nickname ilike '%' || q || '%' or b.email ilike '%' || q || '%' or b.id::text ilike q || '%'
  )
  select f.*, count(*) over () as total_count from filtered f
  order by
    case when p_sort = 'last_sign_in' then f.last_sign_in_at end desc nulls last,
    case when p_sort = 'last_saved'   then f.last_saved_at   end desc nulls last,
    case when p_sort = 'size'         then f.vault_bytes     end desc nulls last,
    case when p_sort = 'errors'       then f.last_error_at   end desc nulls last,
    f.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- 한 사용자의 저장 공간(이름별 금고) 목록. 내용은 암호화되어 있어 반환하지 않습니다.
drop function if exists public.admin_user_vaults(uuid);
create or replace function public.admin_user_vaults(p_user uuid)
returns table(name_id text, bytes bigint, updated_at timestamptz, last_backup_at timestamptz, backed_up boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return query
  select v.name_id::text, pg_column_size(v.vault)::bigint, v.updated_at::timestamptz,
         (select max(s.created_at) from public.vault_snapshots s where s.user_id = v.user_id and s.name_id = v.name_id),
         exists (select 1 from public.vault_snapshots s where s.user_id = v.user_id and s.name_id = v.name_id and s.vault_updated_at >= v.updated_at)
  from public.vaults v where v.user_id = p_user order by v.updated_at desc;
end $$;

-- 예전 버전(이름만으로 지우던 함수)은 같은 이름을 쓰는 다른 사용자 것까지 지울 수 있어 없앱니다.
drop function if exists public.admin_delete_vault(text);
create or replace function public.admin_delete_vault(p_user uuid, p_name_id text)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare v record; snap_id bigint;
begin
  perform public._require_admin();
  snap_id := public._snapshot_vault(p_user, p_name_id, 'before_delete');
  delete from public.vaults where user_id = p_user and name_id = p_name_id returning pg_column_size(vault) as bytes, updated_at into v;
  if found then
    perform public._audit('delete_vault', p_user, jsonb_build_object('name_id', p_name_id, 'bytes', v.bytes, 'last_saved', v.updated_at, 'snapshot_id', snap_id));
  end if;
  return snap_id;
end $$;

-- 이용 정지/해제 (Supabase Auth 의 banned_until 사용: 정지되면 로그인·토큰 갱신이 막힙니다)
create or replace function public.admin_set_banned(p_user uuid, p_banned boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public._require_admin();
  if p_user = auth.uid() then raise exception '자기 자신은 정지할 수 없습니다'; end if;
  update auth.users set banned_until = case when p_banned then 'infinity'::timestamptz else null end where id = p_user;
  if found then perform public._audit(case when p_banned then 'ban' else 'unban' end, p_user); end if;
end $$;

create or replace function public.admin_set_admin(p_user uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public._require_admin();
  if p_user = auth.uid() and not p_on then raise exception '자기 자신의 관리자 권한은 해제할 수 없습니다'; end if;
  if p_on then insert into public.admins(user_id) values (p_user) on conflict do nothing;
  else delete from public.admins where user_id = p_user; end if;
  if found then perform public._audit(case when p_on then 'admin_grant' else 'admin_revoke' end, p_user); end if;
end $$;

-- 계정 삭제: 저장된 내역과 로그인 계정을 모두 지웁니다 (되돌릴 수 없음)
create or replace function public.admin_delete_user(p_user uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public._require_admin();
  if p_user = auth.uid() then raise exception '자기 자신은 삭제할 수 없습니다'; end if;
  -- 삭제 전에 기록 (삭제 후에는 이름을 알 수 없음)
  perform public._audit('delete_user', p_user, (
    select jsonb_build_object('email', coalesce(u.email, u.raw_user_meta_data->>'email'), 'joined', u.created_at,
                              'vaults', (select count(*) from public.vaults v where v.user_id = p_user))
    from auth.users u where u.id = p_user));
  perform public._snapshot_vault(v.user_id, v.name_id, 'before_delete') from public.vaults v where v.user_id = p_user;
  delete from public.vaults where user_id = p_user;
  delete from auth.users where id = p_user;
end $$;

-- 로그인한 사용자만 호출 가능 (내부에서 관리자 여부를 다시 확인)
do $$
declare f text;
begin
  foreach f in array array[
    'is_admin()', 'claim_first_admin()',
    'report_sync_error(text,text,text,timestamptz)', 'admin_feedback_counts()',
    'admin_feedback_list(text,text,int,int)', 'admin_audit_list(text,uuid,int,int)', 'admin_feedback_update(bigint,text,text)', 'admin_sync_overview(int)', 'admin_sync_errors(text,uuid,int,int)', 'admin_overview()', 'admin_daily(int)',
    'admin_users(text,int,int,text)', 'admin_user_vaults(uuid)', 'admin_delete_vault(uuid,text)',
    'admin_backup_status()', 'admin_backup_runs(int)', 'admin_backup_run_now()', 'admin_snapshots(uuid,boolean,int,int)', 'admin_restore_snapshot(bigint,uuid)',
    'admin_set_banned(uuid,boolean)', 'admin_set_admin(uuid,boolean)', 'admin_delete_user(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
-- 관리자 내부 확인 함수는 다른 관리자 함수 안에서만 쓰여요: 이 파일을 다시 실행해도 클라이언트가 직접 부를 수 없게 유지
revoke all on function public._require_admin() from public, anon, authenticated;

-- 의견 보내기는 로그인하지 않은 사용자도 쓸 수 있습니다
revoke all on function public.submit_feedback(text,text,text,jsonb) from public;
grant execute on function public.submit_feedback(text,text,text,jsonb) to anon, authenticated;

-- ▼ 자동 등록 시간이 지났다면: /admin/ 화면에 표시되는 내 사용자 ID를 넣어 한 번 실행하세요.
-- insert into public.admins(user_id) values ('여기에-사용자-ID') on conflict do nothing;

-- ───────── 사이트 배너 ─────────
-- 관리자 화면에서 올린 배너 사진은 공개 저장소(site)에 두고, 어떤 사진을 쓸지는 site_settings 에 적어 둡니다.
-- 값이 없으면 앱은 기본 배너(top-banner.webp)를 씁니다.
create table if not exists public.site_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);
alter table public.site_settings enable row level security;
revoke all on public.site_settings from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site', 'site', true, 5242880, array['image/webp','image/jpeg','image/png'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "site admin insert" on storage.objects;
drop policy if exists "site admin update" on storage.objects;
drop policy if exists "site admin delete" on storage.objects;
create policy "site admin insert" on storage.objects for insert to authenticated with check (bucket_id = 'site' and public.is_admin());
create policy "site admin update" on storage.objects for update to authenticated using (bucket_id = 'site' and public.is_admin());
create policy "site admin delete" on storage.objects for delete to authenticated using (bucket_id = 'site' and public.is_admin());

-- 누구나(로그인 전에도) 읽기: 지금 쓰는 배너 설정
create or replace function public.get_site_banner()
returns jsonb language sql stable security definer set search_path = '' as $$
  select value || jsonb_build_object('updated_at', updated_at) from public.site_settings where key = 'banner';
$$;

-- 관리자 전용: 배너 바꾸기(p_banner 가 null 이면 기본 배너로 되돌리기)
create or replace function public.admin_set_banner(p_banner jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public._require_admin();
  if p_banner is null then
    delete from public.site_settings where key = 'banner';
    perform public._audit('banner_reset', null, null);
    return null;
  end if;
  if jsonb_typeof(p_banner -> 'pc') <> 'object' or coalesce(p_banner #>> '{pc,url}', '') !~ '^https://' then
    raise exception '배너 사진 주소가 올바르지 않습니다' using errcode = '22023';
  end if;
  insert into public.site_settings(key, value, updated_at, updated_by) values ('banner', p_banner, now(), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  perform public._audit('banner_set', null, jsonb_build_object('mobile', p_banner ? 'mobile' and p_banner -> 'mobile' <> 'null'::jsonb));
  return public.get_site_banner();
end $$;

revoke all on function public.get_site_banner() from public;
grant execute on function public.get_site_banner() to anon, authenticated;
revoke all on function public.admin_set_banner(jsonb) from public, anon;
grant execute on function public.admin_set_banner(jsonb) to authenticated;
