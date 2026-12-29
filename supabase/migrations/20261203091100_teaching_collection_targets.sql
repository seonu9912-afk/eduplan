-- Reviewer-defined collection scope, independent of broadcasts and curricula.
create table private.teaching_collection_targets (
 workspace_id uuid not null,
 academic_year_id uuid not null,
 version integer not null check(version>0),
 targets jsonb not null check(jsonb_typeof(targets)='array' and jsonb_array_length(targets)<=600),
 updated_at timestamptz not null default now(),
 updated_by uuid not null,
 primary key(workspace_id,academic_year_id),
 foreign key(academic_year_id,workspace_id) references public.academic_years(id,workspace_id) on delete cascade
);
alter table private.teaching_collection_targets enable row level security;
revoke all on private.teaching_collection_targets from public,anon,authenticated;

create function private.read_teaching_collection_targets(target uuid,year_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not private.teaching_submission_reviewer(target) or not exists (
   select 1 from public.academic_years y where y.id=year_id and y.workspace_id=target
 ) then raise exception '제출 대상을 조회할 권한이 없습니다.' using errcode='42501'; end if;
 select jsonb_build_object('version',t.version,'targets',t.targets) into result
   from private.teaching_collection_targets t where t.workspace_id=target and t.academic_year_id=year_id;
 return coalesce(result,'{"version":0,"targets":[]}'::jsonb);
end $$;

create function private.save_teaching_collection_targets(target uuid,year_id uuid,expected_version integer,entries jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare highest integer; cur integer; prior jsonb;
begin
 if auth.uid() is null or not private.teaching_submission_reviewer(target) then
   raise exception '제출 대상을 설정할 권한이 없습니다.' using errcode='42501';
 end if;
 select case when w.school_type='초등학교' then 6 else 3 end into highest
   from public.academic_years y join public.workspaces w on w.id=y.workspace_id
   where y.id=year_id and y.workspace_id=target for update of y;
 if highest is null or not private.teaching_submission_reviewer(target) then
   raise exception '학교 및 학년도 범위를 확인하세요.' using errcode='42501';
 end if;
 if jsonb_typeof(entries) is distinct from 'array' then raise exception '제출 대상은 목록이어야 합니다.' using errcode='22023'; end if;
 if jsonb_array_length(entries)>600 then raise exception '제출 대상이 너무 많습니다.' using errcode='22023'; end if;
 if exists(select 1 from jsonb_array_elements(entries) e where jsonb_typeof(e) is distinct from 'object'
    or not (e ?& array['semester','grade','subjectId']) or (e-'semester'-'grade'-'subjectId')<>'{}'::jsonb
    or jsonb_typeof(e->'semester') is distinct from 'number' or jsonb_typeof(e->'grade') is distinct from 'number'
    or coalesce(e->>'semester','')!~'^[12]$' or coalesce(e->>'grade','')!~'^[1-6]$'
    or coalesce(e->>'subjectId','')!~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
 then raise exception '제출 대상의 학기·학년·교과를 확인하세요.' using errcode='22023'; end if;
 if exists(select 1 from jsonb_array_elements(entries) e
   where (e->>'grade')::integer>highest or not exists(
     select 1 from public.subjects s where s.workspace_id=target and s.id=(e->>'subjectId')::uuid
   ))
 then raise exception '현재 학교의 학년과 교과만 선택할 수 있습니다.' using errcode='22023'; end if;
 if (select count(distinct (e->>'semester',e->>'grade',e->>'subjectId')) from jsonb_array_elements(entries) e)<>jsonb_array_length(entries)
 then raise exception '제출 대상이 중복됩니다.' using errcode='22023'; end if;
 select t.version,t.targets into cur,prior from private.teaching_collection_targets t where t.workspace_id=target and t.academic_year_id=year_id;
 cur:=coalesce(cur,0);
 if expected_version is distinct from cur then raise exception '제출 대상이 변경되었습니다. 새로고침 후 다시 확인하세요.' using errcode='40001'; end if;
 if coalesce(prior,'[]'::jsonb)=entries then return cur; end if;
 insert into private.teaching_collection_targets as t (workspace_id,academic_year_id,version,targets,updated_by)
 values(target,year_id,cur+1,entries,auth.uid())
 on conflict(workspace_id,academic_year_id) do update set version=excluded.version,targets=excluded.targets,updated_at=now(),updated_by=excluded.updated_by;
 return cur+1;
end $$;

create function public.read_teaching_collection_targets(target uuid,year_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select private.read_teaching_collection_targets(target,year_id)$$;
create function public.save_teaching_collection_targets(target uuid,year_id uuid,expected_version integer,entries jsonb) returns integer
language sql security invoker set search_path='' as $$select private.save_teaching_collection_targets(target,year_id,expected_version,entries)$$;
revoke all on function private.read_teaching_collection_targets(uuid,uuid),public.read_teaching_collection_targets(uuid,uuid),
 private.save_teaching_collection_targets(uuid,uuid,integer,jsonb),public.save_teaching_collection_targets(uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function private.read_teaching_collection_targets(uuid,uuid),public.read_teaching_collection_targets(uuid,uuid),
 private.save_teaching_collection_targets(uuid,uuid,integer,jsonb),public.save_teaching_collection_targets(uuid,uuid,integer,jsonb) to authenticated;
