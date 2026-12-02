-- Dynamic teaching template catalog. Review and generate a new migration before applying.
-- Existing teaching documents and submissions are not modified.
create table private.teaching_template_catalog_versions (
  workspace_id uuid not null references public.schools(id) on delete cascade,
  academic_year_id uuid not null,
  version integer not null check (version > 0),
  settings jsonb not null,
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  primary key(workspace_id, academic_year_id, version),
  foreign key (academic_year_id, workspace_id)
    references public.academic_years(id, workspace_id) on delete cascade,
  constraint teaching_template_catalog_shape check (
    octet_length(settings::text) <= 500000 and
    extensions.jsonb_matches_schema($schema${"type":"object","properties":{"schema_version":{"const":1},"templates":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"name":{"type":"string","minLength":1,"maxLength":160,"pattern":"\\S"},"archived":{"type":"boolean"},"scope":{"type":"object","properties":{"semesters":{"type":"array","items":{"type":"integer","minimum":1,"maximum":2},"maxItems":2,"minItems":0,"uniqueItems":true},"grades":{"type":"array","items":{"type":"integer","minimum":1,"maximum":6},"maxItems":6,"minItems":0,"uniqueItems":true},"subjectNames":{"type":"array","items":{"type":"string","minLength":1,"maxLength":120,"pattern":"\\S"},"maxItems":60,"minItems":0,"uniqueItems":true}},"required":["semesters","grades","subjectNames"],"additionalProperties":false},"columns":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","minLength":1,"maxLength":100,"pattern":"\\S"},"name":{"type":"string","minLength":1,"maxLength":160,"pattern":"\\S"},"type":{"enum":["text","number","date","range","checkbox","select","month","week","hours","standards","assessment","calendar"]},"typeVersion":{"const":1},"width":{"type":"integer","minimum":60,"maximum":600},"options":{"type":"object","properties":{"choices":{"type":"array","items":{"type":"string","minLength":1,"maxLength":160,"pattern":"\\S"},"maxItems":100,"minItems":0,"uniqueItems":true},"multiple":{"type":"boolean"},"allowCustom":{"type":"boolean"},"required":{"type":"boolean"}},"required":[],"additionalProperties":false}},"required":["id","name","type","typeVersion","width","options"],"additionalProperties":false},"maxItems":60,"minItems":1},"retiredColumns":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","minLength":1,"maxLength":100,"pattern":"\\S"},"name":{"type":"string","minLength":1,"maxLength":160,"pattern":"\\S"},"type":{"enum":["text","number","date","range","checkbox","select","month","week","hours","standards","assessment","calendar"]},"typeVersion":{"const":1},"width":{"type":"integer","minimum":60,"maximum":600},"options":{"type":"object","properties":{"choices":{"type":"array","items":{"type":"string","minLength":1,"maxLength":160,"pattern":"\\S"},"maxItems":100,"minItems":0,"uniqueItems":true},"multiple":{"type":"boolean"},"allowCustom":{"type":"boolean"},"required":{"type":"boolean"}},"required":[],"additionalProperties":false}},"required":["id","name","type","typeVersion","width","options"],"additionalProperties":false},"maxItems":120,"minItems":0}},"required":["id","name","archived","scope","columns","retiredColumns"],"additionalProperties":false},"maxItems":40,"minItems":0},"weekPlans":{"type":"array","items":{"type":"object","properties":{"semester":{"type":"integer","minimum":1,"maximum":2},"rows":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"month":{"anyOf":[{"type":"integer","minimum":1,"maximum":12},{"type":"null"}]},"week":{"anyOf":[{"type":"integer","minimum":1,"maximum":53},{"type":"null"}]},"start":{"type":"string","pattern":"^(|[0-9]{4}-[0-9]{2}-[0-9]{2})$"},"end":{"type":"string","pattern":"^(|[0-9]{4}-[0-9]{2}-[0-9]{2})$"},"note":{"type":"string","maxLength":3000}},"required":["id","month","week","start","end","note"],"additionalProperties":false},"maxItems":80}},"required":["semester","rows"],"additionalProperties":false},"maxItems":2},"distributions":{"type":"array","items":{"type":"object","properties":{"semester":{"type":"integer","minimum":1,"maximum":2},"grade":{"type":"integer","minimum":1,"maximum":6},"subjectId":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"templateId":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"sourceVersion":{"type":"integer","minimum":1,"maximum":2147483647}},"required":["semester","grade","subjectId","templateId","sourceVersion"],"additionalProperties":false},"maxItems":500}},"required":["schema_version","templates","weekPlans","distributions"],"additionalProperties":false}$schema$::json, settings)
  )
);
create index teaching_template_catalog_year_idx on private.teaching_template_catalog_versions(academic_year_id, workspace_id);
alter table private.teaching_template_catalog_versions enable row level security;
revoke all on private.teaching_template_catalog_versions from public, anon, authenticated;

