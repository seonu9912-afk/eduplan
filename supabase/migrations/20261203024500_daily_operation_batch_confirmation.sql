create table private.daily_operation_batches (
  workspace_id uuid not null,
  academic_year_id uuid not null,
  id uuid not null,
  draft_version integer not null,
  publication_id uuid not null,
  calendar_id uuid not null,
  days_before jsonb not null,
  days_after jsonb not null,
  teacher_ids uuid[] not null,
  confirmed_by uuid not null,
  confirmed_at timestamptz not null default now(),
  restored_at timestamptz,
  restored_by uuid,
  primary key(workspace_id,academic_year_id,id),
  foreign key (workspace_id,academic_year_id,id) references private.daily_operation_drafts(workspace_id,academic_year_id,id),
  foreign key (workspace_id,academic_year_id,publication_id) references public.timetable_publications(workspace_id,academic_year_id,id)
);
alter table private.daily_operation_batches enable row level security;
revoke all on private.daily_operation_batches from public,anon,authenticated;

alter table public.operation_notifications add column daily_batch_id uuid, add column daily_batch_version integer;
alter table public.operation_notifications add constraint operation_daily_batch_scope foreign key
  (workspace_id,academic_year_id,daily_batch_id) references private.daily_operation_batches(workspace_id,academic_year_id,id);
alter table public.operation_notifications drop constraint operation_source;
alter table public.operation_notifications add constraint operation_source check (
  (daily_batch_id is null and daily_batch_version is null and
    ((publication_id is not null and request_id is null and task_id is null and task_version is null)
      or (publication_id is null and request_id is not null and request_version is not null and task_id is null and task_version is null)
      or (publication_id is null and request_id is null and request_version is null and task_id is not null and task_version is not null)))
  or (daily_batch_id is not null and daily_batch_version is not null and daily_batch_version in (1,2)
    and publication_id is null and request_id is null and request_version is null and task_id is null and task_version is null)
);
create unique index operation_daily_batch_recipient on public.operation_notifications
  (workspace_id,academic_year_id,daily_batch_id,daily_batch_version,user_id) where daily_batch_id is not null;

create function private.daily_operation_sorted(value jsonb) returns jsonb
language sql immutable set search_path='' as $$
  select coalesce(jsonb_agg(x order by x::text),'[]'::jsonb) from jsonb_array_elements(value) x
$$;
create function private.daily_operation_snapshot(doc jsonb,d date) returns jsonb
language sql immutable set search_path='' as $$
  select coalesce(jsonb_agg(x order by x::text),'[]'::jsonb)
  from jsonb_array_elements(coalesce(doc->'overrides','[]'::jsonb)) x where x->>'date'=d::text
$$;
create function private.daily_operation_calendar(w uuid,y uuid,d date) returns uuid
language sql stable set search_path='' as $$
  select p.id from public.school_plan_publications p where p.workspace_id=w and p.academic_year_id=y
    and p.domain='calendar' and p.starts_on<=d order by p.starts_on desc,p.source_version desc,p.published_at desc limit 1
$$;
create function private.daily_operation_dated_entry(base_slot jsonb, pointer jsonb, replacement jsonb) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_object('date',pointer->'date','period',pointer->'period','scope',base_slot->'scope',
    'scopeId',base_slot->'scopeId','action','replace','subjectId',replacement->'subjectId',
    'teacherId',replacement->'teacherId','room',coalesce(replacement->'room','""'::jsonb))
$$;
-- Transactional in-app notices only, without copying absence reasons.
create function private.daily_operation_notify(w uuid,y uuid,b uuid,v integer,teachers uuid[]) returns void
language sql set search_path='' as $$
  insert into public.operation_notifications(workspace_id,academic_year_id,user_id,daily_batch_id,daily_batch_version,title,body)
  select distinct w,y,t.user_id,b,v,
    case when v=1 then '일과 시간표 변경' else '일과 시간표 변경 취소' end,
    '나의 시간표에서 최신 수업 일정을 확인해 주세요.'
  from public.staff_appointments t join public.workspace_members m on m.workspace_id=w and m.user_id=t.user_id
  where t.workspace_id=w and t.academic_year_id=y and t.id=any(teachers)
  on conflict do nothing
$$;

create function private.list_daily_operation_batches(target uuid,year_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or private.can_plan(target,'timetable') is not true then raise exception '수업 운영 수정 권한이 없습니다.' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'confirmed_at',b.confirmed_at,'restored_at',b.restored_at,
    'dates',(select jsonb_agg(x->'date' order by x->>'date') from jsonb_array_elements(b.days_after) x)) order by b.confirmed_at desc)
    from private.daily_operation_batches b where b.workspace_id=target and b.academic_year_id=year_id),'[]'::jsonb);
end;
$$;

