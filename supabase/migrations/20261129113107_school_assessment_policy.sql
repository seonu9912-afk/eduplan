-- School-wide assessment policy. Immutable versions; no preset regional values.
-- Existing teaching documents and submissions are not modified.
create table private.school_assessment_policy_versions (
  workspace_id uuid not null references public.schools(id) on delete cascade,
  academic_year_id uuid not null,
  version integer not null check (version > 0),
  policy jsonb not null,
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  primary key(workspace_id, academic_year_id, version),
  foreign key (academic_year_id, workspace_id)
    references public.academic_years(id, workspace_id) on delete cascade,
  constraint school_assessment_policy_shape check (
    octet_length(policy::text) <= 500000 and
    extensions.jsonb_matches_schema($schema${"type":"object","properties":{"schema_version":{"const":1},"purpose":{"type":"string","maxLength":15000},"direction":{"type":"string","maxLength":15000},"policy":{"type":"string","maxLength":15000},"absence_policy":{"type":"string","maxLength":15000},"ai_policy":{"type":"string","maxLength":15000}},"required":["schema_version","purpose","direction","policy","absence_policy","ai_policy"],"additionalProperties":false}$schema$::json, policy)
  )
);
create index school_assessment_policy_year_idx on private.school_assessment_policy_versions(academic_year_id, workspace_id);
alter table private.school_assessment_policy_versions enable row level security;
revoke all on private.school_assessment_policy_versions from public, anon, authenticated;

create function private.validate_school_assessment_policy(payload jsonb) returns void
language plpgsql immutable security invoker set search_path='' as $$
begin
  if payload is null or octet_length(payload::text)>500000 or
    not coalesce(extensions.jsonb_matches_schema($schema${"type":"object","properties":{"schema_version":{"const":1},"purpose":{"type":"string","maxLength":15000},"direction":{"type":"string","maxLength":15000},"policy":{"type":"string","maxLength":15000},"absence_policy":{"type":"string","maxLength":15000},"ai_policy":{"type":"string","maxLength":15000}},"required":["schema_version","purpose","direction","policy","absence_policy","ai_policy"],"additionalProperties":false}$schema$::json,payload),false)
  then raise exception '공통 평가 방침의 입력 형식을 확인하세요.' using errcode='22023';end if;
end $$;

-- Explicit school membership checks. The private table cannot be written via the Data API.
create function private.save_school_assessment_policy(target uuid,year_id uuid,expected_version integer,payload jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare current_version integer; current_policy jsonb;
begin
  if (select auth.uid()) is null or not coalesce(private.teaching_submission_reviewer(target),false)
  then raise exception '공통 평가 방침 설정 권한이 없습니다.' using errcode='42501'; end if;
  -- Lock the existing canonical year row even on the first save.
  perform 1 from public.academic_years y join public.schools s on s.id=y.workspace_id
    where y.id=year_id and y.workspace_id=target for update of y;
  if not found then raise exception '학교와 학년도를 확인하세요.' using errcode='22023'; end if;
  if not coalesce(private.teaching_submission_reviewer(target),false)
  then raise exception '공통 평가 방침 설정 권한이 없습니다.' using errcode='42501'; end if;
  perform private.validate_school_assessment_policy(payload);
  select v.version,v.policy into current_version,current_policy
    from private.school_assessment_policy_versions v where v.workspace_id=target and v.academic_year_id=year_id
    order by v.version desc limit 1;
  if coalesce(current_version,0) is distinct from expected_version
  then raise exception '다른 담당자가 공통 평가 방침을 변경했습니다. 새로고침 후 다시 확인하세요.' using errcode='40001'; end if;
  if current_policy is not distinct from payload then return current_version; end if;
  current_version:=coalesce(current_version,0)+1;
  insert into private.school_assessment_policy_versions(workspace_id,academic_year_id,version,policy,updated_by)
    values(target,year_id,current_version,payload,auth.uid());
  return current_version;
end $$;

create function private.read_school_assessment_policy(target uuid,year_id uuid,revision integer default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if (select auth.uid()) is null or private.workspace_role(target) is null or
     not exists(select 1 from public.academic_years y join public.schools s on s.id=y.workspace_id
      where y.id=year_id and y.workspace_id=target)
  then raise exception '공통 평가 방침 조회 권한이 없습니다.' using errcode='42501'; end if;
  if revision=0 then return jsonb_build_object('version',0,'policy',null,'updated_at',null); end if;
  select jsonb_build_object('version',v.version,'policy',v.policy,'updated_at',v.updated_at) into result
    from private.school_assessment_policy_versions v where v.workspace_id=target and v.academic_year_id=year_id
      and (revision is null or v.version=revision)
    order by v.version desc limit 1;
  if revision is not null and result is null
  then raise exception '해당 공통 평가 방침 버전이 없습니다.' using errcode='22023'; end if;
  return coalesce(result,jsonb_build_object('version',0,'policy',null,'updated_at',null));
end $$;

create function private.list_school_assessment_policy_versions(target uuid,year_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not coalesce(private.teaching_submission_reviewer(target),false) or
     not exists(select 1 from public.academic_years y join public.schools s on s.id=y.workspace_id
       where y.id=year_id and y.workspace_id=target)
  then raise exception '공통 평가 방침 변경 이력 조회 권한이 없습니다.' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('version',v.version,'updated_at',v.updated_at,'updated_by',v.updated_by) order by v.version desc)
    from private.school_assessment_policy_versions v where v.workspace_id=target and v.academic_year_id=year_id),'[]'::jsonb);
end $$;

create function public.save_school_assessment_policy(target uuid,year_id uuid,expected_version integer,payload jsonb) returns integer
language sql security invoker set search_path='' as $$select private.save_school_assessment_policy(target,year_id,expected_version,payload)$$;
create function public.read_school_assessment_policy(target uuid,year_id uuid,revision integer default null) returns jsonb
language sql stable security invoker set search_path='' as $$select private.read_school_assessment_policy(target,year_id,revision)$$;
create function public.list_school_assessment_policy_versions(target uuid,year_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select private.list_school_assessment_policy_versions(target,year_id)$$;

revoke all on function private.validate_school_assessment_policy(jsonb),
  private.save_school_assessment_policy(uuid,uuid,integer,jsonb),public.save_school_assessment_policy(uuid,uuid,integer,jsonb),
  private.read_school_assessment_policy(uuid,uuid,integer),public.read_school_assessment_policy(uuid,uuid,integer),
  private.list_school_assessment_policy_versions(uuid,uuid),public.list_school_assessment_policy_versions(uuid,uuid)
  from public,anon,authenticated;
grant execute on function private.save_school_assessment_policy(uuid,uuid,integer,jsonb),public.save_school_assessment_policy(uuid,uuid,integer,jsonb),
  private.read_school_assessment_policy(uuid,uuid,integer),public.read_school_assessment_policy(uuid,uuid,integer),
  private.list_school_assessment_policy_versions(uuid,uuid),public.list_school_assessment_policy_versions(uuid,uuid)
  to authenticated;
