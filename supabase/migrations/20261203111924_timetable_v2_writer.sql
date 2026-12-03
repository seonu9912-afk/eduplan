-- The legacy writer reconstructs all relational rows in one transaction.
-- Raising here also rolls back those writes and its before-save archive.
create function private.guard_timetable_v2_write() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  entry jsonb;
  person jsonb;
  seen text[];
begin
  if tg_op='UPDATE' and old.document->>'timetableModelVersion'='2'
     and new.document is distinct from old.document
     and current_setting('eduplan.timetable_writer',true) is distinct from '2' then
    -- Publication may refresh the cached roster at the same draft version.
    -- Permit only the exact projection returned by the authoritative reader.
    if new.version<>old.version or new.document is distinct from
       (private.read_timetable_document(old.workspace_id,old.academic_year_id)->'document') then
      raise exception '새 시간표의 수업 정보를 보호하기 위해 최신 편집기에서 다시 열어 주세요.';
    end if;
  end if;
  if new.document->>'timetableModelVersion' is distinct from '2' then return new; end if;
  for entry in select value from jsonb_array_elements(
       coalesce(new.document->'weekly','[]') || coalesce(new.document#>'{timetableConfig,lessons}','[]') ||
       coalesce(new.document->'overrides','[]')) loop
    seen:=array[coalesce(entry->>'teacherId','')];
    for person in select value from jsonb_array_elements(coalesce(entry->'additionalTeachers','[]')) loop
      if coalesce(person->>'teacherId','')=any(seen) or not exists(
         select 1 from public.staff_appointments a where a.workspace_id=new.workspace_id and
           a.academic_year_id=new.academic_year_id and a.id::text=person->>'teacherId') then
        raise exception '참여 교원의 중복·학교·학년도 연결을 확인하세요.';
      end if;
      seen:=array_append(seen,person->>'teacherId');
    end loop;
  end loop;
  return new;
end $$;
revoke all on function private.guard_timetable_v2_write() from public,anon,authenticated;
create trigger guard_timetable_v2_write before insert or update of document on public.timetable_documents
for each row execute function private.guard_timetable_v2_write();

create function public.save_timetable_document_v2(target uuid,year_id uuid,expected_version integer,next_document jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare previous_writer text:=current_setting('eduplan.timetable_writer',true); result jsonb;
begin
  perform set_config('eduplan.timetable_writer','2',true);
  result:=private.save_timetable_document(target,year_id,expected_version,
    next_document||jsonb_build_object('timetableModelVersion',2));
  perform set_config('eduplan.timetable_writer',coalesce(previous_writer,''),true);
  return result;
end $$;
revoke all on function public.save_timetable_document_v2(uuid,uuid,integer,jsonb) from public,anon;
grant execute on function public.save_timetable_document_v2(uuid,uuid,integer,jsonb) to authenticated;
