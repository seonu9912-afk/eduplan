-- One version for the lesson sheet and its assessment. The existing writers
-- validate permissions, schemas, school templates, and both optimistic locks.
create function private.save_teaching_document_release(
 target_course uuid, term integer, expected_version integer, expected_draft integer,
 payload jsonb, plan jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 c public.teaching_courses%rowtype;
 previous jsonb; tables jsonb; saved jsonb; revision integer; doc jsonb; refs jsonb;
begin
 if auth.uid() is null or not coalesce(private.teaching_plan_write_access(target_course),false) then
   raise exception '담당 계획 저장 권한이 없습니다.' using errcode='42501';
 end if;
 select * into c from public.teaching_courses where id=target_course for update;
 if not found or c.archived or c.version is distinct from expected_version
    or expected_draft is null or expected_draft<0 or term is null or term not in (1,2)
    or c.semester not in (0,term) then
   raise exception '계획 버전 또는 학기를 확인하세요.' using errcode='40001';
 end if;
 if payload is null or plan is null or plan->>'lesson_status' is distinct from '작성 중' then
   raise exception '작성 중인 계획을 확인하세요.' using errcode='22023';
 end if;
 select p.document into strict doc from public.teaching_plans p where p.course_id=c.id;
 previous:=private.find_compatible_dynamic_lesson(c.id,c.version,doc);
 -- Evaluate the legacy-plan exemption against the *old* document before a
 -- first save can introduce any titled units.
 if expected_draft=0 and c.visibility='workspace' and payload->'source'='null'::jsonb
   and not exists(select 1 from jsonb_array_elements(doc->'units') u where btrim(coalesce(u->>'title',''))<>'')
   and exists(
     select 1 from (
       select v.settings from private.teaching_template_catalog_versions v
       where v.workspace_id=c.workspace_id and v.academic_year_id=c.academic_year_id
       order by v.version desc limit 1
     ) latest cross join lateral jsonb_array_elements(latest.settings->'distributions') d
     where (d->>'semester')::int=term and (d->>'grade')::int=c.grade and (d->>'subjectId')::uuid=c.subject_id
   ) then raise exception '현재 배부된 원본 양식을 사용하세요.' using errcode='22023';
 end if;
 -- The draft validator resolves references against the plan in this transaction.
 -- A stale draft or an invalid reference rolls back the revision as well.
 revision:=private.save_teaching_plan(c.id,c.version,plan,false);
 saved:=private.save_dynamic_teaching_draft(c.id,term,expected_draft,payload);
 select p.document into strict doc from public.teaching_plans p where p.course_id=c.id;
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'label',concat_ws(' ',a.code,a.content))),'[]'::jsonb)
 into refs from public.achievement_standards a where a.workspace_id=c.workspace_id
 and exists(select 1 from jsonb_array_elements(payload->'table'->'rows') r
   cross join lateral jsonb_each(r->'cells') k where (k.value->'ids') ? a.id::text);
 select jsonb_agg(entry order by entry->>'semester') into tables from (
   select entry from jsonb_array_elements(coalesce(previous,'[]')) entry where entry->>'semester'<>term::text
   union all select jsonb_build_object('semester',term,'table',saved->'payload'->'table','references',refs)
 ) entries;
 tables:=private.refresh_dynamic_lesson_assessments(tables,doc);
 update public.teaching_plan_versions
 set course_snapshot=course_snapshot||jsonb_build_object('dynamic_lesson',tables)
 where course_id=c.id and version=revision;
 if not found then raise exception '저장 이력을 확인하세요.'; end if;
 return jsonb_build_object('draft',saved,'course_version',revision,'tables',tables,'document',doc);
end $$;

create function public.save_teaching_document_release(
 target_course uuid, term integer, expected_version integer, expected_draft integer,
 payload jsonb, plan jsonb
) returns jsonb language sql security invoker set search_path='' as $$
 select private.save_teaching_document_release(target_course,term,expected_version,expected_draft,payload,plan)
$$;
revoke all on function private.save_teaching_document_release(uuid,integer,integer,integer,jsonb,jsonb),
 public.save_teaching_document_release(uuid,integer,integer,integer,jsonb,jsonb) from public,anon,authenticated;
grant execute on function private.save_teaching_document_release(uuid,integer,integer,integer,jsonb,jsonb),
 public.save_teaching_document_release(uuid,integer,integer,integer,jsonb,jsonb) to authenticated;