create function private.validate_teaching_template_catalog(payload jsonb) returns void
language plpgsql immutable security invoker set search_path='' as $$
begin
  if payload is null or octet_length(payload::text)>500000 or
    not coalesce(extensions.jsonb_matches_schema($schema${"type":"object","properties":{"schema_version":{"const":1},"templates":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"name":{"type":"string","minLength":1,"maxLength":160,"pattern":"\\S"},"archived":{"type":"boolean"},"scope":{"type":"object","properties":{"semesters":{"type":"array","items":{"type":"integer","minimum":1,"maximum":2},"maxItems":2,"minItems":0,"uniqueItems":true},"grades":{"type":"array","items":{"type":"integer","minimum":1,"maximum":6},"maxItems":6,"minItems":0,"uniqueItems":true},"subjectNames":{"type":"array","items":{"type":"string","minLength":1,"maxLength":120,"pattern":"\\S"},"maxItems":60,"minItems":0,"uniqueItems":true}},"required":["semesters","grades","subjectNames"],"additionalProperties":false},"columns":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","minLength":1,"maxLength":100,"pattern":"\\S"},"name":{"type":"string","minLength":1,"maxLength":160,"pattern":"\\S"},"type":{"enum":["text","number","date","range","checkbox","select","month","week","hours","standards","assessment","calendar"]},"typeVersion":{"const":1},"width":{"type":"integer","minimum":60,"maximum":600},"options":{"type":"object","properties":{"choices":{"type":"array","items":{"type":"string","minLength":1,"maxLength":160,"pattern":"\\S"},"maxItems":100,"minItems":0,"uniqueItems":true},"multiple":{"type":"boolean"},"allowCustom":{"type":"boolean"},"required":{"type":"boolean"}},"required":[],"additionalProperties":false}},"required":["id","name","type","typeVersion","width","options"],"additionalProperties":false},"maxItems":60,"minItems":1},"retiredColumns":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","minLength":1,"maxLength":100,"pattern":"\\S"},"name":{"type":"string","minLength":1,"maxLength":160,"pattern":"\\S"},"type":{"enum":["text","number","date","range","checkbox","select","month","week","hours","standards","assessment","calendar"]},"typeVersion":{"const":1},"width":{"type":"integer","minimum":60,"maximum":600},"options":{"type":"object","properties":{"choices":{"type":"array","items":{"type":"string","minLength":1,"maxLength":160,"pattern":"\\S"},"maxItems":100,"minItems":0,"uniqueItems":true},"multiple":{"type":"boolean"},"allowCustom":{"type":"boolean"},"required":{"type":"boolean"}},"required":[],"additionalProperties":false}},"required":["id","name","type","typeVersion","width","options"],"additionalProperties":false},"maxItems":120,"minItems":0}},"required":["id","name","archived","scope","columns","retiredColumns"],"additionalProperties":false},"maxItems":40,"minItems":0},"weekPlans":{"type":"array","items":{"type":"object","properties":{"semester":{"type":"integer","minimum":1,"maximum":2},"rows":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"month":{"anyOf":[{"type":"integer","minimum":1,"maximum":12},{"type":"null"}]},"week":{"anyOf":[{"type":"integer","minimum":1,"maximum":53},{"type":"null"}]},"start":{"type":"string","pattern":"^(|[0-9]{4}-[0-9]{2}-[0-9]{2})$"},"end":{"type":"string","pattern":"^(|[0-9]{4}-[0-9]{2}-[0-9]{2})$"},"note":{"type":"string","maxLength":3000}},"required":["id","month","week","start","end","note"],"additionalProperties":false},"maxItems":80}},"required":["semester","rows"],"additionalProperties":false},"maxItems":2},"distributions":{"type":"array","items":{"type":"object","properties":{"semester":{"type":"integer","minimum":1,"maximum":2},"grade":{"type":"integer","minimum":1,"maximum":6},"subjectId":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"templateId":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"sourceVersion":{"type":"integer","minimum":1,"maximum":2147483647}},"required":["semester","grade","subjectId","templateId","sourceVersion"],"additionalProperties":false},"maxItems":500}},"required":["schema_version","templates","weekPlans","distributions"],"additionalProperties":false}$schema$::json,payload),false)
  then raise exception '교수학습계획 작성 양식의 입력 형식을 확인하세요.' using errcode='22023';end if;
  if (select count(distinct lower(t->>'id')) from jsonb_array_elements(payload->'templates') t)<>jsonb_array_length(payload->'templates')
    or exists(select 1 from jsonb_array_elements(payload->'templates') t where
      (select count(distinct c->>'id') from jsonb_array_elements((t->'columns')||(t->'retiredColumns')) c)<>jsonb_array_length(t->'columns')+jsonb_array_length(t->'retiredColumns'))
  then raise exception '양식 또는 열 ID가 중복됩니다.' using errcode='22023';end if;
  if (select count(distinct p->>'semester') from jsonb_array_elements(payload->'weekPlans') p)<>jsonb_array_length(payload->'weekPlans')
  or exists(select 1 from jsonb_array_elements(payload->'weekPlans') p where
     (select count(distinct lower(r->>'id')) from jsonb_array_elements(p->'rows') r)<>jsonb_array_length(p->'rows'))
  or (select count(distinct (d->>'semester',d->>'grade',lower(d->>'subjectId'))) from jsonb_array_elements(payload->'distributions') d)<>jsonb_array_length(payload->'distributions')
  then raise exception '주차 또는 배부 대상이 중복됩니다.' using errcode='22023';end if;
  if exists(select 1 from jsonb_array_elements(payload->'weekPlans') p cross join lateral jsonb_array_elements(p->'rows') r
    where ((r->>'start')<>'' and (r->>'end')<>'' and (r->>'start')::date>(r->>'end')::date)
       or ((r->>'start')<>'' and to_char((r->>'start')::date,'YYYY-MM-DD')<>r->>'start')
       or ((r->>'end')<>'' and to_char((r->>'end')::date,'YYYY-MM-DD')<>r->>'end'))
  then raise exception '주차의 날짜를 확인하세요.' using errcode='22023';end if;
