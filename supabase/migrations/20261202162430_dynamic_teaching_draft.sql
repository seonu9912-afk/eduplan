-- Separate dynamic authoring drafts. Existing assessment, legacy units and submission snapshots remain unchanged.
create table private.dynamic_teaching_drafts (
 course_id uuid not null references public.teaching_courses(id) on delete cascade,
 semester integer not null check (semester in (1,2)),
 version integer not null check (version>0),
 payload jsonb not null check (octet_length(payload::text)<=2000000),
 updated_at timestamptz not null default now(),
 updated_by uuid not null,
 primary key(course_id,semester)
);
alter table private.dynamic_teaching_drafts enable row level security;
revoke all on private.dynamic_teaching_drafts from public,anon,authenticated;
create function private.read_dynamic_teaching_draft(target_course uuid,term integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not coalesce(private.teaching_access(target_course,false),false) then raise exception '담당 계획 조회 권한이 없습니다.' using errcode='42501';end if;
 if term not in (1,2) or not exists(select 1 from public.teaching_courses c where c.id=target_course and c.semester in (0,term)) then raise exception '학기를 확인하세요.' using errcode='22023';end if;
 select jsonb_build_object('version',d.version,'payload',d.payload,'updated_at',d.updated_at) into result from private.dynamic_teaching_drafts d where d.course_id=target_course and d.semester=term;
 return coalesce(result,jsonb_build_object('version',0,'payload',null,'updated_at',null));
end $$;
create function private.save_dynamic_teaching_draft(target_course uuid,term integer,expected_version integer,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare course public.teaching_courses%rowtype; previous private.dynamic_teaching_drafts%rowtype; template jsonb; assignment jsonb; latest jsonb; cols jsonb; rows jsonb; result jsonb; source jsonb;
begin
 if auth.uid() is null or not coalesce(private.teaching_plan_write_access(target_course),false) then raise exception '담당 계획 저장 권한이 없습니다.' using errcode='42501';end if;
 select * into course from public.teaching_courses c where c.id=target_course for update;
 if not found or course.archived or term not in (1,2) or course.semester not in (0,term) or not coalesce(private.teaching_plan_write_access(target_course),false) then raise exception '담당 계획 또는 학기를 확인하세요.' using errcode='42501';end if;
 if payload is null or octet_length(payload::text)>2000000 or not coalesce(extensions.jsonb_matches_schema($schema${"type":"object","properties":{"source":{"anyOf":[{"type":"null"},{"type":"object","properties":{"templateId":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"sourceVersion":{"type":"integer","minimum":1,"maximum":2147483647}},"required":["templateId","sourceVersion"],"additionalProperties":false}]},"table":{"type":"object","properties":{"version":{"const":1},"columns":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","minLength":1,"maxLength":100,"pattern":"\\S"},"name":{"type":"string","minLength":1,"maxLength":160,"pattern":"\\S"},"type":{"enum":["text","number","date","range","checkbox","select","month","week","hours","standards","assessment","calendar"]},"typeVersion":{"const":1},"width":{"type":"integer","minimum":60,"maximum":600},"options":{"type":"object","properties":{"choices":{"type":"array","items":{"type":"string","minLength":1,"maxLength":160,"pattern":"\\S"},"maxItems":100,"minItems":0,"uniqueItems":true},"multiple":{"type":"boolean"},"allowCustom":{"type":"boolean"},"required":{"type":"boolean"}},"required":[],"additionalProperties":false}},"required":["id","name","type","typeVersion","width","options"],"additionalProperties":false},"maxItems":60,"minItems":1},"retiredColumns":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","minLength":1,"maxLength":100,"pattern":"\\S"},"name":{"type":"string","minLength":1,"maxLength":160,"pattern":"\\S"},"type":{"enum":["text","number","date","range","checkbox","select","month","week","hours","standards","assessment","calendar"]},"typeVersion":{"const":1},"width":{"type":"integer","minimum":60,"maximum":600},"options":{"type":"object","properties":{"choices":{"type":"array","items":{"type":"string","minLength":1,"maxLength":160,"pattern":"\\S"},"maxItems":100,"minItems":0,"uniqueItems":true},"multiple":{"type":"boolean"},"allowCustom":{"type":"boolean"},"required":{"type":"boolean"}},"required":[],"additionalProperties":false}},"required":["id","name","type","typeVersion","width","options"],"additionalProperties":false},"maxItems":120,"minItems":0},"rows":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"cells":{"type":"object","additionalProperties":{"anyOf":[{"type":"string","maxLength":15000},{"type":"number"},{"type":"boolean"},{"type":"null"},{"type":"array","items":{"type":"string","maxLength":300},"maxItems":100,"minItems":0},{"type":"object","properties":{"ids":{"type":"array","items":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"maxItems":100,"minItems":0},"note":{"type":"string","maxLength":15000}},"required":["ids","note"],"additionalProperties":false},{"type":"object","properties":{"start":{"type":"string","maxLength":10},"end":{"type":"string","maxLength":10}},"required":["start","end"],"additionalProperties":false}]},"maxProperties":180}},"required":["id","cells"],"additionalProperties":false},"maxItems":500,"minItems":0},"retiredRows":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"cells":{"type":"object","additionalProperties":{"anyOf":[{"type":"string","maxLength":15000},{"type":"number"},{"type":"boolean"},{"type":"null"},{"type":"array","items":{"type":"string","maxLength":300},"maxItems":100,"minItems":0},{"type":"object","properties":{"ids":{"type":"array","items":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"maxItems":100,"minItems":0},"note":{"type":"string","maxLength":15000}},"required":["ids","note"],"additionalProperties":false},{"type":"object","properties":{"start":{"type":"string","maxLength":10},"end":{"type":"string","maxLength":10}},"required":["start","end"],"additionalProperties":false}]},"maxProperties":180}},"required":["id","cells"],"additionalProperties":false},"maxItems":500,"minItems":0}},"required":["version","columns","retiredColumns","rows","retiredRows"],"additionalProperties":false}},"required":["source","table"],"additionalProperties":false}$schema$::json,payload),false) then raise exception '동적 표 형식을 확인하세요.' using errcode='22023';end if;
 select * into previous from private.dynamic_teaching_drafts d where d.course_id=target_course and d.semester=term;
 if coalesce(previous.version,0) is distinct from expected_version then raise exception '작성본 버전이 변경되었습니다.' using errcode='40001';end if;
 source:=payload->'source';
 cols:=(payload->'table'->'columns')||(payload->'table'->'retiredColumns');
 rows:=(payload->'table'->'rows')||(payload->'table'->'retiredRows');
 if (select count(distinct c->>'id') from jsonb_array_elements(cols) c)<>jsonb_array_length(cols)
 or (select count(distinct lower(r->>'id')) from jsonb_array_elements(rows) r)<>jsonb_array_length(rows)
 or exists(select 1 from jsonb_array_elements(rows) r cross join lateral jsonb_each(r->'cells') k where not exists(select 1 from jsonb_array_elements(cols) c where c->>'id'=k.key))
 then raise exception '행 또는 열 ID를 확인하세요.' using errcode='22023';end if;
 if previous.version is not null then
  if previous.payload->'source' is distinct from source or (source<>'null'::jsonb and (previous.payload->'table'->'columns' is distinct from payload->'table'->'columns' or previous.payload->'table'->'retiredColumns' is distinct from payload->'table'->'retiredColumns')) then raise exception '배부된 열 구성 및 원본은 변경할 수 없습니다.' using errcode='22023';end if;
 else
  select v.settings into latest from private.teaching_template_catalog_versions v where v.workspace_id=course.workspace_id and v.academic_year_id=course.academic_year_id order by v.version desc limit 1;
  if course.visibility='workspace' then
    select d into assignment from jsonb_array_elements(coalesce(latest->'distributions','[]'::jsonb)) d where (d->>'semester')::int=term and (d->>'grade')::int=course.grade and (d->>'subjectId')::uuid=course.subject_id;
  end if;
  if assignment is not null then
   if source is distinct from jsonb_build_object('templateId',assignment->'templateId','sourceVersion',assignment->'sourceVersion') then raise exception '현재 배부된 원본 양식을 사용하세요.' using errcode='22023';end if;
   select t into template from private.teaching_template_catalog_versions v cross join lateral jsonb_array_elements(v.settings->'templates') t where v.workspace_id=course.workspace_id and v.academic_year_id=course.academic_year_id and v.version=(assignment->>'sourceVersion')::int and t->>'id'=assignment->>'templateId';
   if template is null or template->'columns' is distinct from payload->'table'->'columns' or template->'retiredColumns' is distinct from payload->'table'->'retiredColumns' then raise exception '배부된 열 구성을 확인하세요.' using errcode='22023';end if;
  elsif source<>'null'::jsonb then raise exception '배부 원본이 없습니다.' using errcode='22023';end if;
 end if;
 -- Check active and retired cells against type and reference scope; existing
 -- deleted references may be retained but newly inserted references must exist.
 if exists(select 1 from jsonb_array_elements(rows) r cross join lateral jsonb_each(r->'cells') k
 join lateral (select c from jsonb_array_elements(cols) c where c->>'id'=k.key) col on true
 where case col.c->>'type'
 when 'text' then jsonb_typeof(k.value)<>'string'
 when 'number' then jsonb_typeof(k.value) not in ('number','null')
 when 'month' then case when jsonb_typeof(k.value)='null' then false when jsonb_typeof(k.value)='number' then (k.value::text)::numeric not between 1 and 12 or trunc((k.value::text)::numeric)<>(k.value::text)::numeric else true end
 when 'week' then case when jsonb_typeof(k.value)='null' then false when jsonb_typeof(k.value)='number' then (k.value::text)::numeric not between 1 and 53 or trunc((k.value::text)::numeric)<>(k.value::text)::numeric else true end
 when 'hours' then case when jsonb_typeof(k.value)='null' then false when jsonb_typeof(k.value)='number' then (k.value::text)::numeric<0 else true end
 when 'checkbox' then jsonb_typeof(k.value) not in ('boolean','null')
 when 'date' then jsonb_typeof(k.value)<>'string' or (k.value#>>'{}') !~ '^(|[0-9]{4}-[0-9]{2}-[0-9]{2})$'
 when 'range' then jsonb_typeof(k.value)<>'object' or not (k.value ? 'start' and k.value ? 'end') or (k.value->>'start'<>'' and k.value->>'end'<>'' and k.value->>'start'>k.value->>'end')
 when 'select' then jsonb_typeof(k.value)<>'array'
 when 'standards' then jsonb_typeof(k.value)<>'object' or not (k.value ? 'ids' and k.value ? 'note')
 when 'assessment' then jsonb_typeof(k.value)<>'object' or not (k.value ? 'ids' and k.value ? 'note')
 when 'calendar' then jsonb_typeof(k.value)<>'object' or not (k.value ? 'ids' and k.value ? 'note')
 else true end)
 then raise exception '셀 유형과 입력값을 확인하세요.' using errcode='22023';end if;
 if exists(select 1 from jsonb_array_elements(rows) r cross join lateral jsonb_each(r->'cells') k
 join lateral (select c from jsonb_array_elements(cols) c where c->>'id'=k.key) col on true
 cross join lateral jsonb_array_elements_text(case when jsonb_typeof(k.value->'ids')='array' then k.value->'ids' else '[]'::jsonb end) id
 where (col.c->>'type'='standards' and not exists(select 1 from public.achievement_standards s where s.workspace_id=course.workspace_id and s.id=id::uuid))
 or (col.c->>'type'='assessment' and not exists(select 1 from public.teaching_plans p cross join lateral jsonb_array_elements(p.document->'evaluations') e cross join lateral jsonb_array_elements(e->'items') a where p.course_id=course.id and (e->>'semester')::int=term and (a->>'id')::uuid=id::uuid)))
 then raise exception '성취기준 또는 평가 영역의 연결 원본을 확인하세요.' using errcode='22023';end if;
 insert into private.dynamic_teaching_drafts as d(course_id,semester,version,payload,updated_by) values(target_course,term,coalesce(previous.version,0)+1,payload,auth.uid())
 on conflict(course_id,semester) do update set version=excluded.version,payload=excluded.payload,updated_by=excluded.updated_by,updated_at=now()
 returning jsonb_build_object('version',d.version,'payload',d.payload,'updated_at',d.updated_at) into result;
 return result;
end $$;
create function public.read_dynamic_teaching_draft(target_course uuid,term integer) returns jsonb language sql stable security invoker set search_path='' as $$select private.read_dynamic_teaching_draft(target_course,term)$$;
create function public.save_dynamic_teaching_draft(target_course uuid,term integer,expected_version integer,payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.save_dynamic_teaching_draft(target_course,term,expected_version,payload)$$;
revoke all on function private.read_dynamic_teaching_draft(uuid,integer),public.read_dynamic_teaching_draft(uuid,integer),private.save_dynamic_teaching_draft(uuid,integer,integer,jsonb),public.save_dynamic_teaching_draft(uuid,integer,integer,jsonb) from public,anon,authenticated;
grant execute on function private.read_dynamic_teaching_draft(uuid,integer),public.read_dynamic_teaching_draft(uuid,integer),private.save_dynamic_teaching_draft(uuid,integer,integer,jsonb),public.save_dynamic_teaching_draft(uuid,integer,integer,jsonb) to authenticated;
