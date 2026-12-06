-- M0NEY FL0W 서버 잠금키 + 카카오 계정으로 비밀번호 다시 정하기 + 관리자가 링크 미리보기 이미지 바꾸기
-- (Supabase SQL Editor에서 한 번 실행하세요. 여러 번 실행해도 안전합니다.)
-- 카카오로 로그인한 본인에게만, 시도 횟수를 제한하며 ‘서버 비밀 값으로 만든 HMAC’을 돌려줘요.
-- 브라우저는 (이름+비밀번호로 만든 값) + (이 HMAC)을 합쳐 암호화 키를 만들어요.
-- 그래서 암호화된 데이터(vaults)가 새어 나가도, 서버 비밀 값 없이는 비밀번호를 대입해 풀 수 없고,
-- 서버를 통한 대입은 계정당 15분 20회·하루 200회로 막혀요.
-- 서버 비밀 값은 Supabase Vault에 암호화돼 보관되고, 이 함수 안에서만 꺼내 써요.

begin;

-- 1) 서버 비밀 값(32바이트)을 한 번만 만들어 Vault에 보관
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'm0neyfl0w_unlock_pepper') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'm0neyfl0w_unlock_pepper', 'M0NEY FL0W 서버 잠금키 (지우거나 바꾸면 기존 내역을 열 수 없게 됩니다)');
  end if;
end $$;

-- 2) 잠금 해제 시도 기록(시도 횟수 제한용)
create table if not exists public.unlock_attempts (
  user_id uuid not null references auth.users(id) on delete cascade,
  at      timestamptz not null default now()
);
create index if not exists unlock_attempts_user_at on public.unlock_attempts (user_id, at desc);
alter table public.unlock_attempts enable row level security;
revoke all on public.unlock_attempts from anon, authenticated;

-- 3) 잠금키 함수
create or replace function public.unlock_key(p_proof text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  pepper text;
begin
  if uid is null then raise exception 'login_required'; end if;
  if p_proof is null or p_proof !~ '^[0-9a-f]{64}$' then raise exception 'bad_proof'; end if;
  if (select count(*) from public.unlock_attempts where user_id = uid and at > now() - interval '15 minutes') >= 20
     or (select count(*) from public.unlock_attempts where user_id = uid and at > now() - interval '1 day') >= 200 then
    raise exception 'too_many';
  end if;
  insert into public.unlock_attempts(user_id) values (uid);
  delete from public.unlock_attempts where user_id = uid and at < now() - interval '2 days';
  select decrypted_secret into pepper from vault.decrypted_secrets where name = 'm0neyfl0w_unlock_pepper';
  if pepper is null then raise exception 'not_ready'; end if;
  return encode(extensions.hmac(decode(p_proof, 'hex'), decode(pepper, 'hex'), 'sha256'), 'hex');
end $$;
revoke all on function public.unlock_key(text) from public, anon;
grant execute on function public.unlock_key(text) to authenticated;

-- 4) 비밀번호 복구용 서버 비밀 값(32바이트) — 잠금키와 따로 보관
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'm0neyfl0w_recovery_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'm0neyfl0w_recovery_key', 'M0NEY FL0W 비밀번호 복구 열쇠 (지우거나 바꾸면 기존 내역의 카카오 복구가 안 됩니다)');
  end if;
end $$;

create table if not exists public.recovery_attempts (
  user_id uuid not null references auth.users(id) on delete cascade,
  at      timestamptz not null default now()
);
create index if not exists recovery_attempts_user_at on public.recovery_attempts (user_id, at desc);
alter table public.recovery_attempts enable row level security;
revoke all on public.recovery_attempts from anon, authenticated;

-- 5) 복구 열쇠 함수: 카카오로 로그인한 본인에게만, (본인 계정 + 저장소 이름)에 묶인 값을 돌려줘요.
--    다른 계정의 저장소 이름을 넣어도 그 계정의 열쇠는 나오지 않아요. 1시간 30회·하루 100회까지.
create or replace function public.recovery_key(p_name_id text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  secret text;
begin
  if uid is null then raise exception 'login_required'; end if;
  if p_name_id is null or p_name_id !~ '^(v-[0-9a-f]{32}|vault)$' then raise exception 'bad_name'; end if;
  -- 잠긴 화면을 다른 사람이 쓰는 걸 막으려고, 10분 안에 카카오로 다시 로그인한 경우에만 복구 열쇠를 줘요 (supabase/reauth.sql 필요)
  if not public._recent_auth(600) then raise exception 'reauth_required'; end if;
  if (select count(*) from public.recovery_attempts where user_id = uid and at > now() - interval '1 hour') >= 30
     or (select count(*) from public.recovery_attempts where user_id = uid and at > now() - interval '1 day') >= 100 then
    raise exception 'too_many';
  end if;
  insert into public.recovery_attempts(user_id) values (uid);
  delete from public.recovery_attempts where user_id = uid and at < now() - interval '2 days';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'm0neyfl0w_recovery_key';
  if secret is null then raise exception 'not_ready'; end if;
  return encode(extensions.hmac(convert_to('m0neyfl0w-recovery:' || uid::text || ':' || p_name_id, 'utf8'), decode(secret, 'hex'), 'sha256'), 'hex');
end $$;
revoke all on function public.recovery_key(text) from public, anon;
grant execute on function public.recovery_key(text) to authenticated;

-- 6) 관리자 페이지에서 링크 미리보기 이미지(site/og/og-image.jpg)를 같은 주소에 덮어쓸 수 있게
--    (덮어쓰기에는 읽기 권한도 필요해요. 공개 저장소라 이미지는 원래 누구나 볼 수 있고, 이 권한은 관리자 목록 조회용이에요.)
drop policy if exists "site admin select" on storage.objects;
create policy "site admin select" on storage.objects for select to authenticated using (bucket_id = 'site' and public.is_admin());

commit;

-- 확인용: 다섯 칸 모두 true 가 나오면 준비 끝 (서버 비밀 값 자체는 보이지 않아요)
select exists (select 1 from vault.secrets where name = 'm0neyfl0w_unlock_pepper') as pepper_ready,
       has_function_privilege('authenticated', 'public.unlock_key(text)', 'execute') as can_call,
       exists (select 1 from vault.secrets where name = 'm0neyfl0w_recovery_key') as recovery_ready,
       has_function_privilege('authenticated', 'public.recovery_key(text)', 'execute') as can_recover,
       exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'site admin select') as og_ready;
