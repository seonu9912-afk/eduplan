-- School-wide assessment rules. Immutable versions; no preset regional values.
-- Existing teaching documents and submissions are not modified.
create table private.school_assessment_rule_versions (
  workspace_id uuid not null references public.schools(id) on delete cascade,
  academic_year_id uuid not null,
  version integer not null check (version > 0),
  rules jsonb not null,
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  primary key(workspace_id, academic_year_id, version),
  foreign key (academic_year_id, workspace_id)
    references public.academic_years(id, workspace_id) on delete cascade,
  constraint school_assessment_rules_shape check (
    octet_length(rules::text) <= 250000 and
    extensions.jsonb_matches_schema($schema${"type":"object","properties":{"schema_version":{"const":1},"performance_minimum":{"anyOf":[{"type":"number","minimum":0,"maximum":100},{"type":"null"}]},"written_rule":{"anyOf":[{"type":"null"},{"type":"object","properties":{"minimum":{"type":"number","minimum":0,"maximum":100},"basis":{"enum":["each_exam","exam_total","semester_total"]},"include_performance":{"type":"boolean"},"exempt_without_exam":{"type":"boolean"}},"required":["minimum","basis","include_performance","exempt_without_exam"],"additionalProperties":false}]},"achievement_profiles":{"type":"array","maxItems":30,"items":{"type":"object","properties":{"id":{"type":"string","minLength":1,"maxLength":80},"name":{"type":"string","minLength":1,"maxLength":120},"bands":{"type":"array","minItems":1,"maxItems":30,"items":{"type":"object","properties":{"label":{"type":"string","minLength":1,"maxLength":30},"minimum":{"type":"number","minimum":0,"maximum":100}},"required":["label","minimum"],"additionalProperties":false}}},"required":["id","name","bands"],"additionalProperties":false}},"basic_score_policy":{"enum":["unspecified","allowed","required","prohibited"]},"basic_score_note":{"type":"string","minLength":0,"maxLength":5000},"additional_note":{"type":"string","minLength":0,"maxLength":5000}},"required":["schema_version","performance_minimum","written_rule","achievement_profiles","basic_score_policy","basic_score_note","additional_note"],"additionalProperties":false}$schema$::json, rules)
  )
);
create index school_assessment_rule_year_idx on private.school_assessment_rule_versions(academic_year_id, workspace_id);
alter table private.school_assessment_rule_versions enable row level security;
revoke all on private.school_assessment_rule_versions from public, anon, authenticated;

create function private.validate_school_assessment_rules(payload jsonb) returns void
language plpgsql immutable security invoker set search_path='' as $$
declare profile jsonb;
begin
  if payload is null or octet_length(payload::text)>250000 or
    not coalesce(extensions.jsonb_matches_schema($schema${"type":"object","properties":{"schema_version":{"const":1},"performance_minimum":{"anyOf":[{"type":"number","minimum":0,"maximum":100},{"type":"null"}]},"written_rule":{"anyOf":[{"type":"null"},{"type":"object","properties":{"minimum":{"type":"number","minimum":0,"maximum":100},"basis":{"enum":["each_exam","exam_total","semester_total"]},"include_performance":{"type":"boolean"},"exempt_without_exam":{"type":"boolean"}},"required":["minimum","basis","include_performance","exempt_without_exam"],"additionalProperties":false}]},"achievement_profiles":{"type":"array","maxItems":30,"items":{"type":"object","properties":{"id":{"type":"string","minLength":1,"maxLength":80},"name":{"type":"string","minLength":1,"maxLength":120},"bands":{"type":"array","minItems":1,"maxItems":30,"items":{"type":"object","properties":{"label":{"type":"string","minLength":1,"maxLength":30},"minimum":{"type":"number","minimum":0,"maximum":100}},"required":["label","minimum"],"additionalProperties":false}}},"required":["id","name","bands"],"additionalProperties":false}},"basic_score_policy":{"enum":["unspecified","allowed","required","prohibited"]},"basic_score_note":{"type":"string","minLength":0,"maxLength":5000},"additional_note":{"type":"string","minLength":0,"maxLength":5000}},"required":["schema_version","performance_minimum","written_rule","achievement_profiles","basic_score_policy","basic_score_note","additional_note"],"additionalProperties":false}$schema$::json, payload),false)
  then raise exception '평가 운영 기준의 입력 형식을 확인하세요.' using errcode='22023'; end if;
  if payload->'written_rule' <> 'null'::jsonb and
    (payload->'written_rule'->>'include_performance')::boolean and
    payload->'written_rule'->>'basis' <> 'semester_total'
  then raise exception '수행평가 포함은 학기말 전체 성적 기준에서만 가능합니다.' using errcode='22023'; end if;
  if exists (
    select 1 from jsonb_array_elements(payload->'achievement_profiles') p
    group by btrim(p->>'id') having count(*)>1
  ) then raise exception '성취도 유형 식별자가 중복됩니다.' using errcode='22023'; end if;
  for profile in select value from jsonb_array_elements(payload->'achievement_profiles') loop
    if btrim(profile->>'id')='' or btrim(profile->>'name')='' or
       exists(select 1 from jsonb_array_elements(profile->'bands') b where btrim(b->>'label')='') or
       exists(select 1 from jsonb_array_elements(profile->'bands') b group by btrim(b->>'label') having count(*)>1)
    then raise exception '성취도 유형 및 단계 명칭을 확인하세요.' using errcode='22023'; end if;
    if (profile->'bands'->-1->>'minimum')::numeric<>0 or exists(
      select 1 from (
        select (b->>'minimum')::numeric as minimum,
          lag((b->>'minimum')::numeric) over(order by ord) as previous_minimum
        from jsonb_array_elements(profile->'bands') with ordinality as e(b,ord)
      ) x where previous_minimum<=minimum
    ) then raise exception '성취율은 높은 값부터 입력하고 마지막 단계는 0%%로 설정하세요.' using errcode='22023'; end if;
  end loop;