create function private.commit_daily_operation_batch(target uuid,year_id uuid,batch_id uuid,version_no integer,publication uuid,
  expected_stamp text,after_days jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare saved private.daily_operation_drafts; doc jsonb; steps jsonb; step jsonb; slot_a jsonb; slot_b jsonb;
  expected jsonb:='[]'; actual jsonb:='[]'; previous jsonb:='[]'; normalized_after jsonb:='[]';
  day_record jsonb; d date; old_rows jsonb; new_rows jsonb; entry jsonb; pair_entries jsonb;
  expected_a jsonb; expected_b jsonb; group_id text; teacher_ids uuid[]:='{}'; v_count integer; active_publication jsonb; calendar_id uuid;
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
    if step->>'kind'='cover' then
      if step->>'teacherId'=slot_a->>'teacherId' then raise exception '다른 보결 교원을 선택하세요.'; end if;
      teacher_ids:=array_append(teacher_ids,(step->>'teacherId')::uuid);
      expected_a:=private.daily_operation_dated_entry(slot_a,step->'source',slot_a||jsonb_build_object('teacherId',step->'teacherId'));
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
    else raise exception '지원하지 않는 조정 형식입니다.'; end if;
  end loop;
  if private.daily_operation_sorted(expected) <> (select private.daily_operation_sorted(jsonb_agg(x-array['id','note','swapId'])) from jsonb_array_elements(actual) x)
     or (select count(distinct x->>'id') from jsonb_array_elements(actual) x)<>jsonb_array_length(actual)
  then raise exception '변경 내용이 저장한 조정안과 다릅니다.'; end if;
  -- These are function calls inside the same DB transaction while holding the same year locks.
  -- Errors from any day or notification roll back the entire batch, never sequential client saves.
  for day_record in select value from jsonb_array_elements(normalized_after) order by value->>'date' loop
    perform private.save_timetable_operation_days(target,year_id,publication,private.planning_source_stamp(target,year_id),jsonb_build_array(day_record));
  end loop;
  insert into private.daily_operation_batches(workspace_id,academic_year_id,id,draft_version,publication_id,calendar_id,days_before,days_after,teacher_ids,confirmed_by)
    values(target,year_id,batch_id,version_no,publication,calendar_id,previous,normalized_after,teacher_ids,auth.uid());
  perform private.daily_operation_notify(target,year_id,batch_id,1,teacher_ids);
end;
$$;

create function private.restore_daily_operation_batch(target uuid,year_id uuid,batch_id uuid,expected_stamp text) returns void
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
  for day_record in select value from jsonb_array_elements(saved.days_before) order by value->>'date' loop
    perform private.save_timetable_operation_days(target,year_id,saved.publication_id,private.planning_source_stamp(target,year_id),jsonb_build_array(day_record));
  end loop;
  update private.daily_operation_batches set restored_at=now(),restored_by=auth.uid()
    where workspace_id=target and academic_year_id=year_id and id=batch_id;
  perform private.daily_operation_notify(target,year_id,batch_id,2,saved.teacher_ids);
end;
$$;

create function public.list_daily_operation_batches(target uuid,year_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$ select private.list_daily_operation_batches(target,year_id) $$;
create function public.commit_daily_operation_batch(target uuid,year_id uuid,batch_id uuid,version_no integer,publication uuid,expected_stamp text,after_days jsonb) returns void
language sql security invoker set search_path='' as $$ select private.commit_daily_operation_batch(target,year_id,batch_id,version_no,publication,expected_stamp,after_days) $$;
create function public.restore_daily_operation_batch(target uuid,year_id uuid,batch_id uuid,expected_stamp text) returns void
language sql security invoker set search_path='' as $$ select private.restore_daily_operation_batch(target,year_id,batch_id,expected_stamp) $$;
revoke all on function private.daily_operation_sorted(jsonb),private.daily_operation_snapshot(jsonb,date),private.daily_operation_calendar(uuid,uuid,date),private.daily_operation_dated_entry(jsonb,jsonb,jsonb),
 private.daily_operation_notify(uuid,uuid,uuid,integer,uuid[]),private.list_daily_operation_batches(uuid,uuid),private.commit_daily_operation_batch(uuid,uuid,uuid,integer,uuid,text,jsonb),
 private.restore_daily_operation_batch(uuid,uuid,uuid,text),public.list_daily_operation_batches(uuid,uuid),
 public.commit_daily_operation_batch(uuid,uuid,uuid,integer,uuid,text,jsonb),public.restore_daily_operation_batch(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function private.list_daily_operation_batches(uuid,uuid),private.commit_daily_operation_batch(uuid,uuid,uuid,integer,uuid,text,jsonb),
 private.restore_daily_operation_batch(uuid,uuid,uuid,text),public.list_daily_operation_batches(uuid,uuid),
 public.commit_daily_operation_batch(uuid,uuid,uuid,integer,uuid,text,jsonb),public.restore_daily_operation_batch(uuid,uuid,uuid,text) to authenticated;
