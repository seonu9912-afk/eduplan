-- Acceptance review: requires education requirement and operation storage.
-- No historical versions are rewritten. Patch the installed writer to keep its existing checks.
create function private.validate_education_row_links(target_course uuid,term integer,table_data jsonb,prior_links jsonb) returns void
language plpgsql security invoker set search_path='' as $fn$
declare c public.teaching_courses%rowtype; d jsonb:=table_data->'educationLinks'; plan jsonb; criteria jsonb; latest_operation integer; latest_requirement integer; op integer; term_start date; term_end date;
begin
 if d is null then return;end if;
 select * into strict c from public.teaching_courses where id=target_course;
 if c.visibility<>'workspace' or c.subject_id is null or (d->>'workspace_id')::uuid<>c.workspace_id or (d->>'academic_year_id')::uuid<>c.academic_year_id or (d->>'course_id')::uuid<>c.id or (d->>'semester')::integer<>term
 then raise exception '교육 의무 연결의 학교·학년도·교과·학기를 확인하세요.' using errcode='22023';end if;
 op:=(d->>'operation_version')::integer;
 if exists(select 1 from jsonb_array_elements(d->'links') l group by (l->>'id')::uuid having count(*)>1)
 or exists(select 1 from jsonb_array_elements(d->'links') l group by (l->>'assignment_id')::uuid,(l->>'row_id')::uuid having count(*)>1)
 or exists(select 1 from jsonb_array_elements(d->'links') l where (l->>'amount' is null) is distinct from (l->>'unit' is null) or btrim(l->>'label')=''
  or not exists(select 1 from jsonb_array_elements((table_data->'rows')||(table_data->'retiredRows')) r where r->>'id'=l->>'row_id')
  or not exists(select 1 from jsonb_array_elements((table_data->'columns')||(table_data->'retiredColumns')) col where col->>'id'=l->>'column_id' and col->>'type' in ('text','calendar','assessment')))
 then raise exception '교육 의무 연결의 행·열·반영량 또는 중복을 확인하세요.' using errcode='22023';end if;
 -- Unchanged links may survive a later operation revision or a course scope change.
 -- They retain their pinned historical meaning, and still require valid row/column anchors.
 if d is not distinct from prior_links then return;end if;
 select max(v.version) into latest_operation from private.school_education_operation_versions v where v.workspace_id=c.workspace_id and v.academic_year_id=c.academic_year_id;
 select max(v.version) into latest_requirement from private.school_education_requirements_versions v where v.workspace_id=c.workspace_id and v.academic_year_id=c.academic_year_id;
 select v.plan,r.settings into plan,criteria from private.school_education_operation_versions v join private.school_education_requirements_versions r on r.workspace_id=v.workspace_id and r.academic_year_id=v.academic_year_id and r.version=v.requirement_version where v.workspace_id=c.workspace_id and v.academic_year_id=c.academic_year_id and v.version=op;
 if plan is null or latest_operation is distinct from op or latest_requirement is distinct from (plan->>'requirement_version')::integer
 then raise exception '학교 운영계획 또는 교육 의무 기준이 변경되었습니다. 연결을 확인하세요.' using errcode='40001';end if;
 select s.start_date,s.end_date into term_start,term_end from public.semesters s where s.workspace_id=c.workspace_id and s.academic_year_id=c.academic_year_id and s.number=term;
 if exists(select 1 from jsonb_array_elements(d->'links') l where not exists(
 select 1 from jsonb_array_elements(plan->'assignments') a
 cross join lateral jsonb_array_elements(criteria->'requirements') r
 cross join lateral jsonb_array_elements(r->'rules') u
 where (a->>'id')::uuid=(l->>'assignment_id')::uuid
 and a->>'method'='subject' and (a->>'subject_id')::uuid=c.subject_id
 and (a->>'grade' is null or (a->>'grade')::integer=c.grade)
 and (a->>'semester' is null or (a->>'semester')::integer=term)
 and (a->>'class_id' is null or exists(select 1 from public.teaching_course_classes cl where cl.course_id=c.id and cl.workspace_id=c.workspace_id and cl.academic_year_id=c.academic_year_id and cl.class_id=(a->>'class_id')::uuid))
 and (term_start is null or term_end is null or ((a->'period'->>'start' is null or (a->'period'->>'start')::date<=term_end) and (a->'period'->>'end' is null or (a->'period'->>'end')::date>=term_start)))
 and (r->>'active')::boolean and (u->>'id')::uuid=(a->>'rule_id')::uuid
 and (jsonb_array_length(u->'scope'->'grades')=0 or u->'scope'->'grades' @> jsonb_build_array(c.grade))
 and l->>'label'=r->>'name'
 and (case when a->'planned_metric'->>'kind'='quantity' then l->>'unit'=a->'planned_metric'->>'unit' and l->>'amount' is not null else l->>'unit' is null and l->>'amount' is null end)
 ))
 then raise exception '교과 배정·단위·교육 의무 이름을 확인하세요.' using errcode='22023';end if;