end $$;

-- Explicit school membership checks. The private table cannot be written via the Data API.
create function private.save_teaching_template_catalog(target uuid,year_id uuid,expected_version integer,payload jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare current_version integer; current_settings jsonb;
begin
  if (select auth.uid()) is null or not coalesce(private.teaching_submission_reviewer(target),false)
  then raise exception '교수학습계획 작성 양식 설정 권한이 없습니다.' using errcode='42501'; end if;
  -- Lock the existing canonical year row even on the first save.
  perform 1 from public.academic_years y join public.schools s on s.id=y.workspace_id
    where y.id=year_id and y.workspace_id=target for update of y;
  if not found then raise exception '학교와 학년도를 확인하세요.' using errcode='22023'; end if;
  if not coalesce(private.teaching_submission_reviewer(target),false)
  then raise exception '교수학습계획 작성 양식 설정 권한이 없습니다.' using errcode='42501'; end if;
  perform private.validate_teaching_template_catalog(payload);
  select v.version,v.settings into current_version,current_settings
    from private.teaching_template_catalog_versions v where v.workspace_id=target and v.academic_year_id=year_id
    order by v.version desc limit 1;
  if coalesce(current_version,0) is distinct from expected_version
  then raise exception '다른 담당자가 교수학습계획 작성 양식을 변경했습니다. 새로고침 후 다시 확인하세요.' using errcode='40001'; end if;
  -- A new assignment must refer to an immutable, saved version in this school/year.
  if exists(select 1 from jsonb_array_elements(payload->'distributions') d
    where not exists(select 1 from jsonb_array_elements(coalesce(current_settings->'distributions','[]'::jsonb)) old where old=d)
      and not exists(
        select 1 from private.teaching_template_catalog_versions v
        join public.subjects s on s.workspace_id=target and s.id=(d->>'subjectId')::uuid
        cross join lateral jsonb_array_elements(v.settings->'templates') t
        cross join lateral jsonb_array_elements(v.settings->'weekPlans') p
        where v.workspace_id=target and v.academic_year_id=year_id and v.version=(d->>'sourceVersion')::integer
          and (t->>'id')::uuid=(d->>'templateId')::uuid and not (t->>'archived')::boolean
          and p->>'semester'=d->>'semester' and jsonb_array_length(p->'rows')>0
          and (jsonb_array_length(t->'scope'->'semesters')=0 or t->'scope'->'semesters' @> jsonb_build_array((d->>'semester')::integer))
          and (jsonb_array_length(t->'scope'->'grades')=0 or t->'scope'->'grades' @> jsonb_build_array((d->>'grade')::integer))
          and (jsonb_array_length(t->'scope'->'subjectNames')=0 or t->'scope'->'subjectNames' @> jsonb_build_array(s.name))
      ))
  then raise exception '배부 원본 버전, 학기 또는 학교 교과를 확인하세요.' using errcode='22023';end if;
  if current_settings is not distinct from payload then return current_version; end if;
  current_version:=coalesce(current_version,0)+1;
  insert into private.teaching_template_catalog_versions(workspace_id,academic_year_id,version,settings,updated_by)
    values(target,year_id,current_version,payload,auth.uid());
  return current_version;
end $$;

create function private.read_teaching_template_catalog(target uuid,year_id uuid,revision integer default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if (select auth.uid()) is null or private.workspace_role(target) is null or
     not exists(select 1 from public.academic_years y join public.schools s on s.id=y.workspace_id
      where y.id=year_id and y.workspace_id=target)
  then raise exception '교수학습계획 작성 양식 조회 권한이 없습니다.' using errcode='42501'; end if;
  if revision=0 then return jsonb_build_object('version',0,'settings',null,'updated_at',null); end if;
  select jsonb_build_object('version',v.version,'settings',v.settings,'updated_at',v.updated_at) into result
    from private.teaching_template_catalog_versions v where v.workspace_id=target and v.academic_year_id=year_id
      and (revision is null or v.version=revision)
    order by v.version desc limit 1;
  if revision is not null and result is null
  then raise exception '해당 교수학습계획 작성 양식 버전이 없습니다.' using errcode='22023'; end if;
  return coalesce(result,jsonb_build_object('version',0,'settings',null,'updated_at',null));
end $$;

create function private.list_teaching_template_catalog_versions(target uuid,year_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not coalesce(private.teaching_submission_reviewer(target),false) or
     not exists(select 1 from public.academic_years y join public.schools s on s.id=y.workspace_id
       where y.id=year_id and y.workspace_id=target)
  then raise exception '교수학습계획 작성 양식 변경 이력 조회 권한이 없습니다.' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('version',v.version,'updated_at',v.updated_at,'updated_by',v.updated_by) order by v.version desc)
    from private.teaching_template_catalog_versions v where v.workspace_id=target and v.academic_year_id=year_id),'[]'::jsonb);
