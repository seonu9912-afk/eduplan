-- Operational date overrides are independent of draft and immutable basic timetable snapshots.
create table public.timetable_operation_days (
 workspace_id uuid not null,
 academic_year_id uuid not null,
 day date not null,
 publication_id uuid not null,
 overrides jsonb not null check (jsonb_typeof(overrides)='array' and jsonb_array_length(overrides)<=2400),
 updated_at timestamptz not null default now(),
 primary key(academic_year_id,day),
 foreign key(workspace_id,academic_year_id,publication_id) references public.timetable_publications(workspace_id,academic_year_id,id) on delete cascade
);
alter table public.timetable_operation_days enable row level security;
revoke all on public.timetable_operation_days from public,anon,authenticated;
grant select on public.timetable_operation_days to authenticated;
create policy operation_days_read on public.timetable_operation_days for select to authenticated
 using (private.workspace_role(workspace_id) is not null);

-- Applied bells are operational information, not unpublished bell templates.
create function private.applied_timetable_bells(target uuid,year_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select case when auth.uid() is null or private.workspace_role(target) is null then '{}'::jsonb else
 jsonb_build_object(
 'applications',coalesce((select jsonb_agg(to_jsonb(a) order by a.starts_on,a.id) from public.bell_applications a where a.workspace_id=target and a.academic_year_id=year_id),'[]'),
 'bells',coalesce((select jsonb_agg(to_jsonb(s)||jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_object('type',p.kind,'period',p.period,'label',p.label,'start',to_char(p.starts_at,'HH24:MI'),'end',to_char(p.ends_at,'HH24:MI')) order by p.position) from public.bell_periods p where p.schedule_id=s.id),'[]')) order by s.id) from public.bell_schedules s where s.workspace_id=target and exists(select 1 from public.bell_applications a where a.workspace_id=target and a.academic_year_id=year_id and a.schedule_id=s.id)),'[]'))
 end
$$;
revoke all on function private.applied_timetable_bells(uuid,uuid) from public,anon,authenticated;
grant execute on function private.applied_timetable_bells(uuid,uuid) to authenticated;

