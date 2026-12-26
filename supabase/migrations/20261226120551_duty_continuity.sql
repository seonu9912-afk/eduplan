-- Resolve the latest effective appointment before checking status or account.
-- A disconnected, retired or replaced appointment cannot fall back to an older grant.
create or replace function private.can_plan(target uuid,area text) returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and private.workspace_role(target) is not null and (
    exists(select 1 from public.planning_permissions p join public.schools s on s.id=p.workspace_id
      where p.workspace_id=target and p.user_id=auth.uid() and p.domain=area and p.can_edit)
    or exists (
      select 1 from (select positions from private.duty_revisions
        where workspace_id=target and starts_on <= (now() at time zone 'Asia/Seoul')::date
        order by starts_on desc,revision desc limit 1) active
      cross join lateral jsonb_array_elements(active.positions) pos
      join public.staff_appointments assigned on assigned.workspace_id=target
        and (pos->'people') ? assigned.id::text
      cross join lateral (
        select a.user_id,a.status from public.staff_appointments a
        join public.academic_years y on y.workspace_id=target and y.id=a.academic_year_id
        where a.workspace_id=target and a.teacher_id=assigned.teacher_id
          and y.year<=extract(year from (now() at time zone 'Asia/Seoul')-interval '2 months')
        order by y.year desc limit 1
      ) latest
      where latest.user_id=auth.uid() and latest.status='재직' and (pos->'permissions') ? area
    )
  )
$$;

-- Cancellation archives the planned date and keeps the original positions.
alter table private.duty_revisions add column cancelled_start date, add column cancelled_at timestamptz,
  add column cancelled_by uuid references auth.users(id) on delete set null;

create function private.manage_duty_revision(target uuid,expected integer,entries jsonb,apply_on date,cancel_booking boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  snapshot jsonb;
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if auth.uid() is null or private.workspace_role(target) is distinct from 'admin' then
    raise exception '관리자만 업무분장을 변경할 수 있습니다.' using errcode='42501';
  end if;
  if cancel_booking then
    perform pg_advisory_xact_lock(hashtextextended(target::text,42));
    if entries is not null or apply_on is not null or expected is distinct from
      (select max(revision) from private.duty_revisions where workspace_id=target)
      then raise exception '최신 예약을 다시 확인해 주세요.'; end if;
    update private.duty_revisions set cancelled_start=starts_on, starts_on=null,
      cancelled_at=clock_timestamp(), cancelled_by=auth.uid()
    where workspace_id=target and starts_on>today;
    if not found then raise exception '취소할 예약이 없습니다.'; end if;
    select positions into entries from private.duty_revisions where workspace_id=target and revision=expected;
  end if;
  snapshot:=private.duty_book(target,expected,entries,apply_on);
  return snapshot || jsonb_build_object(
    'scheduled',(select max(starts_on) from private.duty_revisions where workspace_id=target and starts_on>today),
    'identities',coalesce((select jsonb_object_agg(a.id,a.teacher_id)
      from public.staff_appointments a where a.workspace_id=target and exists (
        select from jsonb_array_elements(snapshot->'positions') pos where (pos->'people') ? a.id::text
      )),'{}'::jsonb));
end $$;

create function public.manage_duty_revision(target uuid,expected integer,entries jsonb,apply_on date,cancel_booking boolean)
returns jsonb language sql security invoker set search_path='' as $$
  select private.manage_duty_revision(target,expected,entries,apply_on,cancel_booking)
$$;
revoke all on function private.manage_duty_revision(uuid,integer,jsonb,date,boolean), public.manage_duty_revision(uuid,integer,jsonb,date,boolean) from public,anon;
grant execute on function private.manage_duty_revision(uuid,integer,jsonb,date,boolean), public.manage_duty_revision(uuid,integer,jsonb,date,boolean) to authenticated;

alter table public.staff_appointments drop constraint if exists staff_appointments_status_check;
alter table public.staff_appointments add constraint staff_appointments_status_check
  check(status in ('재직','휴직','파견','전출','퇴직','계약 종료','배치 예정'));
do $$
declare
  original text := pg_get_functiondef('private.edit_roster(uuid,uuid,jsonb)'::regprocedure);
  revised text := replace(original,$a$in ('퇴직','전출')$a$,$b$in ('퇴직','전출','계약 종료')$b$);
begin
  if revised=original then raise exception '명부 연락처 처리 조건 확인 필요'; end if;
  execute revised;
end $$;
