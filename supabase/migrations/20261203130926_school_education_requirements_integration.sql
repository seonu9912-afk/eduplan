-- REVIEW DRAFT ONLY: not in migrations. Generate a migration using the CLI and test on an isolated database before release.
-- Separate immutable school/year versions; existing cross-curricular records are not changed.
create table private.school_education_requirements_versions (
  workspace_id uuid not null references public.schools(id) on delete cascade,
  academic_year_id uuid not null,
  version integer not null check (version > 0),
  settings jsonb not null,
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  primary key(workspace_id, academic_year_id, version),
  foreign key (academic_year_id, workspace_id)
    references public.academic_years(id, workspace_id) on delete cascade,
  constraint school_education_requirements_shape check (
    octet_length(settings::text) <= 5000000 and
    extensions.jsonb_matches_schema($schema${"type":"object","properties":{"schema_version":{"const":1},"academic_year":{"type":"integer","minimum":1900,"maximum":2200},"counting_note":{"type":"string","maxLength":3000,"minLength":0},"requirements":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","format":"uuid"},"name":{"type":"string","maxLength":160,"minLength":1},"active":{"type":"boolean"},"tags":{"type":"array","items":{"type":"string","maxLength":160,"minLength":1},"maxItems":40,"uniqueItems":true},"description":{"type":"string","maxLength":3000,"minLength":0},"sources":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","format":"uuid"},"kind":{"enum":["law","decree","ministerial_rule","national_notice","curriculum_notice","ordinance","ministry_guidance","local_guidance","school_plan","other"]},"title":{"type":"string","maxLength":300,"minLength":1},"citation":{"type":"string","maxLength":200,"minLength":0},"original_text":{"type":"string","maxLength":20000,"minLength":0},"url":{"type":"string","pattern":"^(https?://.+)?$"},"effective_from":{"anyOf":[{"type":"string","format":"date"},{"type":"null"}]},"effective_until":{"anyOf":[{"type":"string","format":"date"},{"type":"null"}]},"verified_on":{"anyOf":[{"type":"string","format":"date"},{"type":"null"}]}},"required":["id","kind","title","citation","original_text","url","effective_from","effective_until","verified_on"],"additionalProperties":false},"maxItems":30,"uniqueItems":false},"rules":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","format":"uuid"},"title":{"type":"string","maxLength":200,"minLength":1},"strength":{"enum":["required","recommended","optional","unconfirmed"]},"source_ids":{"type":"array","items":{"type":"string","format":"uuid"},"maxItems":30,"uniqueItems":true},"scope":{"type":"object","properties":{"school_levels":{"type":"array","items":{"type":"string","maxLength":160,"minLength":1},"maxItems":40,"uniqueItems":true},"grades":{"type":"array","items":{"type":"integer","minimum":1,"maximum":12},"maxItems":12,"uniqueItems":true},"entry_years":{"type":"array","items":{"type":"integer","minimum":1900,"maximum":2200},"maxItems":30,"uniqueItems":true},"audience":{"type":"string","maxLength":500,"minLength":0},"counting_unit":{"enum":["school","grade","class","student","group","manual"]},"minimum_grade_count":{"anyOf":[{"type":"integer","minimum":1,"maximum":12},{"type":"null"}]}},"required":["school_levels","grades","entry_years","audience","counting_unit","minimum_grade_count"],"additionalProperties":false},"period":{"type":"object","properties":{"kind":{"enum":["academic_year","semester","month","week","cohort","once","specific_window","school_plan","other"]},"start":{"anyOf":[{"type":"string","format":"date"},{"type":"null"}]},"end":{"anyOf":[{"type":"string","format":"date"},{"type":"null"}]},"description":{"type":"string","maxLength":500,"minLength":0}},"required":["kind","start","end","description"],"additionalProperties":false},"metric":{"oneOf":[{"type":"object","properties":{"kind":{"const":"quantity"},"unit":{"enum":["lesson","hour","minute","occurrence"]},"comparison":{"enum":["at_least","exact","at_most"]},"amount":{"type":"number","exclusiveMinimum":0,"maximum":100000}},"required":["kind","unit","comparison","amount"],"additionalProperties":false},{"type":"object","properties":{"kind":{"const":"operation"},"description":{"type":"string","maxLength":2000,"minLength":1}},"required":["kind","description"],"additionalProperties":false},{"type":"object","properties":{"kind":{"const":"manual"},"description":{"type":"string","maxLength":2000,"minLength":1}},"required":["kind","description"],"additionalProperties":false}]},"original_text":{"type":"string","maxLength":20000,"minLength":0},"interpretation_note":{"type":"string","maxLength":3000,"minLength":0}},"required":["id","title","strength","source_ids","scope","period","metric","original_text","interpretation_note"],"additionalProperties":false},"maxItems":100,"uniqueItems":false},"legacy_topic_id":{"anyOf":[{"type":"string","format":"uuid"},{"type":"null"}]}},"required":["id","name","active","tags","description","sources","rules","legacy_topic_id"],"additionalProperties":false},"maxItems":500,"uniqueItems":false},"relations":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","format":"uuid"},"from_rule_id":{"type":"string","format":"uuid"},"to_rule_id":{"type":"string","format":"uuid"},"kind":{"enum":["included_in","additional_to","joint_operation","possible_overlap"]},"recognition":{"enum":["unconfirmed","allowed","not_allowed"]},"evidence":{"type":"string","maxLength":3000,"minLength":0}},"required":["id","from_rule_id","to_rule_id","kind","recognition","evidence"],"additionalProperties":false},"maxItems":2000,"uniqueItems":false}},"required":["schema_version","academic_year","counting_note","requirements","relations"],"additionalProperties":false}$schema$::json, settings)
  )
);
create index school_education_requirements_year_idx on private.school_education_requirements_versions(academic_year_id, workspace_id);
alter table private.school_education_requirements_versions enable row level security;
revoke all on private.school_education_requirements_versions from public, anon, authenticated;