create or replace function public.effective_timetables(target uuid,year_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 with projected as (
 select a.starts_on,p.id,p.published_at,
   jsonb_set(jsonb_set(p.document,'{overrides}',coalesce((
     select jsonb_agg(o order by o->>'date',o->>'scope',o->>'scopeId',(o->>'period')::int,o->>'id')
     from (
       select item as o from jsonb_array_elements(coalesce(p.document->'overrides','[]')) item
       where not exists(select 1 from public.timetable_operation_days d where d.workspace_id=target and d.academic_year_id=year_id and d.publication_id=p.id and d.day::text=item->>'date')
       union all
       select item from public.timetable_operation_days d cross join lateral jsonb_array_elements(d.overrides) item
       where d.workspace_id=target and d.academic_year_id=year_id and d.publication_id=p.id
     ) entries
   ),'[]')), '{publishedResources}',
   (jsonb_build_object('rooms','[]'::jsonb,'links','[]'::jsonb,'bells','[]'::jsonb,'applications','[]'::jsonb)
   ||coalesce(p.document->'publishedResources','{}')||private.applied_timetable_bells(target,year_id))) as document
 from public.timetable_effective_versions a join public.timetable_publications p on p.id=a.publication_id
 where a.workspace_id=target and a.academic_year_id=year_id
 )
 select coalesce(jsonb_agg(jsonb_build_object('starts_on',starts_on,'id',id,'published_at',published_at,'document',document,'operation_stamp',md5(document::text)) order by starts_on),'[]') from projected
$$;

create function private.save_timetable_operation_days(target uuid,year_id uuid,publication uuid,expected_stamp text,days jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare sy integer; item jsonb; entry jsonb; d date; doc jsonb; effective_id uuid; base_rows jsonb; next_rows jsonb;
begin
 if auth.uid() is null or not private.can_plan(target,'timetable') then raise exception '수업 운영 수정 권한이 없습니다.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(year_id::text,2));
 perform pg_advisory_xact_lock(hashtextextended(year_id::text,7));
 select year into sy from public.academic_years where workspace_id=target and id=year_id;
 if sy is null then raise exception '학년도 연결을 확인하세요.'; end if;
 if expected_stamp is distinct from private.planning_source_stamp(target,year_id) then raise exception '학교 운영 자료가 변경되었습니다. 다시 조회해 주세요.'; end if;
 if jsonb_typeof(days) is distinct from 'array' or jsonb_array_length(days) not between 1 and 2 then raise exception '한 번에 최대 두 날짜의 수업을 변경할 수 있습니다.'; end if;
 if (select count(distinct x->>'date') from jsonb_array_elements(days) x)<>jsonb_array_length(days) then raise exception '변경 날짜가 중복되었습니다.'; end if;
 select p.document into doc from public.timetable_publications p where p.workspace_id=target and p.academic_year_id=year_id and p.id=publication;
 if doc is null then raise exception '확정 시간표를 확인하세요.'; end if;
 for item in select value from jsonb_array_elements(days) loop
   d:=(item->>'date')::date;
   if d is null or d<make_date(sy,3,1) or d>=make_date(sy+1,3,1) then raise exception '운영 날짜를 확인하세요.'; end if;
   select a.publication_id into effective_id from public.timetable_effective_versions a where a.workspace_id=target and a.academic_year_id=year_id and a.starts_on<=d order by a.starts_on desc limit 1;
   if effective_id is distinct from publication then raise exception '해당 날짜에 적용되는 기본 시간표가 변경되었습니다.'; end if;
   next_rows:=item->'overrides';
   if jsonb_typeof(next_rows) is distinct from 'array' or jsonb_array_length(next_rows)>2400 then raise exception '변경 기록 형식을 확인하세요.'; end if;
   for entry in select value from jsonb_array_elements(next_rows) loop
     if entry->>'date' is distinct from d::text or coalesce(entry->>'scope','') not in ('class','group') or coalesce(entry->>'action','') not in ('cancel','replace') or coalesce((entry->>'period')::int,0) not between 1 and 12 or coalesce(entry->>'id','')='' then raise exception '수업 변경 입력을 확인하세요.'; end if;
     if not exists(select 1 from jsonb_array_elements(case when entry->>'scope'='class' then doc->'classes' else doc->'groups' end) x where x->>'id'=entry->>'scopeId') then raise exception '등록되지 않은 학급 또는 활동반입니다.'; end if;
     if entry->>'action'='replace' and (not exists(select 1 from jsonb_array_elements(doc->'subjects') x where x->>'id'=entry->>'subjectId') or not exists(select 1 from jsonb_array_elements(doc->'teachers') x where x->>'id'=entry->>'teacherId') or (coalesce(entry->>'room','')<>'' and not exists(select 1 from jsonb_array_elements_text(doc->'rooms') x where x=entry->>'room'))) then raise exception '등록되지 않은 과목·교원·특별실입니다.'; end if;
   end loop;
   if exists(select 1 from jsonb_array_elements(next_rows) x group by x->>'scope',x->>'scopeId',x->>'period' having count(*)>1) then raise exception '같은 교시의 변경이 중복됩니다.'; end if;
   select coalesce(jsonb_agg(x order by x->>'scope',x->>'scopeId',(x->>'period')::int,x->>'id'),'[]') into base_rows from jsonb_array_elements(coalesce(doc->'overrides','[]')) x where x->>'date'=d::text;
   select coalesce(jsonb_agg(x order by x->>'scope',x->>'scopeId',(x->>'period')::int,x->>'id'),'[]') into next_rows from jsonb_array_elements(next_rows) x;
   if next_rows=base_rows then delete from public.timetable_operation_days where academic_year_id=year_id and day=d;
   else insert into public.timetable_operation_days(workspace_id,academic_year_id,day,publication_id,overrides) values(target,year_id,d,publication,next_rows)
   on conflict(academic_year_id,day) do update set publication_id=excluded.publication_id,overrides=excluded.overrides,updated_at=now(); end if;
 end loop;
end $$;
create function public.save_timetable_operation_days(target uuid,year_id uuid,publication uuid,expected_stamp text,days jsonb) returns void
language sql security invoker set search_path='' as $$ select private.save_timetable_operation_days(target,year_id,publication,expected_stamp,days) $$;
revoke all on function private.save_timetable_operation_days(uuid,uuid,uuid,text,jsonb),public.save_timetable_operation_days(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function private.save_timetable_operation_days(uuid,uuid,uuid,text,jsonb),public.save_timetable_operation_days(uuid,uuid,uuid,text,jsonb) to authenticated;

-- Do not silently orphan future date overrides when a new recurring timetable is released.
create function private.guard_timetable_operation_release() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.timetable_operation_days d where d.workspace_id=new.workspace_id and d.academic_year_id=new.academic_year_id and d.day>=new.starts_on) then
 raise exception '새 기본 시간표 적용일 이후에 수업 변경 기록이 있습니다. 해당 변경을 먼저 검토·해제한 뒤 확정해 주세요.';
 end if;
 return new;
end $$;
revoke all on function private.guard_timetable_operation_release() from public,anon,authenticated;
create trigger guard_timetable_operation_release before insert or update on public.timetable_effective_versions for each row execute function private.guard_timetable_operation_release();
