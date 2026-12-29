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
