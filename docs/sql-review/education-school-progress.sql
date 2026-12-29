-- Acceptance review. Current saved course version only; no private drafts or full document text returned.
create function private.read_school_education_progress(target uuid,year_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare operation jsonb; summaries jsonb; school_classes jsonb;
begin
 if (select auth.uid()) is null or not coalesce(private.teaching_submission_reviewer(target),false)
 or not exists(select 1 from public.academic_years y join public.schools s on s.id=y.workspace_id where y.id=year_id and y.workspace_id=target)
 then raise exception '학교 의무교육 반영 현황 조회 권한이 없습니다.' using errcode='42501';end if;
 operation:=private.read_school_education_operation(target,year_id);
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'grade',c.grade,'class_number',c.class_number) order by c.grade,c.class_number),'[]'::jsonb) into school_classes from public.classes c where c.workspace_id=target and c.academic_year_id=year_id;
 with documents as (
  select c.id,c.subject_id,c.subject_name,c.grade,c.plan_scope,c.version,terms.semester,s.start_date,s.end_date,
    coalesce((select jsonb_agg(cl.class_id order by cl.class_id) from public.teaching_course_classes cl where cl.workspace_id=target and cl.academic_year_id=year_id and cl.course_id=c.id),'[]'::jsonb) class_ids,
    entry.value->'table' as table_data
  from public.teaching_courses c
  cross join (values (1),(2)) terms(semester)
  left join public.semesters s on s.workspace_id=target and s.academic_year_id=year_id and s.number=terms.semester
  left join public.teaching_plan_versions v on v.course_id=c.id and v.workspace_id=target and v.version=c.version
  left join lateral (select e as value from jsonb_array_elements(coalesce(v.course_snapshot->'dynamic_lesson','[]'::jsonb)) e where e->>'semester'=terms.semester::text limit 1) entry on true
  where c.workspace_id=target and c.academic_year_id=year_id and c.visibility='workspace' and not c.archived and c.subject_id is not null and c.semester in (0,terms.semester)
 ), checked as (
  select d.*,d.table_data->'educationLinks' as links,
    case when d.table_data->'educationLinks' is null then true else coalesce(
    d.table_data->'educationLinks'->>'workspace_id'=target::text and d.table_data->'educationLinks'->>'academic_year_id'=year_id::text
    and d.table_data->'educationLinks'->>'course_id'=d.id::text and d.table_data->'educationLinks'->>'semester'=d.semester::text,false) end as scope_valid
  from documents d
 )
 select coalesce(jsonb_agg(jsonb_build_object('course_id',d.id,'subject_id',d.subject_id,'subject_name',d.subject_name,'grade',d.grade,'semester',d.semester,
 'plan_scope',d.plan_scope,'course_version',d.version,'class_ids',d.class_ids,'has_table',d.table_data is not null,'operation_version',(d.links->>'operation_version')::integer,
 'scope_valid',d.scope_valid,'start',d.start_date,'end',d.end_date,'facts',coalesce((
  select jsonb_agg(jsonb_build_object('assignment_id',f.assignment_id,'unit',f.unit,'amount',f.amount,'linked_rows',f.linked_rows) order by f.assignment_id,f.unit)
  from (select l->>'assignment_id' assignment_id,l->>'unit' unit,sum((l->>'amount')::numeric) amount,count(distinct l->>'row_id') linked_rows
    from jsonb_array_elements(coalesce(d.links->'links','[]'::jsonb)) l
    where d.scope_valid and exists(select 1 from jsonb_array_elements(d.table_data->'rows') r where r->>'id'=l->>'row_id')
    and exists(select 1 from jsonb_array_elements(d.table_data->'columns') col where col->>'id'=l->>'column_id' and col->>'type' in ('text','calendar','assessment'))
    group by l->>'assignment_id',l->>'unit') f
 ),'[]'::jsonb)) order by d.grade,d.subject_name,d.semester,d.id),'[]'::jsonb) into summaries from checked d;
 return jsonb_build_object('operation',operation,'courses',summaries,'classes',school_classes);
end $fn$;
create function public.read_school_education_progress(target uuid,year_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $fn$select private.read_school_education_progress(target,year_id)$fn$;
revoke all on function private.read_school_education_progress(uuid,uuid),public.read_school_education_progress(uuid,uuid) from public,anon,authenticated;
grant execute on function private.read_school_education_progress(uuid,uuid),public.read_school_education_progress(uuid,uuid) to authenticated;
