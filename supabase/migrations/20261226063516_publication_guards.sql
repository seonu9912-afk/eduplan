-- Preserve the same transaction and lock order as a normal calendar save.
create function private.require_empty_calendar(target uuid,year_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not private.can_plan(target,'calendar')
    or not exists(select from public.academic_years where workspace_id=target and id=year_id) then
    raise exception '학사일정 편성 권한을 확인하세요.' using errcode='42501';
  end if;
  perform private.lock_workspace_grade_count(target);
  perform pg_advisory_xact_lock(hashtextextended(year_id::text,2));
  if exists (select from public.school_plan_publications p where p.workspace_id=target
        and p.academic_year_id=year_id and p.domain='calendar')
    or exists (select from public.events e where e.workspace_id=target and e.academic_year_id=year_id)
    or exists (select from public.annual_academic_plans a where a.workspace_id=target and a.academic_year_id=year_id
      and (coalesce(a.document->'days','{}'::jsonb)<>'{}'::jsonb
        or coalesce(a.document->'vacations','[]'::jsonb)<>'[]'::jsonb
        or coalesce(a.document->'holidays','{}'::jsonb)='{}'::jsonb))
    or not exists (select from public.annual_academic_plans a where a.workspace_id=target and a.academic_year_id=year_id)
  then
    raise exception '기존 초안과 공개본 또는 공휴일 정보를 확인하세요. 자동 편성을 중단했습니다.' using errcode='23514';
  end if;
end;
$$;
revoke all on function private.require_empty_calendar(uuid,uuid) from public, anon;
grant execute on function private.require_empty_calendar(uuid,uuid) to authenticated;

create or replace function public.save_calendar_changes(target uuid, year_id uuid, changes jsonb, initial_document jsonb, operation text default '수정')
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if operation='전년도 공개본 기반 초안' then
    perform private.require_empty_calendar(target,year_id);
  end if;
  return private.save_calendar_changes(target,year_id,changes,initial_document,operation);
end;
$$;

-- Run before publication, leaving draft saves and earlier immutable snapshots untouched.
create function private.check_pending_activities() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if coalesce(new.document#>'{timetableConfig,pendingActivities}','[]'::jsonb)<>'[]'::jsonb then
    raise exception '수업 구성에서 미구성 N+1 배당을 확인하세요.' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function private.check_pending_activities() from public,anon,authenticated;
create trigger check_pending_activities before insert on public.timetable_publications
  for each row execute function private.check_pending_activities();