create function private.validate_school_education_requirements(payload jsonb) returns void
language plpgsql immutable security invoker set search_path='' as $$
begin
  if payload is null or octet_length(payload::text)>5000000 or
    not coalesce(extensions.jsonb_matches_schema($schema${"type":"object","properties":{"schema_version":{"const":1},"academic_year":{"type":"integer","minimum":1900,"maximum":2200},"counting_note":{"type":"string","maxLength":3000,"minLength":0},"requirements":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","format":"uuid"},"name":{"type":"string","maxLength":160,"minLength":1},"active":{"type":"boolean"},"tags":{"type":"array","items":{"type":"string","maxLength":160,"minLength":1},"maxItems":40,"uniqueItems":true},"description":{"type":"string","maxLength":3000,"minLength":0},"sources":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","format":"uuid"},"kind":{"enum":["law","decree","ministerial_rule","national_notice","curriculum_notice","ordinance","ministry_guidance","local_guidance","school_plan","other"]},"title":{"type":"string","maxLength":300,"minLength":1},"citation":{"type":"string","maxLength":200,"minLength":0},"original_text":{"type":"string","maxLength":20000,"minLength":0},"url":{"type":"string","pattern":"^(https?://.+)?$"},"effective_from":{"anyOf":[{"type":"string","format":"date"},{"type":"null"}]},"effective_until":{"anyOf":[{"type":"string","format":"date"},{"type":"null"}]},"verified_on":{"anyOf":[{"type":"string","format":"date"},{"type":"null"}]}},"required":["id","kind","title","citation","original_text","url","effective_from","effective_until","verified_on"],"additionalProperties":false},"maxItems":30,"uniqueItems":false},"rules":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","format":"uuid"},"title":{"type":"string","maxLength":200,"minLength":1},"strength":{"enum":["required","recommended","optional","unconfirmed"]},"source_ids":{"type":"array","items":{"type":"string","format":"uuid"},"maxItems":30,"uniqueItems":true},"scope":{"type":"object","properties":{"school_levels":{"type":"array","items":{"type":"string","maxLength":160,"minLength":1},"maxItems":40,"uniqueItems":true},"grades":{"type":"array","items":{"type":"integer","minimum":1,"maximum":12},"maxItems":12,"uniqueItems":true},"entry_years":{"type":"array","items":{"type":"integer","minimum":1900,"maximum":2200},"maxItems":30,"uniqueItems":true},"audience":{"type":"string","maxLength":500,"minLength":0},"counting_unit":{"enum":["school","grade","class","student","group","manual"]},"minimum_grade_count":{"anyOf":[{"type":"integer","minimum":1,"maximum":12},{"type":"null"}]}},"required":["school_levels","grades","entry_years","audience","counting_unit","minimum_grade_count"],"additionalProperties":false},"period":{"type":"object","properties":{"kind":{"enum":["academic_year","semester","month","week","cohort","once","specific_window","school_plan","other"]},"start":{"anyOf":[{"type":"string","format":"date"},{"type":"null"}]},"end":{"anyOf":[{"type":"string","format":"date"},{"type":"null"}]},"description":{"type":"string","maxLength":500,"minLength":0}},"required":["kind","start","end","description"],"additionalProperties":false},"metric":{"oneOf":[{"type":"object","properties":{"kind":{"const":"quantity"},"unit":{"enum":["lesson","hour","minute","occurrence"]},"comparison":{"enum":["at_least","exact","at_most"]},"amount":{"type":"number","exclusiveMinimum":0,"maximum":100000}},"required":["kind","unit","comparison","amount"],"additionalProperties":false},{"type":"object","properties":{"kind":{"const":"operation"},"description":{"type":"string","maxLength":2000,"minLength":1}},"required":["kind","description"],"additionalProperties":false},{"type":"object","properties":{"kind":{"const":"manual"},"description":{"type":"string","maxLength":2000,"minLength":1}},"required":["kind","description"],"additionalProperties":false}]},"original_text":{"type":"string","maxLength":20000,"minLength":0},"interpretation_note":{"type":"string","maxLength":3000,"minLength":0}},"required":["id","title","strength","source_ids","scope","period","metric","original_text","interpretation_note"],"additionalProperties":false},"maxItems":100,"uniqueItems":false},"legacy_topic_id":{"anyOf":[{"type":"string","format":"uuid"},{"type":"null"}]}},"required":["id","name","active","tags","description","sources","rules","legacy_topic_id"],"additionalProperties":false},"maxItems":500,"uniqueItems":false},"relations":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","format":"uuid"},"from_rule_id":{"type":"string","format":"uuid"},"to_rule_id":{"type":"string","format":"uuid"},"kind":{"enum":["included_in","additional_to","joint_operation","possible_overlap"]},"recognition":{"enum":["unconfirmed","allowed","not_allowed"]},"evidence":{"type":"string","maxLength":3000,"minLength":0}},"required":["id","from_rule_id","to_rule_id","kind","recognition","evidence"],"additionalProperties":false},"maxItems":2000,"uniqueItems":false}},"required":["schema_version","academic_year","counting_note","requirements","relations"],"additionalProperties":false}$schema$::json,payload),false)
  then raise exception '학교 교육 의무 기준의 입력 형식을 확인하세요.' using errcode='22023';end if;
  if exists(select 1 from jsonb_array_elements(payload->'requirements') r group by (r->>'id')::uuid having count(*)>1)
    or exists(select 1 from jsonb_array_elements(payload->'requirements') r where btrim(r->>'name')='')
    or exists(select 1 from jsonb_array_elements(payload->'requirements') r where r->>'legacy_topic_id' is not null group by (r->>'legacy_topic_id')::uuid having count(*)>1)
    or exists(select 1 from jsonb_array_elements(payload->'requirements') r cross join lateral jsonb_array_elements(r->'rules') u group by (u->>'id')::uuid having count(*)>1)
    or exists(select 1 from jsonb_array_elements(payload->'requirements') r cross join lateral jsonb_array_elements(r->'sources') s group by (r->>'id')::uuid,(s->>'id')::uuid having count(*)>1)
    or exists(select 1 from jsonb_array_elements(payload->'relations') t group by (t->>'id')::uuid having count(*)>1)
    or exists(select 1 from jsonb_array_elements(payload->'requirements') r cross join lateral jsonb_array_elements(r->'rules') u cross join lateral jsonb_array_elements_text(u->'source_ids') sid where not exists(select 1 from jsonb_array_elements(r->'sources') s where (s->>'id')::uuid=sid::uuid))
    or exists(select 1 from jsonb_array_elements(payload->'requirements') r cross join lateral jsonb_array_elements(r->'rules') u where btrim(u->>'title')='' or (u->'period'->>'start')::date>(u->'period'->>'end')::date)
    or exists(select 1 from jsonb_array_elements(payload->'requirements') r cross join lateral jsonb_array_elements(r->'sources') s where btrim(s->>'title')='' or (s->>'effective_from')::date>(s->>'effective_until')::date)
    or exists(select 1 from jsonb_array_elements(payload->'relations') t where (t->>'from_rule_id')::uuid=(t->>'to_rule_id')::uuid or (t->>'recognition'<>'unconfirmed' and btrim(t->>'evidence')='') or not exists(select 1 from jsonb_array_elements(payload->'requirements') r cross join lateral jsonb_array_elements(r->'rules') u where (u->>'id')::uuid=(t->>'from_rule_id')::uuid) or not exists(select 1 from jsonb_array_elements(payload->'requirements') r cross join lateral jsonb_array_elements(r->'rules') u where (u->>'id')::uuid=(t->>'to_rule_id')::uuid))
  then raise exception '교육 의무 기준의 ID, 출처, 기간 또는 관계를 확인하세요.' using errcode='22023';end if;
  if exists(with recursive edges as (select (t->>'from_rule_id')::uuid as a,(t->>'to_rule_id')::uuid as b from jsonb_array_elements(payload->'relations') t where t->>'kind'='included_in'), walk(a,b) as (select a,b from edges union select w.a,e.b from walk w join edges e on w.b=e.a) select 1 from walk where a=b)
  then raise exception '포함 관계는 순환할 수 없습니다.' using errcode='22023';end if;
