-- M0NEY FL0W 도배 방지 강화 (Supabase SQL Editor에서 한 번 실행하세요. 여러 번 실행해도 안전합니다.)
-- 1) 접속지(IP)를 보낸 사람이 바꿀 수 없는 값(Cloudflare가 확인한 주소)으로 확인해요.
-- 2) 접속지는 서버 비밀 값을 섞고 날짜마다 바뀌는 방식으로만 바꿔서 저장해요. 운영자도 원래 IP를 알아낼 수 없어요.
-- 3) 방문 통계도 같은 접속지에서 하루 200건까지만 받아, 가짜 기록으로 통계를 채우거나 망가뜨리지 못하게 해요.

begin;

-- 비밀 값(32바이트)을 한 번만 만들어 Vault에 보관
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'm0neyfl0w_client_salt') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'm0neyfl0w_client_salt', 'M0NEY FL0W 도배 방지용 접속지 해시 비밀 값');
  end if;
end $$;

-- 접속지 해시: (오늘 날짜 + 접속지)를 비밀 값으로 HMAC. 서버 함수 안에서만 써요.
create or replace function public._client_hash()
returns text language plpgsql stable set search_path = '' as $$
declare
  h json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  ip text := coalesce(nullif(h->>'cf-connecting-ip', ''), nullif(h->>'x-real-ip', ''),
                      nullif(trim(split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1)), ''), 'unknown');
  secret text;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'm0neyfl0w_client_salt';
  if secret is null then raise exception 'not_ready'; end if;
  return encode(extensions.hmac(convert_to(((now() at time zone 'Asia/Seoul')::date)::text || '|' || ip, 'utf8'), decode(secret, 'hex'), 'sha256'), 'hex');
end $$;
revoke all on function public._client_hash() from public, anon, authenticated;

-- 방문 통계 도배 방지용 하루 카운터 (접속지 해시와 건수만, 이틀 뒤 삭제)
create table if not exists public.analytics_limits (
  day         date not null,
  client_hash text not null,
  n           int not null default 0,
  primary key (day, client_hash)
);
alter table public.analytics_limits enable row level security;
revoke all on public.analytics_limits from anon, authenticated;

-- 의견 보내기: 새 접속지 확인 방식으로
create or replace function public.submit_feedback(p_kind text, p_message text, p_contact text default null, p_context jsonb default null)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  h text := public._client_hash();  -- 접속지를 알아볼 수 없게 바꾼 값(서버 비밀 값 + 날짜별로 바뀜, supabase/client-guard.sql)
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

-- 방문 통계: 접속지별 하루 한도 추가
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

-- 예전 방식(md5)으로 남은 접속지 값은 지워요 (도배 방지는 최근 1시간만 보면 돼요)
update public.feedback set client_hash = null where client_hash is not null and created_at < now() - interval '1 hour';

commit;

-- 확인용: 세 칸 모두 true 가 나오면 준비 끝
select exists (select 1 from vault.secrets where name = 'm0neyfl0w_client_salt') as salt_ready,
       position('_client_hash' in pg_get_functiondef('public.submit_feedback(text,text,text,jsonb)'::regprocedure)) > 0 as feedback_guarded,
       position('analytics_limits' in pg_get_functiondef('public.track_event(text,jsonb)'::regprocedure)) > 0 as stats_guarded;
