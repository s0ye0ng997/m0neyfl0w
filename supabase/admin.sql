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

-- 사용자 목록 (검색: 닉네임·이메일·ID)
create or replace function public.admin_users(p_search text default '', p_limit int default 50, p_offset int default 0, p_sort text default 'created')
returns table(
  id uuid, nickname text, email text, avatar_url text, provider text,
  created_at timestamptz, last_sign_in_at timestamptz, banned_until timestamptz,
  vault_count bigint, vault_bytes bigint, last_saved_at timestamptz,
  is_admin boolean, total_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare q text := nullif(trim(coalesce(p_search, '')), '');
begin
  perform public._require_admin();
  return query
  with v as (
    select user_id, count(*) as cnt, sum(pg_column_size(vault))::bigint as bytes, max(updated_at::timestamptz) as last_at
    from public.vaults group by user_id
  ), base as (
    select u.id,
           coalesce(u.raw_user_meta_data->>'nickname', u.raw_user_meta_data->>'name', u.raw_user_meta_data->>'full_name',
                    u.raw_user_meta_data->>'preferred_username', u.raw_user_meta_data->>'user_name')::text as nickname,
           coalesce(u.email, u.raw_user_meta_data->>'email')::text as email,
           coalesce(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture')::text as avatar_url,
           coalesce(u.raw_app_meta_data->>'provider', 'email')::text as provider,
           u.created_at, u.last_sign_in_at, u.banned_until,
           coalesce(v.cnt, 0)::bigint as vault_count, coalesce(v.bytes, 0)::bigint as vault_bytes, v.last_at as last_saved_at,
           exists (select 1 from public.admins a where a.user_id = u.id) as is_admin
    from auth.users u left join v on v.user_id = u.id
  ), filtered as (
    select * from base b
    where q is null or b.nickname ilike '%' || q || '%' or b.email ilike '%' || q || '%' or b.id::text ilike q || '%'
  )
  select f.*, count(*) over () as total_count from filtered f
  order by
    case when p_sort = 'last_sign_in' then f.last_sign_in_at end desc nulls last,
    case when p_sort = 'last_saved'   then f.last_saved_at   end desc nulls last,
    case when p_sort = 'size'         then f.vault_bytes     end desc nulls last,
    f.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- 한 사용자의 저장 공간(이름별 금고) 목록. 내용은 암호화되어 있어 반환하지 않습니다.
create or replace function public.admin_user_vaults(p_user uuid)
returns table(name_id text, bytes bigint, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return query
  select v.name_id::text, pg_column_size(v.vault)::bigint, v.updated_at::timestamptz
  from public.vaults v where v.user_id = p_user order by v.updated_at desc;
end $$;

create or replace function public.admin_delete_vault(p_name_id text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public._require_admin();
  delete from public.vaults where name_id = p_name_id;
end $$;

-- 이용 정지/해제 (Supabase Auth 의 banned_until 사용: 정지되면 로그인·토큰 갱신이 막힙니다)
create or replace function public.admin_set_banned(p_user uuid, p_banned boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public._require_admin();
  if p_user = auth.uid() then raise exception '자기 자신은 정지할 수 없습니다'; end if;
  update auth.users set banned_until = case when p_banned then 'infinity'::timestamptz else null end where id = p_user;
end $$;

create or replace function public.admin_set_admin(p_user uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public._require_admin();
  if p_user = auth.uid() and not p_on then raise exception '자기 자신의 관리자 권한은 해제할 수 없습니다'; end if;
  if p_on then insert into public.admins(user_id) values (p_user) on conflict do nothing;
  else delete from public.admins where user_id = p_user; end if;
end $$;

-- 계정 삭제: 저장된 내역과 로그인 계정을 모두 지웁니다 (되돌릴 수 없음)
create or replace function public.admin_delete_user(p_user uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public._require_admin();
  if p_user = auth.uid() then raise exception '자기 자신은 삭제할 수 없습니다'; end if;
  delete from public.vaults where user_id = p_user;
  delete from auth.users where id = p_user;
end $$;

-- 로그인한 사용자만 호출 가능 (내부에서 관리자 여부를 다시 확인)
do $$
declare f text;
begin
  foreach f in array array[
    'is_admin()', 'claim_first_admin()', '_require_admin()', 'admin_overview()', 'admin_daily(int)',
    'admin_users(text,int,int,text)', 'admin_user_vaults(uuid)', 'admin_delete_vault(text)',
    'admin_set_banned(uuid,boolean)', 'admin_set_admin(uuid,boolean)', 'admin_delete_user(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ▼ 자동 등록 시간이 지났다면: /admin/ 화면에 표시되는 내 사용자 ID를 넣어 한 번 실행하세요.
-- insert into public.admins(user_id) values ('여기에-사용자-ID') on conflict do nothing;