end $$;

-- Explicit school membership checks. The private table cannot be written via the Data API.
create function private.save_school_education_requirements(target uuid,year_id uuid,expected_version integer,payload jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare current_version integer; current_settings jsonb;
begin
  if (select auth.uid()) is null or not coalesce(private.teaching_submission_reviewer(target),false)
  then raise exception '학교 교육 의무 기준 설정 권한이 없습니다.' using errcode='42501'; end if;
  -- Lock the existing canonical year row even on the first save.
  perform 1 from public.academic_years y join public.schools s on s.id=y.workspace_id
    where y.id=year_id and y.workspace_id=target for update of y;
  if not found then raise exception '학교와 학년도를 확인하세요.' using errcode='22023'; end if;
  if not coalesce(private.teaching_submission_reviewer(target),false)
  then raise exception '학교 교육 의무 기준 설정 권한이 없습니다.' using errcode='42501'; end if;
  perform private.validate_school_education_requirements(payload);
  if not exists(select 1 from public.academic_years y where y.id=year_id and y.workspace_id=target and y.year=(payload->>'academic_year')::integer)
  then raise exception '작성본 학년도가 다릅니다.' using errcode='22023';end if;
  select v.version,v.settings into current_version,current_settings
    from private.school_education_requirements_versions v where v.workspace_id=target and v.academic_year_id=year_id
    order by v.version desc limit 1;
  if coalesce(current_version,0) is distinct from expected_version
  then raise exception '다른 담당자가 학교 교육 의무 기준을 변경했습니다. 새로고침 후 다시 확인하세요.' using errcode='40001'; end if;
  if current_settings is not distinct from payload then return current_version; end if;
  if exists(select 1 from jsonb_array_elements(coalesce(current_settings->'requirements','[]'::jsonb)) old
    where not exists(select 1 from jsonb_array_elements(payload->'requirements') new where (new->>'id')::uuid=(old->>'id')::uuid))
  then raise exception '저장된 교육 의무는 삭제 대신 사용 중지하세요.' using errcode='22023';end if;
  current_version:=coalesce(current_version,0)+1;
  insert into private.school_education_requirements_versions(workspace_id,academic_year_id,version,settings,updated_by)
    values(target,year_id,current_version,payload,auth.uid());
  return current_version;
end $$;

create function private.read_school_education_requirements(target uuid,year_id uuid,revision integer default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if (select auth.uid()) is null or private.workspace_role(target) is null or
     not exists(select 1 from public.academic_years y join public.schools s on s.id=y.workspace_id
      where y.id=year_id and y.workspace_id=target)
  then raise exception '학교 교육 의무 기준 조회 권한이 없습니다.' using errcode='42501'; end if;
  if revision=0 then return jsonb_build_object('version',0,'settings',null,'updated_at',null); end if;
  select jsonb_build_object('version',v.version,'settings',v.settings,'updated_at',v.updated_at) into result
    from private.school_education_requirements_versions v where v.workspace_id=target and v.academic_year_id=year_id
      and (revision is null or v.version=revision)
    order by v.version desc limit 1;
  if revision is not null and result is null
  then raise exception '해당 학교 교육 의무 기준 버전이 없습니다.' using errcode='22023'; end if;
  return coalesce(result,jsonb_build_object('version',0,'settings',null,'updated_at',null));
end $$;

create function private.list_school_education_requirement_versions(target uuid,year_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not coalesce(private.teaching_submission_reviewer(target),false) or
     not exists(select 1 from public.academic_years y join public.schools s on s.id=y.workspace_id
       where y.id=year_id and y.workspace_id=target)
  then raise exception '학교 교육 의무 기준 변경 이력 조회 권한이 없습니다.' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('version',v.version,'updated_at',v.updated_at,'updated_by',v.updated_by) order by v.version desc)
    from private.school_education_requirements_versions v where v.workspace_id=target and v.academic_year_id=year_id),'[]'::jsonb);
