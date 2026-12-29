-- Candidate: preserve live event and calendar class references during reduction.
create or replace function private.guard_class_calendar_delete()
returns trigger language plpgsql security definer set search_path='' as $guard$
begin
 if exists(select 1 from public.events e where e.workspace_id=old.workspace_id and e.academic_year_id=old.academic_year_id and old.id=any(e.target_class_ids))
 or exists(select 1 from public.annual_academic_plans p cross join lateral jsonb_array_elements(coalesce(p.document->'allocations','[]'::jsonb)) a where p.workspace_id=old.workspace_id and p.academic_year_id=old.academic_year_id and a->>'classId'=old.id::text) then
 raise exception '학급 %학년 %반에 연결된 행사 또는 운영 교시를 먼저 정리해 주세요.',old.grade,old.class_number using errcode='23503';
 end if;
 return old;
end $guard$;
revoke all on function private.guard_class_calendar_delete() from public,anon,authenticated;
create trigger guard_class_calendar_delete before delete on public.classes for each row execute function private.guard_class_calendar_delete();