end $fn$;
revoke all on function private.validate_education_row_links(uuid,integer,jsonb,jsonb) from public,anon,authenticated;

do $migration$
declare body text; old_schema text; schema_doc jsonb;
 anchor text:=' rows:=(payload->''table''->''rows'')||(payload->''table''->''retiredRows'');';
begin
 select pg_get_functiondef('private.save_dynamic_teaching_draft(uuid,integer,integer,jsonb)'::regprocedure) into body;
 old_schema:=split_part(body,'$schema$',2);
 if coalesce(old_schema,'')='' or (length(body)-length(replace(body,anchor,'')))/length(anchor)<>1 then raise exception 'Unexpected dynamic teaching draft writer';end if;
 schema_doc:=jsonb_set(old_schema::jsonb,'{properties,table,properties,educationLinks}',$links${"type":"object","properties":{"schema_version":{"const":1},"workspace_id":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"academic_year_id":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"course_id":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"semester":{"enum":[1,2]},"operation_version":{"type":"integer","minimum":1,"maximum":2147483647},"links":{"type":"array","maxItems":5000,"items":{"type":"object","properties":{"id":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"assignment_id":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"row_id":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"column_id":{"type":"string","minLength":1,"maxLength":100},"amount":{"anyOf":[{"type":"null"},{"type":"number","exclusiveMinimum":0,"maximum":100000}]},"unit":{"enum":[null,"lesson","hour","minute","occurrence"]},"note":{"type":"string","minLength":0,"maxLength":2000},"label":{"type":"string","minLength":1,"maxLength":160}},"required":["id","assignment_id","row_id","column_id","amount","unit","note","label"],"additionalProperties":false}}},"required":["schema_version","workspace_id","academic_year_id","course_id","semester","operation_version","links"],"additionalProperties":false}$links$::jsonb);
 body:=replace(body,'$schema$'||old_schema||'$schema$','$schema$'||schema_doc::text||'$schema$');
 body:=replace(body,anchor,anchor||$guard$
 perform private.validate_education_row_links(target_course,term,payload->'table',previous.payload->'table'->'educationLinks');
 $guard$);
 execute body;
end $migration$;

-- Shared submission views omit archived row/column connections, as they already omit archived cells.
create or replace function private.visible_dynamic_lesson_tables(tables jsonb) returns jsonb
language sql immutable set search_path='' as $fn$
 select jsonb_agg(entry || jsonb_build_object('table', (entry->'table')||
   jsonb_build_object('retiredColumns','[]'::jsonb,'retiredRows','[]'::jsonb,'rows',
     (select coalesce(jsonb_agg(row || jsonb_build_object('cells',
       (select coalesce(jsonb_object_agg(k.key,k.value),'{}'::jsonb) from jsonb_each(row->'cells') k
        where exists(select 1 from jsonb_array_elements(entry->'table'->'columns') col where col->>'id'=k.key))
     ) order by n),'[]'::jsonb) from jsonb_array_elements(entry->'table'->'rows') with ordinality as r(row,n))
   ) || case when entry->'table' ? 'educationLinks' then jsonb_build_object('educationLinks',
    jsonb_set(entry->'table'->'educationLinks','{links}',(select coalesce(jsonb_agg(l order by n),'[]'::jsonb)
      from jsonb_array_elements(entry->'table'->'educationLinks'->'links') with ordinality as x(l,n)
      where exists(select 1 from jsonb_array_elements(entry->'table'->'rows') r where r->>'id'=l->>'row_id')
      and exists(select 1 from jsonb_array_elements(entry->'table'->'columns') col where col->>'id'=l->>'column_id')))
   ) else '{}'::jsonb end
 )) order by entry->>'semester')
 from jsonb_array_elements(tables) entry
$fn$;
revoke all on function private.visible_dynamic_lesson_tables(jsonb) from public,anon,authenticated;
