-- The registry is scoped to planners. Read-only timetable users do not need absence reasons.
create table private.daily_case_registries (
  workspace_id uuid not null, academic_year_id uuid not null, version integer not null,
  cases jsonb not null, primary key(workspace_id,academic_year_id),
  foreign key(workspace_id,academic_year_id) references public.academic_years(workspace_id,id) on delete cascade
);
alter table private.daily_case_registries enable row level security;
revoke all on private.daily_case_registries from public,anon,authenticated;

create function private.daily_case_registry(target uuid,year_id uuid,expected_version integer,next_cases jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare sy integer; current_version integer; current_cases jsonb; item jsonb; work jsonb; first_day date; last_day date;
begin
  if auth.uid() is null or private.can_plan(target,'timetable') is not true then
    raise exception '일과 조정 권한을 확인하세요.' using errcode='42501';
  end if;
  select year into strict sy from public.academic_years where workspace_id=target and id=year_id;
  if next_cases is not null then perform pg_advisory_xact_lock(hashtextextended(year_id::text,7)); end if;
  select r.version,r.cases into current_version,current_cases from private.daily_case_registries r
    where r.workspace_id=target and r.academic_year_id=year_id;
  current_version:=coalesce(current_version,0);
  current_cases:=coalesce(current_cases,'[]');
  if next_cases is null then return jsonb_build_object('version',current_version,'cases',current_cases); end if;
  if expected_version is distinct from current_version then raise exception '다른 담당자가 조정 업무를 변경했습니다.' using errcode='40001'; end if;
  if jsonb_typeof(next_cases) is distinct from 'array' or jsonb_array_length(next_cases)>1000 or octet_length(next_cases::text)>1048576 then
    raise exception '등록 건수 또는 크기를 확인하세요.';
  end if;
  if (select count(distinct e->>'id') from jsonb_array_elements(next_cases) e)<>jsonb_array_length(next_cases) then
    raise exception '업무 번호가 중복되었습니다.';
  end if;
  for item in select value from jsonb_array_elements(next_cases) loop
    work:=item->'input';
    if jsonb_typeof(item->'id') is distinct from 'number' or coalesce(item->>'id','') !~ '^[1-9][0-9]{0,11}$' or
       coalesce(item->>'status','') not in ('미처리','조정 중') or nullif(item->>'title','') is null or length(item->>'title')>180 or
       jsonb_typeof(work) is distinct from 'object' or coalesce(work->>'kind','') not in ('absence','event') then
       raise exception '업무 형식을 확인하세요.';
    end if;
    -- Permit an unchanged historical registration when its roster or calendar has since changed.
    if exists(select 1 from jsonb_array_elements(current_cases) prev where prev->'id'=item->'id' and prev->'input'=work) then continue; end if;
    first_day:=(work->>'from')::date; last_day:=(work->>'to')::date;
    if first_day::text is distinct from work->>'from' or last_day::text is distinct from work->>'to' or
       first_day is null or last_day is null or first_day<make_date(sy,3,1) or last_day>=make_date(sy+1,3,1) or
       last_day-first_day not between 0 and 30 then raise exception '같은 학년도에서 1~31일을 선택하세요.'; end if;
    if work->>'kind'='absence' then
      if coalesce(work->>'reason','') not in ('출장','연가','병가','조퇴','기타') or
         jsonb_typeof(work->'teacherIds') is distinct from 'array' or jsonb_array_length(work->'teacherIds') not between 1 and 150 or
         jsonb_typeof(work->'periods') is distinct from 'array' or jsonb_array_length(work->'periods')>12 or
         exists(select 1 from jsonb_array_elements(work->'periods') p where jsonb_typeof(p)<>'number' or p::text !~ '^([1-9]|1[0-2])$') or
         (select count(distinct p) from jsonb_array_elements(work->'periods') p)<>jsonb_array_length(work->'periods') or
         (select count(distinct t) from jsonb_array_elements_text(work->'teacherIds') t)<>jsonb_array_length(work->'teacherIds') or
         exists(select 1 from jsonb_array_elements_text(work->'teacherIds') t where not exists(select 1 from public.staff_appointments a
             where a.workspace_id=target and a.academic_year_id=year_id and a.id::text=t)) then raise exception '부재 교원과 교시를 확인하세요.'; end if;
    elsif not exists(select 1 from generate_series(0,last_day-first_day) n
        join public.school_plan_publications pub on pub.id=private.daily_operation_calendar(target,year_id,first_day+n)
        cross join lateral jsonb_array_elements(pub.payload#>'{document,allocations}') a
        where a->>'date'=(first_day+n)::text and a->>'eventId'=work->>'eventId') then raise exception '공개 행사를 확인하세요.';
    end if;
  end loop;
  insert into private.daily_case_registries values(target,year_id,current_version+1,next_cases)
    on conflict(workspace_id,academic_year_id) do update set version=excluded.version,cases=excluded.cases;
  return jsonb_build_object('version',current_version+1,'cases',next_cases);
end $$;

create function public.daily_case_registry(target uuid,year_id uuid,expected_version integer default null,next_cases jsonb default null)
returns jsonb language sql security invoker set search_path='' as $$
  select private.daily_case_registry(target,year_id,expected_version,next_cases)
$$;
revoke all on function private.daily_case_registry(uuid,uuid,integer,jsonb),public.daily_case_registry(uuid,uuid,integer,jsonb) from public,anon;
grant execute on function private.daily_case_registry(uuid,uuid,integer,jsonb),public.daily_case_registry(uuid,uuid,integer,jsonb) to authenticated;

create function private.guard_dated_absences() returns trigger
language plpgsql security definer set search_path='' as $$
declare w uuid; y uuid; d date; pub uuid; cases jsonb; doc jsonb; snapshot jsonb; prev jsonb; following jsonb;
  slot record; lesson jsonb; rule jsonb; weekday integer;
begin
  if tg_op='DELETE' then w:=old.workspace_id; y:=old.academic_year_id; d:=old.day; pub:=old.publication_id;
  else w:=new.workspace_id; y:=new.academic_year_id; d:=new.day; pub:=new.publication_id; end if;
  perform pg_advisory_xact_lock(hashtextextended(y::text,7));
  select r.cases into cases from private.daily_case_registries r where r.workspace_id=w and r.academic_year_id=y;
  if exists(select 1 from jsonb_array_elements(cases) e where e#>>'{input,kind}'='absence' and
      d::text between e#>>'{input,from}' and e#>>'{input,to}') then
    select p.document into strict doc from public.timetable_publications p where p.workspace_id=w and p.academic_year_id=y and p.id=pub;
    snapshot:=private.daily_operation_snapshot(doc,d);
    prev:=case when tg_op='INSERT' then snapshot else old.overrides end;
    following:=case when tg_op='DELETE' then snapshot else new.overrides end;
    select p.payload#>array['document','days',d::text] into rule from public.school_plan_publications p
      where p.id=private.daily_operation_calendar(w,y,d);
    weekday:=case when rule->>'type'='swap' then (rule->>'weekday')::int else extract(dow from d)::int end;
    for slot in select distinct x->>'scope' as scope,x->>'scopeId' as scope_id,(x->>'period')::int as period
      from jsonb_array_elements(prev||following) x where not (prev @> jsonb_build_array(x) and following @> jsonb_build_array(x)) loop
      select x into lesson from jsonb_array_elements(following) x where x->>'scope'=slot.scope and x->>'scopeId'=slot.scope_id and (x->>'period')::int=slot.period;
      if lesson is null then
        select x into lesson from jsonb_array_elements(doc->'weekly') x where x->>'scope'=slot.scope and x->>'scopeId'=slot.scope_id
          and (x->>'period')::int=slot.period and (x->>'weekday')::int=weekday;
      end if;
      if lesson is null or lesson->>'action'='cancel' then continue; end if;
      if exists(select 1 from jsonb_array_elements(cases) e
          cross join lateral jsonb_array_elements(jsonb_build_array(jsonb_build_object('teacherId',lesson->'teacherId',
              'absence',lesson#>'{leadPolicy,absence}'))||coalesce(lesson->'additionalTeachers','[]')) t
          where e#>>'{input,kind}'='absence' and d::text between e#>>'{input,from}' and e#>>'{input,to}'
            and (e#>'{input,periods}'='[]'::jsonb or e#>'{input,periods}' @> to_jsonb(slot.period))
            and e#>'{input,teacherIds}' ? (t->>'teacherId') and coalesce(t->>'absence','replace')<>'continue') then
        raise exception '변경 후 수업이 등록된 교원 부재와 겹칩니다.';
      end if;
    end loop;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function private.guard_dated_absences() from public,anon,authenticated;
create trigger guard_dated_absences after insert or update or delete on public.timetable_operation_days
for each row execute function private.guard_dated_absences();
