-- School-wide cross-curricular topic targets. Immutable versions; no preset statutory hours.
-- Existing teaching documents and submissions are not modified.
create table private.school_cross_curricular_versions (
  workspace_id uuid not null references public.schools(id) on delete cascade,
  academic_year_id uuid not null,
  version integer not null check (version > 0),
  settings jsonb not null,
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  primary key(workspace_id, academic_year_id, version),
  foreign key (academic_year_id, workspace_id)
    references public.academic_years(id, workspace_id) on delete cascade,
  constraint school_cross_curricular_shape check (
    octet_length(settings::text) <= 500000 and
    extensions.jsonb_matches_schema($schema${"type":"object","properties":{"schema_version":{"const":1},"counting_note":{"type":"string","maxLength":3000},"topics":{"type":"array","maxItems":100,"items":{"type":"object","properties":{"id":{"type":"string","format":"uuid"},"name":{"type":"string","minLength":1,"maxLength":160},"active":{"type":"boolean"},"source_note":{"type":"string","maxLength":2000},"targets":{"type":"array","maxItems":12,"items":{"type":"object","properties":{"grade":{"type":"integer","minimum":1,"maximum":12},"minimum_hours":{"type":["number","null"],"minimum":0,"maximum":10000}},"required":["grade","minimum_hours"],"additionalProperties":false}}},"required":["id","name","active","source_note","targets"],"additionalProperties":false}}},"required":["schema_version","counting_note","topics"],"additionalProperties":false}$schema$::json, settings)
  )
);
create index school_cross_curricular_year_idx on private.school_cross_curricular_versions(academic_year_id, workspace_id);
alter table private.school_cross_curricular_versions enable row level security;
revoke all on private.school_cross_curricular_versions from public, anon, authenticated;

create function private.validate_school_cross_curricular(payload jsonb) returns void
language plpgsql immutable security invoker set search_path='' as $$
begin
  if payload is null or octet_length(payload::text)>500000 or
    not coalesce(extensions.jsonb_matches_schema($schema${"type":"object","properties":{"schema_version":{"const":1},"counting_note":{"type":"string","maxLength":3000},"topics":{"type":"array","maxItems":100,"items":{"type":"object","properties":{"id":{"type":"string","format":"uuid"},"name":{"type":"string","minLength":1,"maxLength":160},"active":{"type":"boolean"},"source_note":{"type":"string","maxLength":2000},"targets":{"type":"array","maxItems":12,"items":{"type":"object","properties":{"grade":{"type":"integer","minimum":1,"maximum":12},"minimum_hours":{"type":["number","null"],"minimum":0,"maximum":10000}},"required":["grade","minimum_hours"],"additionalProperties":false}}},"required":["id","name","active","source_note","targets"],"additionalProperties":false}}},"required":["schema_version","counting_note","topics"],"additionalProperties":false}$schema$::json,payload),false)
  then raise exception '범교과 주제학습 기준의 입력 형식을 확인하세요.' using errcode='22023';end if;
  if (select count(distinct (t->>'id')::uuid) from jsonb_array_elements(payload->'topics') t)<>jsonb_array_length(payload->'topics')
     or exists(select 1 from jsonb_array_elements(payload->'topics') t where btrim(t->>'name')='' or (select count(distinct (g->>'grade')::integer) from jsonb_array_elements(t->'targets') g)<>jsonb_array_length(t->'targets'))
     or exists(select 1 from jsonb_array_elements(payload->'topics') t group by lower(btrim(t->>'name')) having count(*)>1)
  then raise exception '주제 ID·이름 또는 학년별 목표가 중복되었거나 비어 있습니다.' using errcode='22023';end if;
end $$;

