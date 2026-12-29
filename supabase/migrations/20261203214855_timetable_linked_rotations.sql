-- Snapshot comparison and permutation validation use the same projection as confirmation.
create or replace function private.daily_operation_dated_entry(base_slot jsonb, pointer jsonb, replacement jsonb) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_object('date',pointer->'date','period',pointer->'period','scope',base_slot->'scope',
    'scopeId',base_slot->'scopeId','action','replace','subjectId',replacement->'subjectId',
    'teacherId',replacement->'teacherId','room',coalesce(replacement->'room','""'::jsonb))
    || jsonb_strip_nulls(jsonb_build_object('allocationId',replacement->'allocationId',
      'unitId',coalesce(replacement->'unitId',case when replacement ? 'allocationId' then replacement->'id' end),
      'blockIndex',replacement->'blockIndex','blockOffset',replacement->'blockOffset','blockLength',replacement->'blockLength',
      'syncKey',replacement->'syncKey','additionalTeachers',replacement->'additionalTeachers','leadPolicy',replacement->'leadPolicy'))
$$;
create function private.operation_weekday(w uuid,y uuid,d date) returns integer language sql stable set search_path='' as $$
  select coalesce((select (p.payload#>>array['document','days',d::text,'weekday'])::int
    from public.school_plan_publications p where p.id=private.daily_operation_calendar(w,y,d) and
    p.payload#>>array['document','days',d::text,'type']='swap'),extract(dow from d)::int)
$$;
create function private.operation_weekly_slot(doc jsonb,w uuid,y uuid,point jsonb,slot_scope text,scope_id text) returns jsonb
language sql stable set search_path='' as $$
  select x from jsonb_array_elements(doc->'weekly') x where x->>'scope'=slot_scope and x->>'scopeId'=scope_id
    and x->'period'=point->'period' and (x->>'weekday')::int=private.operation_weekday(w,y,(point->>'date')::date)
$$;
revoke all on function private.operation_weekday(uuid,uuid,date),private.operation_weekly_slot(jsonb,uuid,uuid,jsonb,text,text) from public,anon,authenticated;
create or replace function private.save_timetable_operation_days(target uuid,year_id uuid,publication uuid,expected_stamp text,days jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare sy integer; item jsonb; entry jsonb; d date; doc jsonb; effective_id uuid; base_rows jsonb; next_rows jsonb;
 before_all jsonb; after_all jsonb; swap_key text; old_pair jsonb; new_pair jsonb; point jsonb; origin jsonb; raw jsonb; destination jsonb; expected jsonb; current_doc jsonb; bell_rows jsonb; seoul_now timestamp := now() at time zone 'Asia/Seoul';
begin
 if auth.uid() is null or private.can_plan(target,'timetable') is not true then raise exception '수업 운영 수정 권한이 없습니다.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(year_id::text,2));
 perform pg_advisory_xact_lock(hashtextextended(year_id::text,7));
 select year into sy from public.academic_years where workspace_id=target and id=year_id;
 if sy is null then raise exception '학년도 연결을 확인하세요.'; end if;
 if expected_stamp is distinct from private.planning_source_stamp(target,year_id) then raise exception '학교 운영 자료가 변경되었습니다. 다시 조회해 주세요.'; end if;
 if jsonb_typeof(days) is distinct from 'array' or jsonb_array_length(days) not between 1 and 31 then raise exception '한 번에 최대 31일의 수업을 변경할 수 있습니다.'; end if;
 if (select count(distinct x->>'date') from jsonb_array_elements(days) x)<>jsonb_array_length(days) then raise exception '변경 날짜가 중복되었습니다.'; end if;
 select p.document into doc from public.timetable_publications p where p.workspace_id=target and p.academic_year_id=year_id and p.id=publication;
 if doc is null then raise exception '확정 시간표를 확인하세요.'; end if;
 select v->'document',coalesce(v->'document'->'overrides','[]'::jsonb) into current_doc,before_all
 from jsonb_array_elements(public.effective_timetables(target,year_id)) v
 where v->>'id'=publication::text limit 1;
 if before_all is null then raise exception '확정 시간표의 적용 기록을 확인하세요.'; end if;
 for item in select value from jsonb_array_elements(days) loop
   d:=(item->>'date')::date;
   if d is null or d<make_date(sy,3,1) or d>=make_date(sy+1,3,1) then raise exception '운영 날짜를 확인하세요.'; end if;
   select a.publication_id into effective_id from public.timetable_effective_versions a where a.workspace_id=target and a.academic_year_id=year_id and a.starts_on<=d order by a.starts_on desc limit 1;
   if effective_id is distinct from publication then raise exception '해당 날짜에 적용되는 기본 시간표가 변경되었습니다.'; end if;
   next_rows:=item->'overrides';
   if jsonb_typeof(next_rows) is distinct from 'array' or jsonb_array_length(next_rows)>2400 then raise exception '변경 기록 형식을 확인하세요.'; end if;
   if d<=seoul_now::date then
     -- Guard both adding a replacement and removing one to expose the underlying class.
     select coalesce((select b->'rows' from jsonb_array_elements(current_doc#>'{publishedResources,applications}') a
       join lateral jsonb_array_elements(current_doc#>'{publishedResources,bells}') b on b->>'id'=a->>'schedule_id'
       where d::text between a->>'starts_on' and a->>'ends_on'),current_doc#>'{timetableConfig,bell}') into bell_rows;
     for point in select x from jsonb_array_elements(private.daily_operation_snapshot(current_doc,d)||next_rows) x
       where not (private.daily_operation_snapshot(current_doc,d) @> jsonb_build_array(x) and next_rows @> jsonb_build_array(x)) loop
       if d<seoul_now::date or not exists(select 1 from jsonb_array_elements(bell_rows) b where b->>'type'='lesson' and
          b->'period'=point->'period' and (b->>'start')::time>seoul_now::time) then raise exception '이미 시작한 수업은 변경할 수 없습니다.'; end if;
     end loop;
   end if;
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
 -- The entire operation is one transaction. Validate the final projection,
 -- not each individual date, so a two-date swap is accepted atomically.
 select coalesce(v->'document'->'overrides','[]'::jsonb) into after_all
 from jsonb_array_elements(public.effective_timetables(target,year_id)) v
 where v->>'id'=publication::text limit 1;
 for swap_key in
   select distinct x->>'swapId' from jsonb_array_elements(before_all||after_all) x
   where jsonb_typeof(x->'swapId')='string' and x->>'swapId'<>''
 loop
   select coalesce(jsonb_agg(x order by x->>'date',x->>'scope',x->>'scopeId',(x->>'period')::int,x->>'id'),'[]') into old_pair
   from jsonb_array_elements(before_all) x where x->>'swapId'=swap_key;
   select coalesce(jsonb_agg(x order by x->>'date',x->>'scope',x->>'scopeId',(x->>'period')::int,x->>'id'),'[]') into new_pair
   from jsonb_array_elements(after_all) x where x->>'swapId'=swap_key;
   if old_pair=new_pair then continue; end if;
   if jsonb_array_length(old_pair)>0 and jsonb_array_length(new_pair)>0 then
     raise exception '연결된 수업 교환은 두 교시를 함께 해제한 후 다시 변경하세요.';
   end if;
   if jsonb_array_length(new_pair)=0 then continue; end if;
   if jsonb_array_length(new_pair) not in (2,3)
      or exists(select 1 from jsonb_array_elements(new_pair) x where x->>'scope' is distinct from 'class' or
        x->>'action' is distinct from 'replace' or x->'scopeId' is distinct from new_pair->0->'scopeId')
      or (select count(distinct (x->'date',x->'period')) from jsonb_array_elements(new_pair) x)<>jsonb_array_length(new_pair) then
     raise exception '같은 학급의 연결된 교시를 함께 저장하세요.';
   end if;
   for point in select value from jsonb_array_elements(new_pair) loop
     if jsonb_array_length(new_pair)=3 then
       select x into origin from jsonb_array_elements(new_pair) x where x->'date'=point->'fromDate' and x->'period'=point->'fromPeriod';
       if point->'cycleSize' is distinct from '3'::jsonb or origin is null or origin=point or
          (select count(*) from jsonb_array_elements(new_pair) x where x->'fromDate'=point->'fromDate' and x->'fromPeriod'=point->'fromPeriod')<>1
          then raise exception '세 교시가 하나로 연결된 연쇄 교환을 확인하세요.'; end if;
     else
       if point ?| array['cycleSize','fromDate','fromPeriod','fromLessonId'] then raise exception '연결된 세 교시를 함께 저장하세요.'; end if;
       select x into origin from jsonb_array_elements(new_pair) x where x<>point;
     end if;
     raw:=private.operation_weekly_slot(doc,target,year_id,origin,'class',point->>'scopeId');
     destination:=private.operation_weekly_slot(doc,target,year_id,point,'class',point->>'scopeId');
     if raw is null or destination is null or coalesce((raw->>'blockLength')::int,1)>1 or coalesce(raw->>'syncKey','')<>'' or
       (jsonb_array_length(new_pair)=3 and point->'fromLessonId' is distinct from raw->'id') then raise exception '교환 원본 수업과 묶음 조건을 확인하세요.'; end if;
     expected:=private.daily_operation_dated_entry(destination,point,raw);
     if point-array['id','note','swapId','fromLessonId','fromDate','fromPeriod','cycleSize']<>expected then raise exception '교환할 원본 수업 정보가 다릅니다.'; end if;
   end loop;
   if exists(select 1 from jsonb_array_elements(new_pair) x join jsonb_array_elements(before_all) y
     on x->>'date'=y->>'date' and x->>'scope'=y->>'scope' and x->>'scopeId'=y->>'scopeId' and x->>'period'=y->>'period') then
     raise exception '이미 변경된 수업은 기존 변경을 먼저 해제한 후 교환하세요.';
   end if;
 end loop;
end $$;

create or replace function public.save_timetable_operation_days(target uuid,year_id uuid,publication uuid,expected_stamp text,days jsonb) returns void
language plpgsql security invoker set search_path='' as $$
begin
  if jsonb_typeof(days) is distinct from 'array' or jsonb_array_length(days) not between 1 and 3 then raise exception '직접 변경은 최대 세 날짜를 선택하세요.'; end if;
  perform private.save_timetable_operation_days(target,year_id,publication,expected_stamp,days);
end $$;
create or replace function private.commit_daily_operation_batch(target uuid,year_id uuid,batch_id uuid,version_no integer,publication uuid,
  expected_stamp text,after_days jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare saved private.daily_operation_drafts; doc jsonb; steps jsonb; step jsonb; slot_a jsonb; slot_b jsonb;
  expected jsonb:='[]'; actual jsonb:='[]'; previous jsonb:='[]'; normalized_after jsonb:='[]';
  day_record jsonb; d date; old_rows jsonb; new_rows jsonb; entry jsonb; pair_entries jsonb;
  expected_a jsonb; expected_b jsonb; group_id text; teacher_ids uuid[]:='{}'; v_count integer; active_publication jsonb; calendar_id uuid; points jsonb; pointer jsonb; raw jsonb; dest jsonb; expected_cycle jsonb; cover_slot jsonb; replaced text; i integer;
begin
  if auth.uid() is null or private.can_plan(target,'timetable') is not true then raise exception '수업 운영 수정 권한이 없습니다.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(year_id::text,2));
  perform pg_advisory_xact_lock(hashtextextended(year_id::text,7));
  perform pg_advisory_xact_lock(hashtextextended(year_id::text,51));
  if expected_stamp is null or expected_stamp is distinct from private.planning_source_stamp(target,year_id) then
    raise exception '학교 운영 자료가 변경되었습니다. 다시 조회해 주세요.' using errcode='40001';
  end if;
  select * into saved from private.daily_operation_drafts
    where workspace_id=target and academic_year_id=year_id and id=batch_id and version=version_no;
  if saved.id is null or exists(select 1 from private.daily_operation_batches b where b.workspace_id=target and b.academic_year_id=year_id and b.id=batch_id)
  then raise exception '저장 버전이 달라졌거나 이미 확정한 조정안입니다.' using errcode='40001'; end if;
  select item into active_publication from jsonb_array_elements(public.effective_timetables(target,year_id)) item where item->>'id'=publication::text;
  doc:=active_publication->'document';
  calendar_id:=nullif((saved.payload->>'sourceStamp')::jsonb->>2,'')::uuid;
  if doc is null or calendar_id is null or (saved.payload->>'sourceStamp')::jsonb->>0 is distinct from publication::text
    or (saved.payload->>'sourceStamp')::jsonb->>1 is distinct from active_publication->>'operation_stamp'
    then raise exception '확정 시간표가 변경되었습니다.' using errcode='40001'; end if;
  if jsonb_typeof(after_days) is distinct from 'array' or jsonb_array_length(after_days) not between 1 and 31
    then raise exception '변경 날짜는 1~31일이어야 합니다.'; end if;
  if (select count(distinct x->>'date') from jsonb_array_elements(after_days) x)<>jsonb_array_length(after_days)
    then raise exception '변경 날짜가 중복되었습니다.'; end if;
  for day_record in select value from jsonb_array_elements(after_days) loop
    d:=(day_record->>'date')::date;
    if d is null or d<(now() at time zone 'Asia/Seoul')::date then raise exception '이미 지나간 날짜는 확정할 수 없습니다.'; end if;
    if private.daily_operation_calendar(target,year_id,d) is distinct from calendar_id then
      raise exception '적용 학사일정이 바뀌었습니다.' using errcode='40001'; end if;
    old_rows:=private.daily_operation_snapshot(doc,d);
    new_rows:=private.daily_operation_sorted(day_record->'overrides');
    if old_rows=new_rows or exists(select 1 from jsonb_array_elements(old_rows) x where not (new_rows @> jsonb_build_array(x)))
      then raise exception '기존 운영 변경을 덮어쓰는 조정안은 확정할 수 없습니다.'; end if;
    previous:=previous||jsonb_build_array(jsonb_build_object('date',d,'overrides',old_rows));
    normalized_after:=normalized_after||jsonb_build_array(jsonb_build_object('date',d,'overrides',new_rows));
    select actual||coalesce(jsonb_agg(x),'[]'::jsonb) into actual
      from jsonb_array_elements(new_rows) x where not (old_rows @> jsonb_build_array(x));
  end loop;
  steps:=saved.payload->'steps';
  v_count:=(saved.payload->>'cursor')::int;
  if v_count not between 1 and 60 or v_count>jsonb_array_length(steps) then raise exception '확정할 조정 내역이 없습니다.'; end if;
  for step in select value from jsonb_array_elements(steps) with ordinality as t(value,n) where n<=v_count loop
    select x into slot_a from jsonb_array_elements(doc->'weekly') x where x->>'id'=step->'source'->>'id' and x->'period'=step->'source'->'period';
    if slot_a is null then raise exception '원본 수업을 확인할 수 없습니다.'; end if;
    teacher_ids:=array_append(teacher_ids,(slot_a->>'teacherId')::uuid);
    if private.operation_weekly_slot(doc,target,year_id,step->'source',slot_a->>'scope',slot_a->>'scopeId') is distinct from slot_a then raise exception '원본 수업의 날짜가 변경되었습니다.'; end if;
    if step->>'kind'='cover' then
      replaced:=coalesce(step->>'replacesTeacherId',slot_a->>'teacherId');
      if step->>'teacherId'=slot_a->>'teacherId' or exists(select 1 from jsonb_array_elements(slot_a->'additionalTeachers') t where t->>'teacherId'=step->>'teacherId')
        then raise exception '다른 보결 교원을 선택하세요.'; end if;
      if replaced=slot_a->>'teacherId' then cover_slot:=slot_a||jsonb_build_object('teacherId',step->'teacherId');
      elsif exists(select 1 from jsonb_array_elements(slot_a->'additionalTeachers') t where t->>'teacherId'=replaced) then
        select jsonb_set(slot_a,'{additionalTeachers}',jsonb_agg(case when t->>'teacherId'=replaced then t||jsonb_build_object('teacherId',step->'teacherId') else t end order by n))
          into cover_slot from jsonb_array_elements(slot_a->'additionalTeachers') with ordinality a(t,n);
      else raise exception '보결할 참여 교원을 확인하세요.'; end if;
      teacher_ids:=array_append(array_append(teacher_ids,replaced::uuid),(step->>'teacherId')::uuid);
      expected_a:=private.daily_operation_dated_entry(slot_a,step->'source',cover_slot);
      if not exists(select 1 from jsonb_array_elements(actual) x where
        x-array['id','note','swapId']=expected_a and x->>'note'='보결' and coalesce(x->>'swapId','')='') then raise exception '보결 내용이 저장한 조정안과 다릅니다.'; end if;
      expected:=expected||jsonb_build_array(expected_a);
    elsif step->>'kind'='swap' then
      select x into slot_b from jsonb_array_elements(doc->'weekly') x where x->>'id'=step->'target'->>'id' and x->'period'=step->'target'->'period';
      if slot_b is null or slot_a->>'scope'<>'class' or slot_b->>'scope'<>'class' or slot_a->'scopeId'<>slot_b->'scopeId'
        then raise exception '같은 학급의 두 수업을 확인하세요.'; end if;
      teacher_ids:=array_append(teacher_ids,(slot_b->>'teacherId')::uuid);
      expected_a:=private.daily_operation_dated_entry(slot_a,step->'source',slot_b);
      expected_b:=private.daily_operation_dated_entry(slot_b,step->'target',slot_a);
      select x->>'swapId' into group_id from jsonb_array_elements(actual) x where x-array['id','note','swapId']=expected_a;
      select jsonb_agg(x-array['id','note','swapId']) into pair_entries from jsonb_array_elements(actual) x where x->>'swapId'=group_id and x->>'note'='수업 교환';
      if coalesce(group_id,'')='' or expected_a=expected_b or
        private.daily_operation_sorted(coalesce(pair_entries,'[]'::jsonb))<>private.daily_operation_sorted(jsonb_build_array(expected_a,expected_b))
      then raise exception '연결된 두 교환을 모두 확정해야 합니다.'; end if;
      expected:=expected||jsonb_build_array(expected_a,expected_b);
    elsif step->>'kind'='cycle' then
      points:=jsonb_build_array(step->'source',step->'target',step->'third');
      expected_cycle:='[]'; group_id:=null;
      for i in 0..2 loop
        pointer:=points->i;
        raw:=private.operation_weekly_slot(doc,target,year_id,pointer,'class',slot_a->>'scopeId');
        dest:=points->((i+1)%3);
        if raw is null or raw->'id' is distinct from pointer->'id' then raise exception '연쇄 교환 원본을 확인하세요.'; end if;
        teacher_ids:=array_append(teacher_ids,(raw->>'teacherId')::uuid);
        expected_a:=private.daily_operation_dated_entry(slot_a,dest,raw)||jsonb_build_object(
          'cycleSize',3,'fromDate',pointer->'date','fromPeriod',pointer->'period','fromLessonId',pointer->'id');
        expected_cycle:=expected_cycle||jsonb_build_array(expected_a);
        if i=0 then select x->>'swapId' into group_id from jsonb_array_elements(actual) x where x-array['id','note','swapId']=expected_a; end if;
      end loop;
      select jsonb_agg(x-array['id','note','swapId']) into pair_entries from jsonb_array_elements(actual) x
        where x->>'swapId'=group_id and x->>'note'='연쇄 교환';
      if coalesce(group_id,'')='' or private.daily_operation_sorted(coalesce(pair_entries,'[]'))<>private.daily_operation_sorted(expected_cycle)
        then raise exception '연결된 세 교환을 모두 확정해야 합니다.'; end if;
      expected:=expected||expected_cycle;
    else raise exception '지원하지 않는 조정 형식입니다.'; end if;
  end loop;
  if private.daily_operation_sorted(expected) <> (select private.daily_operation_sorted(jsonb_agg(x-array['id','note','swapId'])) from jsonb_array_elements(actual) x)
     or (select count(distinct x->>'id') from jsonb_array_elements(actual) x)<>jsonb_array_length(actual)
  then raise exception '변경 내용이 저장한 조정안과 다릅니다.'; end if;
  perform private.save_timetable_operation_days(target,year_id,publication,expected_stamp,normalized_after);
  insert into private.daily_operation_batches(workspace_id,academic_year_id,id,draft_version,publication_id,calendar_id,days_before,days_after,teacher_ids,confirmed_by)
    values(target,year_id,batch_id,version_no,publication,calendar_id,previous,normalized_after,teacher_ids,auth.uid());
  perform private.daily_operation_notify(target,year_id,batch_id,1,teacher_ids);
end;
$$;

create or replace function private.restore_daily_operation_batch(target uuid,year_id uuid,batch_id uuid,expected_stamp text) returns void
language plpgsql security definer set search_path='' as $$
declare saved private.daily_operation_batches; doc jsonb; day_record jsonb; d date;
begin
  if auth.uid() is null or private.can_plan(target,'timetable') is not true then raise exception '수업 운영 수정 권한이 없습니다.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(year_id::text,2));
  perform pg_advisory_xact_lock(hashtextextended(year_id::text,7));
  perform pg_advisory_xact_lock(hashtextextended(year_id::text,51));
  if expected_stamp is null or expected_stamp is distinct from private.planning_source_stamp(target,year_id) then
    raise exception '학교 운영 자료가 변경되었습니다. 다시 조회해 주세요.' using errcode='40001';
  end if;
  select * into saved from private.daily_operation_batches where workspace_id=target and academic_year_id=year_id and id=batch_id;
  if saved.id is null or saved.restored_at is not null then raise exception '복원 가능한 이력이 없습니다.'; end if;
  select item->'document' into doc from jsonb_array_elements(public.effective_timetables(target,year_id)) item where item->>'id'=saved.publication_id::text;
  if doc is null then raise exception '확정 시간표가 변경되었습니다.'; end if;
  for day_record in select value from jsonb_array_elements(saved.days_after) loop
    d:=(day_record->>'date')::date;
    if d<=(now() at time zone 'Asia/Seoul')::date then raise exception '오늘이거나 지난 날짜가 포함된 조정안은 일괄 복원할 수 없습니다.'; end if;
    if private.daily_operation_calendar(target,year_id,d) is distinct from saved.calendar_id then
      raise exception '확정 후 적용 학사일정이 바뀌어 복원하지 않았습니다.' using errcode='40001'; end if;
    if private.daily_operation_snapshot(doc,d) is distinct from day_record->'overrides'
      then raise exception '확정 후 다른 변경이 생겨 복원하지 않았습니다.' using errcode='40001'; end if;
  end loop;
  perform private.save_timetable_operation_days(target,year_id,saved.publication_id,expected_stamp,saved.days_before);
  update private.daily_operation_batches set restored_at=now(),restored_by=auth.uid()
    where workspace_id=target and academic_year_id=year_id and id=batch_id;
  perform private.daily_operation_notify(target,year_id,batch_id,2,saved.teacher_ids);
end;
$$;