end $$;

create function public.save_school_education_requirements(target uuid,year_id uuid,expected_version integer,payload jsonb) returns integer
language sql security invoker set search_path='' as $$select private.save_school_education_requirements(target,year_id,expected_version,payload)$$;
create function public.read_school_education_requirements(target uuid,year_id uuid,revision integer default null) returns jsonb
language sql stable security invoker set search_path='' as $$select private.read_school_education_requirements(target,year_id,revision)$$;
create function public.list_school_education_requirement_versions(target uuid,year_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select private.list_school_education_requirement_versions(target,year_id)$$;

revoke all on function private.validate_school_education_requirements(jsonb),
  private.save_school_education_requirements(uuid,uuid,integer,jsonb),public.save_school_education_requirements(uuid,uuid,integer,jsonb),
  private.read_school_education_requirements(uuid,uuid,integer),public.read_school_education_requirements(uuid,uuid,integer),
  private.list_school_education_requirement_versions(uuid,uuid),public.list_school_education_requirement_versions(uuid,uuid)
  from public,anon,authenticated;
grant execute on function private.save_school_education_requirements(uuid,uuid,integer,jsonb),public.save_school_education_requirements(uuid,uuid,integer,jsonb),
  private.read_school_education_requirements(uuid,uuid,integer),public.read_school_education_requirements(uuid,uuid,integer),
  private.list_school_education_requirement_versions(uuid,uuid),public.list_school_education_requirement_versions(uuid,uuid)
  to authenticated;


-- REVIEW DRAFT ONLY. Requires school-education-requirements.sql first.
-- Do not apply to production; validate on acceptance and generate migration with CLI.
create table private.school_education_operation_versions (
 workspace_id uuid not null,
 academic_year_id uuid not null,
 version integer not null check(version>0),
 requirement_version integer not null check(requirement_version>0),
 plan jsonb not null,
 updated_by uuid not null,
 updated_at timestamptz not null default now(),
 primary key(workspace_id,academic_year_id,version),
 foreign key(workspace_id,academic_year_id,requirement_version) references private.school_education_requirements_versions(workspace_id,academic_year_id,version) on delete cascade,
 check(octet_length(plan::text)<=5000000 and extensions.jsonb_matches_schema($schema${"type":"object","properties":{"schema_version":{"const":1},"academic_year":{"type":"integer","minimum":1900,"maximum":2200},"requirement_version":{"type":"integer","minimum":1},"assignments":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","format":"uuid"},"rule_id":{"type":"string","format":"uuid"},"method":{"enum":["subject","creative_activity","assembly","school_event","other"]},"department_id":{"type":"null"},"department_name":{"type":"string","maxLength":160,"minLength":0},"subject_id":{"anyOf":[{"type":"string","format":"uuid"},{"type":"null"}]},"grade":{"anyOf":[{"type":"integer","minimum":1,"maximum":12},{"type":"null"}]},"class_id":{"anyOf":[{"type":"string","format":"uuid"},{"type":"null"}]},"audience":{"type":"string","maxLength":500,"minLength":0},"semester":{"anyOf":[{"enum":[1,2]},{"type":"null"}]},"period":{"type":"object","properties":{"kind":{"enum":["academic_year","semester","month","week","cohort","once","specific_window","school_plan","other"]},"start":{"anyOf":[{"type":"string","format":"date"},{"type":"null"}]},"end":{"anyOf":[{"type":"string","format":"date"},{"type":"null"}]},"description":{"type":"string","maxLength":500,"minLength":0}},"required":["kind","start","end","description"],"additionalProperties":false},"planned_metric":{"anyOf":[{"oneOf":[{"type":"object","properties":{"kind":{"const":"quantity"},"unit":{"enum":["lesson","hour","minute","occurrence"]},"comparison":{"enum":["at_least","exact","at_most"]},"amount":{"type":"number","exclusiveMinimum":0,"maximum":100000}},"required":["kind","unit","comparison","amount"],"additionalProperties":false},{"type":"object","properties":{"kind":{"const":"operation"},"description":{"type":"string","maxLength":2000,"minLength":1}},"required":["kind","description"],"additionalProperties":false},{"type":"object","properties":{"kind":{"const":"manual"},"description":{"type":"string","maxLength":2000,"minLength":1}},"required":["kind","description"],"additionalProperties":false}]},{"type":"null"}]},"note":{"type":"string","maxLength":3000,"minLength":0}},"required":["id","rule_id","method","department_id","subject_id","grade","class_id","audience","period","planned_metric","note"],"additionalProperties":false},"maxItems":10000},"note":{"type":"string","maxLength":3000,"minLength":0}},"required":["schema_version","academic_year","requirement_version","assignments","note"],"additionalProperties":false}$schema$::json,plan) and (plan->>'requirement_version')::integer=requirement_version)
);
alter table private.school_education_operation_versions enable row level security;
revoke all on private.school_education_operation_versions from public,anon,authenticated;
create function private.save_school_education_operation(target uuid,year_id uuid,expected_version integer,payload jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare current_version integer; latest_requirement integer; criteria jsonb; current_plan jsonb; academic_year integer;
begin
 if (select auth.uid()) is null or not coalesce(private.teaching_submission_reviewer(target),false) then raise exception '학교 운영계획 권한이 없습니다.' using errcode='42501'; end if;
 select y.year into academic_year from public.academic_years y join public.schools s on s.id=y.workspace_id where y.id=year_id and y.workspace_id=target for update of y;
 if not found then raise exception '학교와 학년도를 확인하세요.' using errcode='22023'; end if;
 if not coalesce(private.teaching_submission_reviewer(target),false) then raise exception '학교 운영계획 권한이 없습니다.' using errcode='42501'; end if;
 if payload is null or octet_length(payload::text)>5000000 or not coalesce(extensions.jsonb_matches_schema($schema${"type":"object","properties":{"schema_version":{"const":1},"academic_year":{"type":"integer","minimum":1900,"maximum":2200},"requirement_version":{"type":"integer","minimum":1},"assignments":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","format":"uuid"},"rule_id":{"type":"string","format":"uuid"},"method":{"enum":["subject","creative_activity","assembly","school_event","other"]},"department_id":{"type":"null"},"department_name":{"type":"string","maxLength":160,"minLength":0},"subject_id":{"anyOf":[{"type":"string","format":"uuid"},{"type":"null"}]},"grade":{"anyOf":[{"type":"integer","minimum":1,"maximum":12},{"type":"null"}]},"class_id":{"anyOf":[{"type":"string","format":"uuid"},{"type":"null"}]},"audience":{"type":"string","maxLength":500,"minLength":0},"semester":{"anyOf":[{"enum":[1,2]},{"type":"null"}]},"period":{"type":"object","properties":{"kind":{"enum":["academic_year","semester","month","week","cohort","once","specific_window","school_plan","other"]},"start":{"anyOf":[{"type":"string","format":"date"},{"type":"null"}]},"end":{"anyOf":[{"type":"string","format":"date"},{"type":"null"}]},"description":{"type":"string","maxLength":500,"minLength":0}},"required":["kind","start","end","description"],"additionalProperties":false},"planned_metric":{"anyOf":[{"oneOf":[{"type":"object","properties":{"kind":{"const":"quantity"},"unit":{"enum":["lesson","hour","minute","occurrence"]},"comparison":{"enum":["at_least","exact","at_most"]},"amount":{"type":"number","exclusiveMinimum":0,"maximum":100000}},"required":["kind","unit","comparison","amount"],"additionalProperties":false},{"type":"object","properties":{"kind":{"const":"operation"},"description":{"type":"string","maxLength":2000,"minLength":1}},"required":["kind","description"],"additionalProperties":false},{"type":"object","properties":{"kind":{"const":"manual"},"description":{"type":"string","maxLength":2000,"minLength":1}},"required":["kind","description"],"additionalProperties":false}]},{"type":"null"}]},"note":{"type":"string","maxLength":3000,"minLength":0}},"required":["id","rule_id","method","department_id","subject_id","grade","class_id","audience","period","planned_metric","note"],"additionalProperties":false},"maxItems":10000},"note":{"type":"string","maxLength":3000,"minLength":0}},"required":["schema_version","academic_year","requirement_version","assignments","note"],"additionalProperties":false}$schema$::json,payload),false) then raise exception '운영계획 입력 형식을 확인하세요.' using errcode='22023'; end if;
 if (payload->>'academic_year')::integer<>academic_year then raise exception '운영계획 학년도가 다릅니다.' using errcode='22023'; end if;
 select r.version,r.settings into latest_requirement,criteria from private.school_education_requirements_versions r where r.workspace_id=target and r.academic_year_id=year_id order by r.version desc limit 1;
 if latest_requirement is distinct from (payload->>'requirement_version')::integer then raise exception '교육 의무 기준이 변경되었습니다.' using errcode='40001'; end if;
 select v.version,v.plan into current_version,current_plan from private.school_education_operation_versions v where v.workspace_id=target and v.academic_year_id=year_id order by v.version desc limit 1;
 if coalesce(current_version,0) is distinct from expected_version then raise exception '다른 담당자가 운영계획을 변경했습니다.' using errcode='40001'; end if;
 if exists(select 1 from jsonb_array_elements(payload->'assignments') a group by (a->>'id')::uuid having count(*)>1)
 or exists(select 1 from jsonb_array_elements(payload->'assignments') a where not exists(select 1 from jsonb_array_elements(criteria->'requirements') r cross join lateral jsonb_array_elements(r->'rules') u where (r->>'active')::boolean and (u->>'id')::uuid=(a->>'rule_id')::uuid and (a->>'grade' is null or jsonb_array_length(u->'scope'->'grades')=0 or u->'scope'->'grades' @> jsonb_build_array((a->>'grade')::integer))))
 or exists(select 1 from jsonb_array_elements(payload->'assignments') a where (a->>'method'='subject') is distinct from (a->>'subject_id' is not null) or (a->>'subject_id' is not null and not exists(select 1 from public.subjects s where s.id=(a->>'subject_id')::uuid and s.workspace_id=target)))
 or exists(select 1 from jsonb_array_elements(payload->'assignments') a where a->>'class_id' is not null and not exists(select 1 from public.classes c where c.id=(a->>'class_id')::uuid and c.workspace_id=target and c.academic_year_id=year_id and c.grade=(a->>'grade')::integer))
 or exists(select 1 from jsonb_array_elements(payload->'assignments') a where coalesce(a->>'department_name','')<>'' and not exists(select 1 from public.staff_appointments s where s.workspace_id=target and s.academic_year_id=year_id and btrim(s.department)=a->>'department_name'))
 or exists(select 1 from jsonb_array_elements(payload->'assignments') a where (a->'period'->>'start')::date>(a->'period'->>'end')::date or (a->'period'->>'kind'='specific_window' and (a->'period'->>'start' is null or a->'period'->>'end' is null) and btrim(a->'period'->>'description')=''))
 then raise exception '운영계획의 기준·교과·학급·부서·기간을 확인하세요.' using errcode='22023'; end if;
 if current_plan is not distinct from payload then return current_version; end if;
 current_version:=coalesce(current_version,0)+1;
 insert into private.school_education_operation_versions(workspace_id,academic_year_id,version,requirement_version,plan,updated_by) values(target,year_id,current_version,latest_requirement,payload,auth.uid());
 return current_version;
end $$;
create function private.read_school_education_operation(target uuid,year_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; latest integer;
begin
 if (select auth.uid()) is null or private.workspace_role(target) is null or not exists(select 1 from public.academic_years y join public.schools s on s.id=y.workspace_id where y.id=year_id and y.workspace_id=target) then raise exception '학교 운영계획 조회 권한이 없습니다.' using errcode='42501';end if;
 select max(r.version) into latest from private.school_education_requirements_versions r where r.workspace_id=target and r.academic_year_id=year_id;
 select jsonb_build_object('version',v.version,'plan',v.plan,'catalog',r.settings,'latest_requirement_version',coalesce(latest,0)) into result from private.school_education_operation_versions v join private.school_education_requirements_versions r on r.workspace_id=v.workspace_id and r.academic_year_id=v.academic_year_id and r.version=v.requirement_version where v.workspace_id=target and v.academic_year_id=year_id order by v.version desc limit 1;
 return coalesce(result,jsonb_build_object('version',0,'plan',null,'catalog',null,'latest_requirement_version',coalesce(latest,0)));
end $$;
create function public.save_school_education_operation(target uuid,year_id uuid,expected_version integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$select private.save_school_education_operation(target,year_id,expected_version,payload)$$;
create function public.read_school_education_operation(target uuid,year_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$select private.read_school_education_operation(target,year_id)$$;
revoke all on function private.save_school_education_operation(uuid,uuid,integer,jsonb),public.save_school_education_operation(uuid,uuid,integer,jsonb),private.read_school_education_operation(uuid,uuid),public.read_school_education_operation(uuid,uuid) from public,anon,authenticated;
grant execute on function private.save_school_education_operation(uuid,uuid,integer,jsonb),public.save_school_education_operation(uuid,uuid,integer,jsonb),private.read_school_education_operation(uuid,uuid),public.read_school_education_operation(uuid,uuid) to authenticated;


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
 ) order by entry->>'semester')
 from jsonb_array_elements(tables) entry
$fn$;
revoke all on function private.visible_dynamic_lesson_tables(jsonb) from public,anon,authenticated;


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


-- Review SQL: event references are separate from event records and teaching documents.
create table private.school_education_event_versions(
 workspace_id uuid not null,academic_year_id uuid not null,version integer not null check(version>0),operation_version integer not null,
 draft jsonb not null,updated_by uuid not null,updated_at timestamptz not null default now(),
 primary key(workspace_id,academic_year_id,version),
 foreign key(workspace_id,academic_year_id,operation_version) references private.school_education_operation_versions(workspace_id,academic_year_id,version) on delete cascade
);
alter table private.school_education_event_versions enable row level security;
revoke all on private.school_education_event_versions from public,anon,authenticated;
create function private.read_school_education_events(target uuid,year_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v integer; d jsonb; ev jsonb;
begin
 if auth.uid() is null or not coalesce(private.teaching_submission_reviewer(target),false) or not exists(select 1 from public.academic_years y where y.id=year_id and y.workspace_id=target) then raise exception '교육 의무 행사 조회 권한이 없습니다.' using errcode='42501';end if;
 select version,draft into v,d from private.school_education_event_versions t where t.workspace_id=target and t.academic_year_id=year_id order by version desc limit 1;
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'title',e.title,'version',e.version,'start_date',e.start_date,'end_date',e.end_date,'target_grades',coalesce(e.target_grades,'{}'),'target_class_ids',coalesce(e.target_class_ids,'{}'),'event_type',e.event_type,'activity_area',e.activity_area) order by e.start_date,e.title),'[]') into ev from public.events e where e.workspace_id=target and e.academic_year_id=year_id;
 return jsonb_build_object('version',coalesce(v,0),'draft',d,'events',ev);
end $$;
create function private.save_school_education_events(target uuid,year_id uuid,expected_version integer,payload jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare v integer; prior jsonb; op integer; p jsonb; rv integer; latest_r integer;
begin
 if auth.uid() is null or not coalesce(private.teaching_submission_reviewer(target),false) then raise exception '교육 의무 행사 저장 권한이 없습니다.' using errcode='42501';end if;
 perform 1 from public.academic_years y where y.id=year_id and y.workspace_id=target for update;
 if not found then raise exception '학교 학년도를 확인하세요.' using errcode='22023';end if;
 if not coalesce(private.teaching_submission_reviewer(target),false) then raise exception '교육 의무 행사 저장 권한이 없습니다.' using errcode='42501';end if;
 if payload is null or octet_length(payload::text)>2000000 or not coalesce(extensions.jsonb_matches_schema($schema${"type":"object","required":["operation_version","links"],"additionalProperties":false,"properties":{"operation_version":{"type":"integer","minimum":1},"links":{"type":"array","maxItems":5000,"items":{"type":"object","additionalProperties":false,"required":["assignment_id","event_id","event_version","date","amount","unit","note"],"properties":{"assignment_id":{"type":"string","format":"uuid"},"event_id":{"type":"string","format":"uuid"},"event_version":{"type":"integer","minimum":1},"date":{"type":"string","format":"date"},"amount":{"anyOf":[{"type":"null"},{"type":"number","exclusiveMinimum":0,"maximum":100000}]},"unit":{"enum":[null,"lesson","hour","minute","occurrence"]},"note":{"type":"string","maxLength":2000}}}}}}$schema$::json,payload),false) then raise exception '행사 연결 형식을 확인하세요.' using errcode='22023';end if;
 select t.version,t.plan,t.requirement_version into op,p,rv from private.school_education_operation_versions t where t.workspace_id=target and t.academic_year_id=year_id order by t.version desc limit 1;
 select max(t.version) into latest_r from private.school_education_requirements_versions t where t.workspace_id=target and t.academic_year_id=year_id;
 if op is distinct from (payload->>'operation_version')::integer or rv is distinct from latest_r then raise exception '학교 기준 또는 운영계획이 변경되었습니다.' using errcode='40001';end if;
 select t.version,t.draft into v,prior from private.school_education_event_versions t where t.workspace_id=target and t.academic_year_id=year_id order by t.version desc limit 1;
 if coalesce(v,0) is distinct from expected_version then raise exception '다른 담당자가 행사 연결을 변경했습니다.' using errcode='40001';end if;
 if exists(select 1 from jsonb_array_elements(payload->'links') l group by (l->>'assignment_id')::uuid,(l->>'event_id')::uuid,(l->>'date')::date having count(*)>1)
 or exists(select 1 from jsonb_array_elements(payload->'links') l where not exists(
 select 1 from jsonb_array_elements(p->'assignments') a join public.events e on e.id=(l->>'event_id')::uuid and e.workspace_id=target and e.academic_year_id=year_id
 where (a->>'id')::uuid=(l->>'assignment_id')::uuid and a->>'method'<>'subject' and e.version=(l->>'event_version')::integer
 and (l->>'date')::date between e.start_date and e.end_date
 and (a->'period'->>'start' is null or (l->>'date')::date >= (a->'period'->>'start')::date)
 and (a->'period'->>'end' is null or (l->>'date')::date <= (a->'period'->>'end')::date)
 and (a->>'semester' is null or exists(select 1 from public.semesters s where s.workspace_id=target and s.academic_year_id=year_id and s.number=(a->>'semester')::int and (l->>'date')::date between s.start_date and s.end_date))
 and (a->>'grade' is null or cardinality(e.target_grades)=0 or (a->>'grade')::int=any(e.target_grades))
 and (a->>'class_id' is null or cardinality(e.target_class_ids)=0 or (a->>'class_id')::uuid=any(e.target_class_ids))
 and case when a->'planned_metric'->>'kind'='quantity' then l->>'unit'=a->'planned_metric'->>'unit' and l->>'amount' is not null else l->>'unit' is null and l->>'amount' is null end
 )) then raise exception '행사·배정·일자·대상·단위를 확인하세요.' using errcode='22023';end if;
 if prior is not distinct from payload then return v;end if;
 v:=coalesce(v,0)+1;
 insert into private.school_education_event_versions(workspace_id,academic_year_id,version,operation_version,draft,updated_by) values(target,year_id,v,op,payload,auth.uid());
 return v;
end $$;
create function public.read_school_education_events(target uuid,year_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$select private.read_school_education_events(target,year_id)$$;
create function public.save_school_education_events(target uuid,year_id uuid,expected_version integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$select private.save_school_education_events(target,year_id,expected_version,payload)$$;
revoke all on function private.read_school_education_events(uuid,uuid),public.read_school_education_events(uuid,uuid),private.save_school_education_events(uuid,uuid,integer,jsonb),public.save_school_education_events(uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function private.read_school_education_events(uuid,uuid),public.read_school_education_events(uuid,uuid),private.save_school_education_events(uuid,uuid,integer,jsonb),public.save_school_education_events(uuid,uuid,integer,jsonb) to authenticated;


-- Apply after education-event-links.sql. No existing event or version is modified.
create or replace function private.save_school_education_events(target uuid,year_id uuid,expected_version integer,payload jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare v integer; prior jsonb; op integer; p jsonb; rv integer; latest_r integer;
begin
 if auth.uid() is null or not coalesce(private.teaching_submission_reviewer(target),false) then raise exception '교육 의무 행사 저장 권한이 없습니다.' using errcode='42501';end if;
 perform 1 from public.academic_years y where y.id=year_id and y.workspace_id=target for update;
 if not found then raise exception '학교 학년도를 확인하세요.' using errcode='22023';end if;
 if not coalesce(private.teaching_submission_reviewer(target),false) then raise exception '교육 의무 행사 저장 권한이 없습니다.' using errcode='42501';end if;
 if payload is null or octet_length(payload::text)>2000000 or not coalesce(extensions.jsonb_matches_schema($schema${"type":"object","required":["operation_version","links"],"additionalProperties":false,"properties":{"operation_version":{"type":"integer","minimum":1},"links":{"type":"array","maxItems":5000,"items":{"type":"object","additionalProperties":false,"required":["assignment_id","event_id","event_version","date","amount","unit","note"],"properties":{"assignment_id":{"type":"string","format":"uuid"},"event_id":{"type":"string","format":"uuid"},"event_version":{"type":"integer","minimum":1},"date":{"type":"string","format":"date"},"amount":{"anyOf":[{"type":"null"},{"type":"number","exclusiveMinimum":0,"maximum":100000}]},"unit":{"enum":[null,"lesson","hour","minute","occurrence"]},"note":{"type":"string","maxLength":2000}}}},"activities":{"type":"array","maxItems":5000,"items":{"type":"object","additionalProperties":false,"required":["event_id","event_version","date","planned_minutes"],"properties":{"event_id":{"type":"string","format":"uuid"},"event_version":{"type":"integer","minimum":1},"date":{"type":"string","format":"date"},"planned_minutes":{"type":"integer","minimum":1,"maximum":1440}}}}}}$schema$::json,payload),false) then raise exception '행사 연결 형식을 확인하세요.' using errcode='22023';end if;
 select t.version,t.plan,t.requirement_version into op,p,rv from private.school_education_operation_versions t where t.workspace_id=target and t.academic_year_id=year_id order by t.version desc limit 1;
 select max(t.version) into latest_r from private.school_education_requirements_versions t where t.workspace_id=target and t.academic_year_id=year_id;
 if op is distinct from (payload->>'operation_version')::integer or rv is distinct from latest_r then raise exception '학교 기준 또는 운영계획이 변경되었습니다.' using errcode='40001';end if;
 select t.version,t.draft into v,prior from private.school_education_event_versions t where t.workspace_id=target and t.academic_year_id=year_id order by t.version desc limit 1;
 if coalesce(v,0) is distinct from expected_version then raise exception '다른 담당자가 행사 연결을 변경했습니다.' using errcode='40001';end if;
 if exists(select 1 from jsonb_array_elements(payload->'links') l group by (l->>'assignment_id')::uuid,(l->>'event_id')::uuid,(l->>'date')::date having count(*)>1)
 or exists(select 1 from jsonb_array_elements(payload->'links') l where not exists(
 select 1 from jsonb_array_elements(p->'assignments') a join public.events e on e.id=(l->>'event_id')::uuid and e.workspace_id=target and e.academic_year_id=year_id
 where (a->>'id')::uuid=(l->>'assignment_id')::uuid and a->>'method'<>'subject' and e.version=(l->>'event_version')::integer
 and (l->>'date')::date between e.start_date and e.end_date
 and (a->'period'->>'start' is null or (l->>'date')::date >= (a->'period'->>'start')::date)
 and (a->'period'->>'end' is null or (l->>'date')::date <= (a->'period'->>'end')::date)
 and (a->>'semester' is null or exists(select 1 from public.semesters s where s.workspace_id=target and s.academic_year_id=year_id and s.number=(a->>'semester')::int and (l->>'date')::date between s.start_date and s.end_date))
 and (a->>'grade' is null or cardinality(e.target_grades)=0 or (a->>'grade')::int=any(e.target_grades))
 and (a->>'class_id' is null or cardinality(e.target_class_ids)=0 or (a->>'class_id')::uuid=any(e.target_class_ids))
 and case when a->'planned_metric'->>'kind'='quantity' then l->>'unit'=a->'planned_metric'->>'unit' and l->>'amount' is not null else l->>'unit' is null and l->>'amount' is null end
 )) then raise exception '행사·배정·일자·대상·단위를 확인하세요.' using errcode='22023';end if;
 if exists(select 1 from jsonb_array_elements(coalesce(payload->'activities','[]'::jsonb)) a group by (a->>'event_id')::uuid,(a->>'date')::date having count(*)>1)
 or exists(select 1 from jsonb_array_elements(coalesce(payload->'activities','[]'::jsonb)) a where not exists(select 1 from jsonb_array_elements(payload->'links') l where (a->>'event_id')::uuid=(l->>'event_id')::uuid and a->>'date'=l->>'date' and a->>'event_version'=l->>'event_version'))
 then raise exception '활동시간은 연결된 행사·일자별 한 번만 기록하세요.' using errcode='22023';end if;
 if prior is not distinct from payload then return v;end if;
 v:=coalesce(v,0)+1;
 insert into private.school_education_event_versions(workspace_id,academic_year_id,version,operation_version,draft,updated_by) values(target,year_id,v,op,payload,auth.uid());
 return v;
end $$;