-- Explicit school membership checks. The private table cannot be written via the Data API.
create function private.save_school_cross_curricular(target uuid,year_id uuid,expected_version integer,payload jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare current_version integer; current_settings jsonb;
begin
  if (select auth.uid()) is null or not coalesce(private.teaching_submission_reviewer(target),false)
  then raise exception '범교과 주제학습 기준 설정 권한이 없습니다.' using errcode='42501'; end if;
  -- Lock the existing canonical year row even on the first save.
  perform 1 from public.academic_years y join public.schools s on s.id=y.workspace_id
    where y.id=year_id and y.workspace_id=target for update of y;
  if not found then raise exception '학교와 학년도를 확인하세요.' using errcode='22023'; end if;
  if not coalesce(private.teaching_submission_reviewer(target),false)
  then raise exception '범교과 주제학습 기준 설정 권한이 없습니다.' using errcode='42501'; end if;
  perform private.validate_school_cross_curricular(payload);
  select v.version,v.settings into current_version,current_settings
    from private.school_cross_curricular_versions v where v.workspace_id=target and v.academic_year_id=year_id
    order by v.version desc limit 1;
  if coalesce(current_version,0) is distinct from expected_version
  then raise exception '다른 담당자가 범교과 주제학습 기준을 변경했습니다. 새로고침 후 다시 확인하세요.' using errcode='40001'; end if;
  if current_settings is not distinct from payload then return current_version; end if;
  if exists(select 1 from jsonb_array_elements(coalesce(current_settings->'topics','[]'::jsonb)) old
    where not exists(select 1 from jsonb_array_elements(payload->'topics') new where (new->>'id')::uuid=(old->>'id')::uuid))
  then raise exception '저장된 주제는 삭제 대신 사용 중지하세요.' using errcode='22023';end if;
  current_version:=coalesce(current_version,0)+1;
  insert into private.school_cross_curricular_versions(workspace_id,academic_year_id,version,settings,updated_by)
    values(target,year_id,current_version,payload,auth.uid());
  return current_version;
end $$;

create function private.read_school_cross_curricular(target uuid,year_id uuid,revision integer default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if (select auth.uid()) is null or private.workspace_role(target) is null or
     not exists(select 1 from public.academic_years y join public.schools s on s.id=y.workspace_id
      where y.id=year_id and y.workspace_id=target)
  then raise exception '범교과 주제학습 기준 조회 권한이 없습니다.' using errcode='42501'; end if;
  if revision=0 then return jsonb_build_object('version',0,'settings',null,'updated_at',null); end if;
  select jsonb_build_object('version',v.version,'settings',v.settings,'updated_at',v.updated_at) into result
    from private.school_cross_curricular_versions v where v.workspace_id=target and v.academic_year_id=year_id
      and (revision is null or v.version=revision)
    order by v.version desc limit 1;
  if revision is not null and result is null
  then raise exception '해당 범교과 주제학습 기준 버전이 없습니다.' using errcode='22023'; end if;
  return coalesce(result,jsonb_build_object('version',0,'settings',null,'updated_at',null));
end $$;

create function private.list_school_cross_curricular_versions(target uuid,year_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not coalesce(private.teaching_submission_reviewer(target),false) or
     not exists(select 1 from public.academic_years y join public.schools s on s.id=y.workspace_id
       where y.id=year_id and y.workspace_id=target)
  then raise exception '범교과 주제학습 기준 변경 이력 조회 권한이 없습니다.' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('version',v.version,'updated_at',v.updated_at,'updated_by',v.updated_by) order by v.version desc)
    from private.school_cross_curricular_versions v where v.workspace_id=target and v.academic_year_id=year_id),'[]'::jsonb);
end $$;

create function public.save_school_cross_curricular(target uuid,year_id uuid,expected_version integer,payload jsonb) returns integer
language sql security invoker set search_path='' as $$select private.save_school_cross_curricular(target,year_id,expected_version,payload)$$;
create function public.read_school_cross_curricular(target uuid,year_id uuid,revision integer default null) returns jsonb
language sql stable security invoker set search_path='' as $$select private.read_school_cross_curricular(target,year_id,revision)$$;
create function public.list_school_cross_curricular_versions(target uuid,year_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select private.list_school_cross_curricular_versions(target,year_id)$$;

revoke all on function private.validate_school_cross_curricular(jsonb),
  private.save_school_cross_curricular(uuid,uuid,integer,jsonb),public.save_school_cross_curricular(uuid,uuid,integer,jsonb),
  private.read_school_cross_curricular(uuid,uuid,integer),public.read_school_cross_curricular(uuid,uuid,integer),
  private.list_school_cross_curricular_versions(uuid,uuid),public.list_school_cross_curricular_versions(uuid,uuid)
  from public,anon,authenticated;
grant execute on function private.save_school_cross_curricular(uuid,uuid,integer,jsonb),public.save_school_cross_curricular(uuid,uuid,integer,jsonb),
  private.read_school_cross_curricular(uuid,uuid,integer),public.read_school_cross_curricular(uuid,uuid,integer),
  private.list_school_cross_curricular_versions(uuid,uuid),public.list_school_cross_curricular_versions(uuid,uuid)
  to authenticated;