end $$;

create function public.save_teaching_template_catalog(target uuid,year_id uuid,expected_version integer,payload jsonb) returns integer
language sql security invoker set search_path='' as $$select private.save_teaching_template_catalog(target,year_id,expected_version,payload)$$;
create function public.read_teaching_template_catalog(target uuid,year_id uuid,revision integer default null) returns jsonb
language sql stable security invoker set search_path='' as $$select private.read_teaching_template_catalog(target,year_id,revision)$$;
create function public.list_teaching_template_catalog_versions(target uuid,year_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select private.list_teaching_template_catalog_versions(target,year_id)$$;

revoke all on function private.validate_teaching_template_catalog(jsonb),
  private.save_teaching_template_catalog(uuid,uuid,integer,jsonb),public.save_teaching_template_catalog(uuid,uuid,integer,jsonb),
  private.read_teaching_template_catalog(uuid,uuid,integer),public.read_teaching_template_catalog(uuid,uuid,integer),
  private.list_teaching_template_catalog_versions(uuid,uuid),public.list_teaching_template_catalog_versions(uuid,uuid)
  from public,anon,authenticated;
grant execute on function private.save_teaching_template_catalog(uuid,uuid,integer,jsonb),public.save_teaching_template_catalog(uuid,uuid,integer,jsonb),
  private.read_teaching_template_catalog(uuid,uuid,integer),public.read_teaching_template_catalog(uuid,uuid,integer),
  private.list_teaching_template_catalog_versions(uuid,uuid),public.list_teaching_template_catalog_versions(uuid,uuid)
  to authenticated;
