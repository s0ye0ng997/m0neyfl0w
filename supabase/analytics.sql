-- M0NEY FL0W 방문 통계 (Supabase SQL Editor에서 한 번 실행하세요. 여러 번 실행해도 안전합니다.)
-- 쿠키 없이, 기기마다 하루 한 번씩만 "어떤 일이 있었는지"를 세어요.
-- 저장하는 것: 날짜, 일 종류(방문·첫 화면·버튼·시작), 처음 방문 여부, 유입 경로 분류, 기기·운영체제 분류, 앱 설치 여부.
-- 저장하지 않는 것: 이름·카카오 계정·IP·브라우저 정보 원문·가계부 내역. 사람을 구별할 수 있는 값은 없어요.
-- 400일이 지난 기록은 자동으로 지워요.

begin;

create table if not exists public.analytics_events (
  id    bigint generated always as identity primary key,
  day   date not null default (now() at time zone 'Asia/Seoul')::date,
  name  text not null,
  props jsonb not null default '{}'::jsonb
);
create index if not exists analytics_events_day_name on public.analytics_events (day, name);
alter table public.analytics_events enable row level security;
revoke all on public.analytics_events from anon, authenticated;

-- 앱이 부르는 함수: 정해진 이름·값만 받고 나머지는 버려요. 하루 종류별 5만 건이 넘으면 더 받지 않아요(도배 방지).
create or replace function public.track_event(p_name text, p_props jsonb default '{}'::jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  d date := (now() at time zone 'Asia/Seoul')::date;
  clean jsonb := '{}'::jsonb;
  r record;
  hits int;
begin
  if p_name is null or p_name not in ('visit', 'gate', 'kakao_click', 'local_click', 'login', 'signup') then return; end if;
  if (select count(*) from public.analytics_events where day = d and name = p_name) >= 50000 then return; end if;
  -- 같은 접속지에서 하루 200건까지만 받아요(기기 하나는 하루 최대 6건). 접속지는 알아볼 수 없는 값으로만 세고, 이틀 뒤 지워요 (supabase/client-guard.sql)
  insert into public.analytics_limits as l (day, client_hash, n) values (d, public._client_hash(), 1)
  on conflict (day, client_hash) do update set n = l.n + 1
  returning n into hits;
  if hits > 200 then return; end if;
  if p_props is not null and jsonb_typeof(p_props) = 'object' then
    for r in select key, value from jsonb_each_text(p_props) loop
      if r.key in ('new', 'src', 'device', 'os', 'pwa', 'mode') and r.value ~ '^[a-z0-9_]{1,20}$' then
        clean := clean || jsonb_build_object(r.key, r.value);
      end if;
    end loop;
  end if;
  insert into public.analytics_events (day, name, props) values (d, p_name, clean);
  if random() < 0.01 then delete from public.analytics_events where day < d - 400; delete from public.analytics_limits where day < d - 1; end if;
end $$;
revoke all on function public.track_event(text, jsonb) from public;
grant execute on function public.track_event(text, jsonb) to anon, authenticated;

-- 관리자 페이지용 집계 (관리자만)
create or replace function public.admin_analytics(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d1 date := (now() at time zone 'Asia/Seoul')::date;
  d0 date;
  result jsonb;
begin
  perform public._require_admin();
  p_days := least(greatest(coalesce(p_days, 30), 1), 400);
  d0 := d1 - (p_days - 1);
  with ev as (select * from public.analytics_events where day between d0 and d1),
  daily as (
    select g.d::date as day,
           count(e.id) filter (where e.name = 'visit') as visits,
           count(e.id) filter (where e.name = 'visit' and e.props->>'new' = '1') as new_visits,
           count(e.id) filter (where e.name = 'gate') as gate,
           count(e.id) filter (where e.name in ('login', 'signup')) as started
    from generate_series(d0, d1, interval '1 day') g(d)
    left join ev e on e.day = g.d::date
    group by g.d
  ),
  funnel as (
    select case when name in ('login', 'signup') then name || '_' || coalesce(props->>'mode', 'x') else name end as k, count(*) as c
    from ev where name <> 'visit' group by 1
  ),
  visit_props as (select props from ev where name = 'visit')
  select jsonb_build_object(
    'days', p_days,
    'first_day', (select min(day) from public.analytics_events),
    'daily', (select coalesce(jsonb_agg(to_jsonb(daily) order by daily.day), '[]'::jsonb) from daily),
    'funnel', (select coalesce(jsonb_object_agg(k, c), '{}'::jsonb) from funnel),
    'src', (select coalesce(jsonb_object_agg(k, c), '{}'::jsonb) from (select coalesce(props->>'src', 'direct') k, count(*) c from visit_props group by 1) s),
    'device', (select coalesce(jsonb_object_agg(k, c), '{}'::jsonb) from (select coalesce(props->>'device', 'other') k, count(*) c from visit_props group by 1) s),
    'os', (select coalesce(jsonb_object_agg(k, c), '{}'::jsonb) from (select coalesce(props->>'os', 'other') k, count(*) c from visit_props group by 1) s),
    'pwa', (select count(*) from visit_props where props->>'pwa' = '1')
  ) into result;
  return result;
end $$;
revoke all on function public.admin_analytics(int) from public, anon;
grant execute on function public.admin_analytics(int) to authenticated;

commit;

-- 확인용: 세 칸 모두 true 가 나오면 준비 끝
select to_regclass('public.analytics_events') is not null as table_ready,
       has_function_privilege('anon', 'public.track_event(text, jsonb)', 'execute') as can_track,
       not has_function_privilege('anon', 'public.admin_analytics(int)', 'execute') as admin_only;
