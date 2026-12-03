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
