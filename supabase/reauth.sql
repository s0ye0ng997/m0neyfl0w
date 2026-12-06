-- M0NEY FL0W 잠긴 화면 보호 (Supabase SQL Editor에서 한 번 실행하세요. 여러 번 실행해도 안전합니다.)
-- 자동 잠금은 화면만 잠그고 카카오 로그인은 유지돼요. 그래서 잠긴 기기를 다른 사람이 쓰면
-- '비밀번호를 잊으셨나요?'로 새 비밀번호를 정하거나 내역을 지울 수 있었어요.
-- 이제 비밀번호 복구·내역 초기화는 "10분 안에 카카오로 다시 로그인한 경우"에만 서버가 허락해요.

begin;

-- 1) 최근 로그인 확인: 로그인 토큰(JWT)의 amr 에 담긴 '카카오로 로그인한 시각'이 p_seconds 초 안인지
--    (로그인 유지·토큰 갱신으로는 이 시각이 바뀌지 않고, 카카오로 다시 로그인해야 새로 찍혀요)
create or replace function public._recent_auth(p_seconds int default 600)
returns boolean language sql stable set search_path = '' as $$
  select coalesce((
    select max((a->>'timestamp')::bigint)
    from jsonb_array_elements(case when jsonb_typeof(auth.jwt()->'amr') = 'array' then auth.jwt()->'amr' else '[]'::jsonb end) a
  ), 0) > extract(epoch from now()) - p_seconds
$$;
revoke all on function public._recent_auth(int) from public, anon;
grant execute on function public._recent_auth(int) to authenticated;

-- 2) 비밀번호 복구 열쇠: 최근 로그인한 경우에만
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

-- 3) 내역 삭제(초기화): 본인 + 최근 로그인한 경우에만 (관리자 기능은 별도 함수라 영향 없음)
drop policy if exists "본인 내역 삭제" on public.vaults;
create policy "본인 내역 삭제" on public.vaults for delete to authenticated using ((select auth.uid()) = user_id and public._recent_auth(600));

-- 4) 관리자 내부 확인 함수는 클라이언트가 직접 부를 수 없게 (admin.sql 을 다시 실행해도 유지)
revoke all on function public._require_admin() from public, anon, authenticated;

commit;

-- 확인용: 세 칸 모두 true 가 나오면 준비 끝
select exists (select 1 from pg_proc where proname = '_recent_auth') as reauth_ready,
       exists (select 1 from pg_policies where tablename = 'vaults' and policyname = '본인 내역 삭제' and qual like '%_recent_auth%') as delete_guarded,
       position('reauth_required' in pg_get_functiondef('public.recovery_key(text)'::regprocedure)) > 0 as recovery_guarded;
