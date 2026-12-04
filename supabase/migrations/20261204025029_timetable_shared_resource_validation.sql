-- Used by both publication and changed-day validation. Each row describes one lesson at one period.
create function private.timetable_resource_issues(w uuid,y uuid,doc jsonb,slots jsonb)
returns table(lesson jsonb,issue text) language sql stable set search_path='' as $$
  with rows as materialized (
    select r,n,r->>'scopeId' as audience,r->>'weekday' as weekday,r->>'period' as period
    from jsonb_array_elements(slots) with ordinality a(r,n)
  ), audience as materialized (
    select s.*,c.id as class_id,case when s.r->>'scope'='group' then doc#>array['groupSplits',s.audience] end as split
    from rows s cross join lateral (
      select s.audience as id where s.r->>'scope'='class'
      union all select t from jsonb_array_elements(doc->'groups') g cross join lateral jsonb_array_elements_text(g->'classIds') t
        where s.r->>'scope'='group' and g->>'id'=s.audience) c
  ), staff as materialized (
    select s.*,person,coalesce(a.id::text,person->>'teacherId') as staff_id,a.status,
      coalesce((person->>'occupies')::boolean,true) as occupies
    from rows s cross join lateral jsonb_array_elements(jsonb_build_array(coalesce(s.r->'leadPolicy','{}')||jsonb_build_object('teacherId',s.r->'teacherId'))||
      coalesce(s.r->'additionalTeachers','[]')) person
    left join lateral (select t.id,t.status from public.staff_appointments t where t.workspace_id=w and t.academic_year_id=y
        and (t.id::text=person->>'teacherId' or t.user_id::text=person->>'teacherId') order by (t.id::text=person->>'teacherId') desc limit 1) a on true
  ), teachers as (
    select *,count(*) filter(where occupies) over(partition by weekday,period,staff_id) as simultaneous,
      count(*) over(partition by n,staff_id) as uses from staff
  ), rooms as (
    select s.*,count(*) over(partition by weekday,period,r->>'room') as uses_room from rows s where coalesce(r->>'room','')<>''
  ), blocks as (
    select r,weekday,period::int-coalesce((r->>'blockOffset')::int,0) as start,
      count(*) over(partition by r->'allocationId',r->'blockIndex') as length
    from rows where r ? 'allocationId' and r ? 'blockIndex'
  )
  select a.r,'학급 또는 학생군 중복' from audience a where exists(select 1 from audience b where b.n<>a.n
    and b.weekday=a.weekday and b.period=a.period and b.class_id=a.class_id and not coalesce(
      a.r->>'scope'='group' and b.r->>'scope'='group' and a.audience<>b.audience and (a.split->>'exclusive')::boolean
      and (b.split->>'exclusive')::boolean and nullif(a.split->>'bundleId','')=b.split->>'bundleId',false))
  union all select r,'교원 중복·미등록·상태 또는 불가 시간' from teachers t where uses>1 or occupies and simultaneous>1 or
    not exists(select 1 from jsonb_array_elements(doc->'teachers') x where x->'id'=person->'teacherId') or
    status not in ('재직','배치 예정') or occupies and exists(select 1 from jsonb_array_elements(doc#>'{timetableConfig,unavailable}') u
      where (u->>'teacherId'=staff_id or u->'teacherId'=person->'teacherId' or exists(select 1 from public.staff_appointments ua where ua.workspace_id=w and ua.academic_year_id=y and ua.id::text=staff_id and ua.user_id::text=u->>'teacherId')) and u->>'weekday'=weekday and u->>'period'=period)
  union all select r,'공간 수용량 초과' from rooms
    where uses_room>coalesce((doc#>>array['timetableConfig','roomCapacities',r->>'room'])::int,1)
  union all select a.r,'학년별 운영 교시 밖' from audience a join lateral jsonb_array_elements(doc->'classes') cls on cls->>'id'=a.class_id
    join lateral jsonb_array_elements(doc#>'{timetableConfig,gradePeriods}') grade_range on grade_range->'grade'=cls->'grade' and grade_range->>'weekday'=a.weekday
    where a.period::int not between (grade_range->>'start')::int and (grade_range->>'end')::int
  union all select b.r,'연속·동시 수업 묶음의 배치를 확인하세요.' from blocks b
    where ((b.r->>'blockLength')::int>1 and (b.length<>(b.r->>'blockLength')::int
      or coalesce((b.r->>'blockOffset')::int,-1) not between 0 and (b.r->>'blockLength')::int-1
      or exists(select 1 from blocks peer where peer.r->'allocationId'=b.r->'allocationId' and peer.r->'blockIndex'=b.r->'blockIndex'
        and (peer.weekday<>b.weekday or peer.start<>b.start or (peer.r->'blockOffset'=b.r->'blockOffset' and peer.r->'id'<>b.r->'id')))))
    or (nullif(b.r->>'syncKey','') is not null and exists(select 1 from blocks peer where peer.r->'syncKey'=b.r->'syncKey'
      and peer.r->'blockIndex'=b.r->'blockIndex' and (peer.weekday<>b.weekday or peer.start<>b.start)))
$$;
revoke all on function private.timetable_resource_issues(uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
create or replace function private.check_timetable_publication(target uuid, year_id uuid, doc jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare slot jsonb; ids text[]; key text; occupied text[]:='{}'; teacher text; room text;
  changed_date text; effective_day integer; changed_slots jsonb; change_keys text[]; bell jsonb; last_end text;
begin
  if jsonb_typeof(doc->'weekly') is distinct from 'array' or jsonb_typeof(doc->'classes') is distinct from 'array'
    or jsonb_typeof(doc->'subjects') is distinct from 'array' or jsonb_typeof(doc->'teachers') is distinct from 'array'
    or jsonb_typeof(doc->'groups') is distinct from 'array' or jsonb_typeof(doc->'overrides') is distinct from 'array'
    or jsonb_typeof(doc->'dayRules') is distinct from 'array' or jsonb_typeof(doc->'timetableConfig'->'bell') is distinct from 'array' then
    raise exception '시간표와 학교 일과표 형식을 확인하세요.';
  end if;
  change_keys:='{}';
  for bell in select value from jsonb_array_elements(doc->'timetableConfig'->'bell') where value->>'type'='lesson' order by value->>'start' loop
    if coalesce(bell->>'period','') !~ '^([1-9]|1[0-2])$'
      or coalesce(bell->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or coalesce(bell->>'end','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or bell->>'start'>=bell->>'end' or bell->>'start'<last_end or bell->>'period'=any(change_keys) then
      raise exception '학교 일과표의 교시·시각 중복을 확인하세요.';
    end if;
    last_end:=bell->>'end';change_keys:=array_append(change_keys,bell->>'period');
  end loop;
  for slot in select value from jsonb_array_elements(doc->'weekly') loop
    if coalesce(slot->>'weekday','') !~ '^[1-5]$' or coalesce(slot->>'period','') !~ '^([1-9]|1[0-2])$'
      or coalesce(slot->>'scope','') not in ('class','group') then raise exception '요일·교시·학급 범위를 확인하세요.'; end if;
    teacher:=coalesce(slot->>'teacherId',''); room:=coalesce(slot->>'room','');
    if teacher='' or not exists(select 1 from jsonb_array_elements(doc->'teachers') x where x->>'id'=teacher)
      or not exists(select 1 from jsonb_array_elements(doc->'subjects') x where x->>'id'=slot->>'subjectId') then
      raise exception '과목과 담당 교사를 연결하세요.';
    end if;
    if slot->>'scope'='class' then ids:=array[slot->>'scopeId']; else
      select array_agg(x.value) into ids from jsonb_array_elements(doc->'groups') g,
        lateral jsonb_array_elements_text(g->'classIds') x where g->>'id'=slot->>'scopeId';
    end if;
    if coalesce(cardinality(ids),0)=0 or exists(select 1 from unnest(ids) id where not exists(select 1 from jsonb_array_elements(doc->'classes') c where c->>'id'=id)) then
      raise exception '시간표 학급 연결을 확인하세요.';
    end if;
    if not exists(select 1 from jsonb_array_elements(doc->'timetableConfig'->'bell') b
      where b->>'type'='lesson' and b->>'period'=slot->>'period'
      and b->>'start' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and b->>'end' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and b->>'start'<b->>'end') then raise exception '교시의 시작·종료 시각을 확인하세요.'; end if;
    if exists(select 1 from public.staff_appointments t where t.workspace_id=target and t.academic_year_id=year_id
      and (t.id::text=teacher or t.user_id::text=teacher) and t.status not in ('재직','배치 예정')) then
      raise exception '비재직 교원의 수업 배정을 검토하세요.';
    end if;
  end loop;
  select r.issue into key from private.timetable_resource_issues(target,year_id,doc,doc->'weekly') r limit 1;
  if key is not null then raise exception '%',key; end if;
  -- Validate the effective schedule on every changed date, including collisions
  -- between replacements and recurring lessons. Recursion is one level only.
  change_keys:='{}';
  for slot in select value from jsonb_array_elements(doc->'overrides') loop
    if coalesce(slot->>'date','') !~ '^\d{4}-\d{2}-\d{2}$'
      or coalesce(slot->>'action','') not in ('cancel','replace')
      or coalesce(slot->>'scope','') not in ('class','group')
      or coalesce(slot->>'period','') !~ '^([1-9]|1[0-2])$'
      or coalesce(slot->>'scopeId','')='' then raise exception '날짜별 수업 변경 형식을 확인하세요.'; end if;
    if (slot->>'date')::date<make_date((doc->>'year')::integer,3,1)
      or (slot->>'date')::date>=make_date((doc->>'year')::integer+1,3,1) then raise exception '변경 날짜는 편성 학년도 안이어야 합니다.'; end if;
    key:=concat_ws(':',slot->>'date',slot->>'scope',slot->>'scopeId',slot->>'period');
    if key=any(change_keys) then raise exception '같은 날짜 수업의 변경 사항이 중복되었습니다.'; end if;
    change_keys:=array_append(change_keys,key);
    if slot->>'scope'='class' and not exists(select 1 from jsonb_array_elements(doc->'classes') c where c->>'id'=slot->>'scopeId')
      or slot->>'scope'='group' and not exists(select 1 from jsonb_array_elements(doc->'groups') g where g->>'id'=slot->>'scopeId') then
      raise exception '변경할 수업의 학급 연결을 확인하세요.';
    end if;
  end loop;
  for changed_date in select distinct value->>'date' from jsonb_array_elements(doc->'overrides') loop
    select nullif((value->>'weekdayOverride')::integer,0) into effective_day from jsonb_array_elements(doc->'dayRules') where value->>'date'=changed_date limit 1;
    effective_day:=coalesce(effective_day,extract(isodow from changed_date::date)::integer);
    if effective_day not between 1 and 5 then raise exception '변경 날짜의 운영 요일을 확인하세요.'; end if;
    select coalesce(jsonb_agg(s),'[]'::jsonb) into changed_slots from jsonb_array_elements(doc->'weekly') s
      where (s->>'weekday')::integer=effective_day and not exists(select 1 from jsonb_array_elements(doc->'overrides') o
        where o->>'date'=changed_date and o->>'scope'=s->>'scope' and o->>'scopeId'=s->>'scopeId' and o->>'period'=s->>'period');
    select changed_slots||coalesce(jsonb_agg(o||jsonb_build_object('weekday',effective_day)),'[]'::jsonb) into changed_slots
      from jsonb_array_elements(doc->'overrides') o where o->>'date'=changed_date and o->>'action'='replace';
    perform private.check_timetable_publication(target,year_id,doc||jsonb_build_object('weekly',changed_slots,'overrides','[]'::jsonb));
  end loop;
end $$;

-- Resolve dates from the calendar version applicable to the school on that date.
create function private.timetable_day_type(plan jsonb, d date) returns text language sql stable set search_path='' as $$
  select coalesce(plan#>>array['days',d::text,'type'],case
    when nullif(plan#>>array['holidays',d::text],'') is not null or to_char(d,'MM-DD')='03-01' then 'holiday'
    when exists(select 1 from jsonb_array_elements(plan->'vacations') v where d between (v->>'start')::date and (v->>'end')::date) then 'vacation'
    when extract(isodow from d)>5 then 'weekend' else 'instructional' end)
$$;
revoke all on function private.timetable_day_type(jsonb,date) from public,anon,authenticated;

create function private.timetable_calendar_issue(payload jsonb,doc jsonb,d date,slot jsonb) returns text
language plpgsql stable set search_path='' as $$
declare plan jsonb:=payload->'document'; rule jsonb:=plan#>array['days',d::text]; term int; day_no int;
  periods jsonb; bell jsonb; application jsonb; area text; grade text; audience jsonb; cls jsonb; cnt int; p int:=(slot->>'period')::int;
  first_start date; second_end date; summer_start date; summer_end date; second_start date; subject_kind text;
begin
  if plan is null or not coalesce((rule->>'enabled')::boolean,true) or private.timetable_day_type(plan,d) not in ('instructional','swap')
    then return '학사일정의 운영일을 확인하세요.';end if;
  select min((t->>'start_date')::date) filter(where t->>'number'='1'),max((t->>'end_date')::date) filter(where t->>'number'='2'),
    max((t->>'number')::int) filter(where d between (t->>'start_date')::date and (t->>'end_date')::date)
    into first_start,second_end,term from jsonb_array_elements(payload->'semesters') t;
  -- Apply the published summer break in the same order as effectiveAcademicTerms.
  select min(s),max(e) into summer_start,summer_end from (
    select (v->>'start')::date s,(v->>'end')::date e from jsonb_array_elements(plan->'vacations') v where v->>'name' ~ '여름|하계'
    union all select k::date,k::date from jsonb_each(plan->'days') dates(k,v)
      where (v->>'enabled')::boolean and v->>'type'='vacation' and v->>'name' ~ '여름|하계') summer;
  if first_start < summer_start and second_end is not null then
    select min(i::date) into second_start from generate_series((summer_end+1)::timestamp,second_end::timestamp,'1 day') i
      where private.timetable_day_type(plan,i::date) in ('instructional','swap') and coalesce((plan#>>array['days',i::date::text,'enabled'])::boolean,true);
    if second_start is not null then term:=case when d>=first_start and d<summer_start then 1 when d between second_start and second_end then 2 end; end if;
  end if;
  if term is null then return '공개 학기의 운영일을 확인하세요.';end if;
  day_no:=case when rule->>'type'='swap' then (rule->>'weekday')::int else extract(dow from d)::int end;
  select count(*),jsonb_agg(a)->0 into cnt,application from jsonb_array_elements(doc#>'{publishedResources,applications}') a
    where d between (a->>'starts_on')::date and (a->>'ends_on')::date;
  if cnt>1 then return '특별 시정표 적용 충돌';end if;
  if application is null then bell:=doc#>'{timetableConfig,bell}';
  else select b->'rows' into bell from jsonb_array_elements(doc#>'{publishedResources,bells}') b where b->'id'=application->'schedule_id'; end if;
  if not exists(select 1 from jsonb_array_elements(bell) b where b->>'type'='lesson' and b->'period'=slot->'period'
      and b->>'start'<b->>'end') then return '해당 교시의 수업 시각을 확인하세요.';end if;
  select s->>'kind' into subject_kind from jsonb_array_elements(doc->'subjects') s where s->'id'=slot->'subjectId';
  if slot->>'scope'='class' then audience:=jsonb_build_array(slot->'scopeId');
  else select g->'classIds' into audience from jsonb_array_elements(doc->'groups') g where g->'id'=slot->'scopeId';end if;
  if jsonb_array_length(coalesce(audience,'[]'))=0 then return '학급 연결을 확인하세요.';end if;
  for cls in select value from jsonb_array_elements(audience) loop
    select c->>'grade' into grade from jsonb_array_elements(case when jsonb_array_length(coalesce(payload->'classes','[]'))>0 then payload->'classes' else doc->'classes' end) c where c->'id'=cls;
    select coalesce(rule#>array['gradePeriods',grade],case when rule ? 'start' and rule ? 'end' then rule end,
      (select r from jsonb_array_elements(plan->'timetable') r where r->>'grade'=grade and (r->>'weekday')::int=day_no limit 1)) into periods;
    if grade is null or periods is null or p not between (periods->>'start')::int and (periods->>'end')::int then return '학년별 운영 교시 밖';end if;
    with applicable as (select a from jsonb_array_elements(plan->'allocations') a where a->>'date'=d::text and
      p between (a->>'start')::int and (a->>'end')::int and a#>>array['areas',grade]<>'없음'),
    events as (select a#>>array['areas',grade] as activity from applicable where a->'classId'=cls or
      (nullif(a->>'classId','') is null and not exists(select 1 from applicable specific where specific.a->'classId'=cls and specific.a->'eventId'=a->'eventId'))),
    activities as (select activity from events union all select r->>'area' from jsonb_array_elements(plan->'recurring') r
      where not exists(select 1 from events) and r->>'grade'=grade and (r->>'semester')::int=term and (r->>'weekday')::int=day_no and
      p between (r->>'start')::int and (r->>'end')::int and not coalesce(r->'exclude' ? d::text,false) and r->>'area'<>'없음')
    select count(*),min(activity) into cnt,area from activities;
    if cnt>1 or (cnt=1 and not coalesce(case area when '교과' then true when '자율' then subject_kind='creative_self'
      when '자율·자치' then subject_kind='creative_self' when '동아리' then subject_kind in ('creative_club','sports')
      when '진로' then subject_kind='creative_career' when '봉사' then subject_kind='creative_volunteer'
      when '학교자율시간' then subject_kind='autonomous' else false end,false)) then return '행사·활동 교시를 확인하세요.';end if;
  end loop;
  return null;
end $$;
revoke all on function private.timetable_calendar_issue(jsonb,jsonb,date,jsonb) from public,anon,authenticated;
create function private.guard_daily_timetable_resources() returns trigger language plpgsql security definer set search_path='' as $$
declare w uuid;y uuid;pub uuid;d date;weekday int;doc jsonb;orig jsonb;before_rows jsonb;after_rows jsonb;result jsonb;problem text;calendar_payload jsonb;slot jsonb;
begin
  if tg_op='DELETE' then w:=old.workspace_id;y:=old.academic_year_id;pub:=old.publication_id;d:=old.day;
  else w:=new.workspace_id;y:=new.academic_year_id;pub:=new.publication_id;d:=new.day;end if;
  select p.document into doc from public.timetable_publications p where p.workspace_id=w and p.academic_year_id=y and p.id=pub;
  if doc is null then return null;end if;
  orig:=private.daily_operation_snapshot(doc,d);
  doc:=doc||jsonb_build_object('publishedResources',coalesce(doc->'publishedResources','{}')||private.applied_timetable_bells(w,y));
  before_rows:=case when tg_op='INSERT' then orig else old.overrides end;
  after_rows:=case when tg_op='DELETE' then orig else new.overrides end;
  weekday:=private.operation_weekday(w,y,d);
  if exists(select 1 from jsonb_array_elements(after_rows) x join lateral jsonb_array_elements(doc->'weekly') s on
    s->>'weekday'=weekday::text and s->'scope'=x->'scope' and s->'scopeId'=x->'scopeId' and s->'period'=x->'period'
    where not before_rows @> jsonb_build_array(x) and ((s->>'blockLength')::int>1 or nullif(s->>'syncKey','') is not null)
      and (x->>'action'<>'replace' or exists(select 1 from unnest(array['allocationId','blockIndex','blockOffset','blockLength','syncKey']) k
        where s->k is distinct from x->k))) then raise exception '연속·동시 수업 묶음의 관계를 확인하세요.';end if;
  select coalesce(jsonb_agg(x),'[]') into result from (
    select s as x from jsonb_array_elements(doc->'weekly') s where (s->>'weekday')::int=weekday and
      not exists(select 1 from jsonb_array_elements(after_rows) o where o->'scope'=s->'scope' and o->'scopeId'=s->'scopeId' and o->'period'=s->'period')
    union all select o||jsonb_build_object('weekday',weekday) from jsonb_array_elements(after_rows) o where o->>'action'='replace') placed;
  select r.issue into problem from private.timetable_resource_issues(w,y,doc,result) r where exists(
    select 1 from jsonb_array_elements(before_rows||after_rows) x where not (before_rows @> jsonb_build_array(x) and after_rows @> jsonb_build_array(x))
      and x->'scope'=r.lesson->'scope' and x->'scopeId'=r.lesson->'scopeId' and x->'period'=r.lesson->'period') limit 1;
  if problem is not null then raise exception '%',problem;end if;
  select p.payload into calendar_payload from public.school_plan_publications p where p.id=private.daily_operation_calendar(w,y,d);
  for slot in select r from jsonb_array_elements(result) r where exists(
    select 1 from jsonb_array_elements(before_rows||after_rows) x where not (before_rows @> jsonb_build_array(x) and after_rows @> jsonb_build_array(x))
    and x->'scope'=r->'scope' and x->'scopeId'=r->'scopeId' and x->'period'=r->'period') loop
    problem:=private.timetable_calendar_issue(calendar_payload,doc,d,slot);
    if problem is not null then raise exception '%',problem;end if;
  end loop;
  return null;
end $$;
revoke all on function private.guard_daily_timetable_resources() from public,anon,authenticated;
create trigger guard_daily_timetable_resources after insert or update or delete on public.timetable_operation_days
for each row execute function private.guard_daily_timetable_resources();


create function private.guard_daily_edit_identity() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from jsonb_array_elements(new.days_after) d cross join lateral jsonb_array_elements(d->'overrides') x
    where x ? 'dailyChangeId' and not exists(select 1 from jsonb_array_elements(new.days_before) b where b->'date'=d->'date' and b->'overrides' @> jsonb_build_array(x))
    and exists(select 1 from private.daily_operation_batches earlier cross join lateral jsonb_array_elements(earlier.days_after) prev
      cross join lateral jsonb_array_elements(prev->'overrides') old_row where earlier.workspace_id=new.workspace_id and
      earlier.academic_year_id=new.academic_year_id and earlier.publication_id=new.publication_id and old_row->'dailyChangeId'=x->'dailyChangeId'))
    then raise exception '이미 사용한 수업 변경 식별자입니다. 조정안을 사본으로 저장하세요.';end if;
  return new;
end $$;
revoke all on function private.guard_daily_edit_identity() from public,anon,authenticated;
create trigger guard_daily_edit_identity before insert on private.daily_operation_batches
for each row execute function private.guard_daily_edit_identity();
