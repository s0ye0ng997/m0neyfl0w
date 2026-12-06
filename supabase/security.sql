-- M0NEY FL0W 보안 강화 (Supabase SQL Editor에서 한 번 실행하세요. 여러 번 실행해도 안전합니다.)
-- 1) 내역 저장소(vaults): 로그인한 본인만, 정해진 형식·크기로만 읽고 쓸 수 있게
-- 2) 관리자 내부 함수는 클라이언트에서 직접 부를 수 없게
-- 내역은 브라우저에서 이름·비밀번호로 암호화한 상태(ct·iv·salt)로만 저장되므로 서버에서도 내용은 볼 수 없습니다.

begin;

-- ── 1. vaults 접근 권한: 비로그인(anon)은 아예 접근 불가, 로그인 사용자는 본인 행만 ──
revoke all on public.vaults from anon;
grant select, insert, update, delete on public.vaults to authenticated;
alter table public.vaults enable row level security;

drop policy if exists "본인 내역 읽기" on public.vaults;
drop policy if exists "본인 내역 추가" on public.vaults;
drop policy if exists "본인 내역 수정" on public.vaults;
drop policy if exists "본인 내역 삭제" on public.vaults;
create policy "본인 내역 읽기" on public.vaults for select to authenticated using ((select auth.uid()) = user_id);
create policy "본인 내역 추가" on public.vaults for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "본인 내역 수정" on public.vaults for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "본인 내역 삭제" on public.vaults for delete to authenticated using ((select auth.uid()) = user_id);

-- ── 2. 저장 형식 검사: 암호화된 묶음(ct·iv·salt)만, 이름 칸은 해시 형식만, 크기는 3MB까지 ──
alter table public.vaults drop constraint if exists vaults_name_id_format;
alter table public.vaults add constraint vaults_name_id_format check (name_id ~ '^(v-[0-9a-f]{32}|vault)$');
alter table public.vaults drop constraint if exists vaults_vault_shape;
alter table public.vaults add constraint vaults_vault_shape check (jsonb_typeof(vault) = 'object' and vault ? 'ct' and vault ? 'iv' and vault ? 'salt');
alter table public.vaults drop constraint if exists vaults_vault_size;
alter table public.vaults add constraint vaults_vault_size check (octet_length(vault::text) <= 3000000);

-- ── 3. 한 계정에 저장소는 최대 20개까지(도배·남용 방지) ──
create or replace function public._vaults_limit() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- 이미 있는 저장소를 덮어쓰는 경우(upsert)는 개수에 넣지 않아요.
  if exists (select 1 from public.vaults where user_id = new.user_id and name_id = new.name_id) then return new; end if;
  if (select count(*) from public.vaults where user_id = new.user_id) >= 20 then
    raise exception '저장소 개수 한도를 넘었습니다';
  end if;
  return new;
end $$;
revoke all on function public._vaults_limit() from public, anon, authenticated;
drop trigger if exists vaults_limit on public.vaults;
create trigger vaults_limit before insert on public.vaults for each row execute function public._vaults_limit();

-- ── 4. 관리자 내부 확인 함수는 다른 관리자 함수 안에서만 쓰여요: 클라이언트 직접 호출 막기 ──
revoke all on function public._require_admin() from public, anon, authenticated;

commit;

-- 확인용: 아래 결과에 정책 4개와 제약 3개가 보이면 끝입니다.
select policyname, cmd, roles::text from pg_policies where tablename = 'vaults' order by 1;
select conname from pg_constraint where conrelid = 'public.vaults'::regclass and conname like 'vaults_%' order by 1;