end $$;

-- Explicit school membership checks. The private table cannot be written via the Data API.
create function private.save_school_assessment_rules(target uuid,year_id uuid,expected_version integer,payload jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare current_version integer; current_rules jsonb;
begin
  if (select auth.uid()) is null or not coalesce(private.teaching_submission_reviewer(target),false)
  then raise exception '평가 운영 기준 설정 권한이 없습니다.' using errcode='42501'; end if;
  -- Lock the existing canonical year row even on the first save.
  perform 1 from public.academic_years y join public.schools s on s.id=y.workspace_id
    where y.id=year_id and y.workspace_id=target for update of y;
  if not found then raise exception '학교와 학년도를 확인하세요.' using errcode='22023'; end if;
  if not coalesce(private.teaching_submission_reviewer(target),false)
  then raise exception '평가 운영 기준 설정 권한이 없습니다.' using errcode='42501'; end if;
  perform private.validate_school_assessment_rules(payload);
  select v.version,v.rules into current_version,current_rules
    from private.school_assessment_rule_versions v where v.workspace_id=target and v.academic_year_id=year_id
    order by v.version desc limit 1;
  if coalesce(current_version,0) is distinct from expected_version
  then raise exception '다른 담당자가 평가 운영 기준을 변경했습니다. 새로고침 후 다시 확인하세요.' using errcode='40001'; end if;
  if current_rules is not distinct from payload then return current_version; end if;
  current_version:=coalesce(current_version,0)+1;
  insert into private.school_assessment_rule_versions(workspace_id,academic_year_id,version,rules,updated_by)
    values(target,year_id,current_version,payload,auth.uid());
  return current_version;
end $$;

create function private.read_school_assessment_rules(target uuid,year_id uuid,revision integer default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if (select auth.uid()) is null or private.workspace_role(target) is null or
     not exists(select 1 from public.academic_years y join public.schools s on s.id=y.workspace_id
      where y.id=year_id and y.workspace_id=target)
  then raise exception '평가 운영 기준 조회 권한이 없습니다.' using errcode='42501'; end if;
  if revision=0 then return jsonb_build_object('version',0,'rules',null,'updated_at',null); end if;
  select jsonb_build_object('version',v.version,'rules',v.rules,'updated_at',v.updated_at) into result
    from private.school_assessment_rule_versions v where v.workspace_id=target and v.academic_year_id=year_id
      and (revision is null or v.version=revision)
    order by v.version desc limit 1;
  if revision is not null and result is null
  then raise exception '해당 평가 운영 기준 버전이 없습니다.' using errcode='22023'; end if;
  return coalesce(result,jsonb_build_object('version',0,'rules',null,'updated_at',null));
end $$;

create function private.list_school_assessment_rule_versions(target uuid,year_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not coalesce(private.teaching_submission_reviewer(target),false) or
     not exists(select 1 from public.academic_years y join public.schools s on s.id=y.workspace_id
       where y.id=year_id and y.workspace_id=target)
  then raise exception '평가 운영 기준 변경 이력 조회 권한이 없습니다.' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('version',v.version,'updated_at',v.updated_at,'updated_by',v.updated_by) order by v.version desc)
    from private.school_assessment_rule_versions v where v.workspace_id=target and v.academic_year_id=year_id),'[]'::jsonb);
end $$;

create function public.save_school_assessment_rules(target uuid,year_id uuid,expected_version integer,payload jsonb) returns integer
language sql security invoker set search_path='' as $$select private.save_school_assessment_rules(target,year_id,expected_version,payload)$$;
create function public.read_school_assessment_rules(target uuid,year_id uuid,revision integer default null) returns jsonb
language sql stable security invoker set search_path='' as $$select private.read_school_assessment_rules(target,year_id,revision)$$;
create function public.list_school_assessment_rule_versions(target uuid,year_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select private.list_school_assessment_rule_versions(target,year_id)$$;

revoke all on function private.validate_school_assessment_rules(jsonb),
  private.save_school_assessment_rules(uuid,uuid,integer,jsonb),public.save_school_assessment_rules(uuid,uuid,integer,jsonb),
  private.read_school_assessment_rules(uuid,uuid,integer),public.read_school_assessment_rules(uuid,uuid,integer),
  private.list_school_assessment_rule_versions(uuid,uuid),public.list_school_assessment_rule_versions(uuid,uuid)
  from public,anon,authenticated;
grant execute on function private.save_school_assessment_rules(uuid,uuid,integer,jsonb),public.save_school_assessment_rules(uuid,uuid,integer,jsonb),
  private.read_school_assessment_rules(uuid,uuid,integer),public.read_school_assessment_rules(uuid,uuid,integer),
  private.list_school_assessment_rule_versions(uuid,uuid),public.list_school_assessment_rule_versions(uuid,uuid)
  to authenticated;
