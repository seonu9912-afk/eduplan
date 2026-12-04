-- Reconstruct each saved adjustment from its published source, retaining IDs across moves.
create function private.expected_daily_edit(doc jsonb,w uuid,y uuid,step jsonb) returns jsonb
language plpgsql stable set search_path='' as $$
declare cells jsonb:=step->'cells'; cell jsonb; idx integer; slot jsonb; from_slot jsonb; from_cell jsonb; new_data jsonb;
  result jsonb:='[]'; expected jsonb; label text; person jsonb; teachers text[]; identifier text;
begin
  label:=case step->>'type' when 'substitute' then '교과 대체' when 'cancel' then '결강' when 'makeup' then '추가·보강'
    when 'move' then '수업 이동' when 'group' then '합반·분반' when 'participants' then '참여 교원 변경' when 'calendar' then '학급·학년 일정 조정' end;
  if label is null or coalesce(length(btrim(step->>'reason')),0) not between 1 and 240 or nullif(step->>'id','')::uuid is null or
     jsonb_typeof(cells) is distinct from 'array' or jsonb_array_length(cells) not between 1 and 120 then raise exception '수업 변경 형식을 확인하세요.'; end if;
  if step->>'type'='move' and (jsonb_array_length(cells)<>2 or
      not exists(select 1 from jsonb_array_elements(cells) dest where dest->'replacement'<>'null'::jsonb and
        dest->'beforeId'='null'::jsonb and (cells->((dest->>'inheritFrom')::int))->'replacement'='null'::jsonb and
        (cells->((dest->>'inheritFrom')::int))->'scope'=dest->'scope' and (cells->((dest->>'inheritFrom')::int))->'scopeId'=dest->'scopeId')) then
    raise exception '수업 이동의 원본과 목적 교시를 확인하세요.'; end if;
  if step->>'type'='group' and not exists(select 1 from jsonb_array_elements(cells) x where x->>'scope'='group') then raise exception '학생군을 선택하세요.';end if;
  for cell,idx in select x,(n-1)::int from jsonb_array_elements(cells) with ordinality as a(x,n) loop
    if coalesce(cell->>'scope','') not in ('class','group') or not (cell ? 'beforeId' and cell ? 'replacement') then raise exception '수업 변경 대상을 확인하세요.'; end if;
    slot:=private.operation_weekly_slot(doc,w,y,cell,cell->>'scope',cell->>'scopeId');
    if slot->>'id' is distinct from cell->>'beforeId' or exists(select 1 from jsonb_array_elements(doc->'overrides') o
      where o->'scope'=cell->'scope' and o->'scopeId'=cell->'scopeId' and o->'date'=cell->'date' and o->'period'=cell->'period') then
      raise exception '변경 전 수업이 일치하지 않습니다.'; end if;
    identifier:=(step->>'id')||':'||idx;
    expected:=jsonb_build_object('id',identifier,'dailyChangeId',step->'id','date',cell->'date','scope',cell->'scope','scopeId',cell->'scopeId','period',cell->'period',
      'note',label||' · '||(step->>'reason'));
    from_slot:=slot;
    if cell ? 'inheritFrom' then
      if coalesce((cell->>'inheritFrom')::int,-1) not between 0 and jsonb_array_length(cells)-1 then raise exception '이동 원본을 확인하세요.'; end if;
      from_cell:=cells->((cell->>'inheritFrom')::int);
      from_slot:=private.operation_weekly_slot(doc,w,y,from_cell,from_cell->>'scope',from_cell->>'scopeId');
      if from_slot is null then raise exception '이동 원본을 확인하세요.'; end if;
    end if;
    if (coalesce((from_slot->>'blockLength')::int,1)>1 or coalesce(from_slot->>'syncKey','')<>'') and
       (cell->'replacement'='null'::jsonb or cell ? 'inheritFrom') then raise exception '연속·동시 수업 묶음을 확인하세요.'; end if;
    if (step->>'type'='move' and cell->'replacement'<>'null'::jsonb and
         (cell#>'{replacement,subjectId}' is distinct from from_slot->'subjectId' or cell#>'{replacement,teacherId}' is distinct from from_slot->'teacherId')) or
       (step->>'type'='cancel' and cell->'replacement'<>'null'::jsonb) or
       (step->>'type'='makeup' and (slot is not null or cell->'replacement'='null'::jsonb)) or
       (step->>'type' in ('participants','substitute') and (slot is null or cell->'replacement'='null'::jsonb)) or
       (step->>'type'='participants' and cell#>'{replacement,subjectId}' is distinct from slot->'subjectId') then
       raise exception '변경 종류와 대상이 일치하지 않습니다.'; end if;
    if cell->'replacement'='null'::jsonb then
      if slot is null then raise exception '취소할 원본 수업을 확인하세요.'; end if;
      expected:=expected||jsonb_build_object('action','cancel');
    else
      new_data:=cell->'replacement';
      if jsonb_typeof(new_data) is distinct from 'object' or new_data-array['teacherId','subjectId','room','leadPolicy','additionalTeachers']<>'{}'::jsonb
        then raise exception '변경 수업의 형식을 확인하세요.'; end if;
      expected:=expected||private.daily_operation_dated_entry(cell,cell,coalesce(from_slot,'{}')||new_data)
        ||jsonb_build_object('unitId',coalesce(from_slot->>'unitId',from_slot->>'id',identifier));
      teachers:=array[expected->>'teacherId'];
      for person in select value from jsonb_array_elements(coalesce(expected->'additionalTeachers','[]')) loop
        if person->>'teacherId'=any(teachers) or not exists(select 1 from jsonb_array_elements(doc->'teachers') t where t->'id'=person->'teacherId')
           or coalesce(person->>'role','') not in ('co','collaborator','support') or coalesce(person->>'absence','') not in ('replace','continue')
           or jsonb_typeof(person->'occupies') is distinct from 'boolean' or jsonb_typeof(person->'credit') is distinct from 'number'
           or (person->>'credit')::numeric not between 0 and 1 then raise exception '참여 교원과 인정 시수를 확인하세요.'; end if;
        teachers:=array_append(teachers,person->>'teacherId');
      end loop;
    end if;
    result:=result||jsonb_build_array(expected);
  end loop;
  return result;
end $$;
revoke all on function private.expected_daily_edit(jsonb,uuid,uuid,jsonb) from public,anon,authenticated;

-- Compare the final document to confirmed history after every row and history write in the transaction.
create function private.guard_daily_edit_group() returns trigger language plpgsql security definer set search_path='' as $$
declare w uuid; y uuid; pub uuid; changed jsonb; change_id text; expected jsonb; current_rows jsonb; restored timestamptz;
begin
  if tg_op='DELETE' then w:=old.workspace_id;y:=old.academic_year_id;pub:=old.publication_id;changed:=old.overrides;
  elsif tg_op='INSERT' then w:=new.workspace_id;y:=new.academic_year_id;pub:=new.publication_id;changed:=new.overrides;
  else w:=new.workspace_id;y:=new.academic_year_id;pub:=new.publication_id;changed:=old.overrides||new.overrides;end if;
  for change_id in select distinct x->>'dailyChangeId' from jsonb_array_elements(changed) x where x ? 'dailyChangeId' loop
    select b.restored_at,(select private.daily_operation_sorted(jsonb_agg(x)) from jsonb_array_elements(b.days_after) d
      cross join lateral jsonb_array_elements(d->'overrides') x where x->>'dailyChangeId'=change_id) into restored,expected
      from private.daily_operation_batches b where b.workspace_id=w and b.academic_year_id=y and b.publication_id=pub and exists(
        select 1 from jsonb_array_elements(b.days_after) d cross join lateral jsonb_array_elements(d->'overrides') x
        where x->>'dailyChangeId'=change_id and not exists(select 1 from jsonb_array_elements(b.days_before) prev
          where prev->'date'=d->'date' and prev->'overrides' @> jsonb_build_array(x)));
    if not found then raise exception '조정안 확정 이력을 확인하세요.'; end if;
    select private.daily_operation_sorted(coalesce(jsonb_agg(x),'[]')) into current_rows from jsonb_array_elements(public.effective_timetables(w,y)) v
      cross join lateral jsonb_array_elements(v#>'{document,overrides}') x where v->>'id'=pub::text and x->>'dailyChangeId'=change_id;
    if current_rows is distinct from (case when restored is null then expected else '[]'::jsonb end) then raise exception '연결된 조정은 이력에서 전체를 복원하세요.'; end if;
  end loop;
  return null;
end $$;
revoke all on function private.guard_daily_edit_group() from public,anon,authenticated;
create constraint trigger guard_daily_edit_group after insert or update or delete on public.timetable_operation_days
deferrable initially deferred for each row execute function private.guard_daily_edit_group();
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
    if step->>'kind'='edit' then
      expected_cycle:=private.expected_daily_edit(doc,target,year_id,step);
      for entry in select value from jsonb_array_elements(expected_cycle) loop
        if not (actual @> jsonb_build_array(entry)) then raise exception '변경 내용이 저장한 조정안과 다릅니다.'; end if;
        expected:=expected||jsonb_build_array(entry-array['id','note','swapId']);
        raw:=private.operation_weekly_slot(doc,target,year_id,entry,entry->>'scope',entry->>'scopeId');
        if raw->>'teacherId' is not null then teacher_ids:=array_append(teacher_ids,(raw->>'teacherId')::uuid);end if;
        if entry->>'teacherId' is not null then teacher_ids:=array_append(teacher_ids,(entry->>'teacherId')::uuid);end if;
        select teacher_ids||coalesce(array_agg((t->>'teacherId')::uuid),'{}'::uuid[]) into teacher_ids
          from jsonb_array_elements(coalesce(raw->'additionalTeachers','[]')||coalesce(entry->'additionalTeachers','[]')) t;
      end loop;
      continue;
    end if;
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

create or replace function private.save_daily_operation_draft(target uuid, year_id uuid, draft_id uuid, expected_version integer, next_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result private.daily_operation_drafts;
begin
  if auth.uid() is null or private.can_plan(target, 'timetable') is not true then
    raise exception '조정안을 저장할 권한이 없습니다.' using errcode='42501';
  end if;
  if draft_id is null or expected_version is null or expected_version < 0 or
    jsonb_typeof(next_payload) is distinct from 'object' or octet_length(next_payload::text)>65536 or
    jsonb_typeof(next_payload->'steps') is distinct from 'array' or jsonb_typeof(next_payload->'work') is distinct from 'object' or
    jsonb_typeof(next_payload->'sourceStamp') is distinct from 'string' or
    jsonb_typeof(next_payload->'sourceDate') is distinct from 'string' or
    jsonb_typeof(next_payload->'cursor') is distinct from 'number' or
    next_payload - array['sourceDate','sourceStamp','work','steps','cursor'] <> '{}'::jsonb or
    (next_payload->'work') - array['kind','from','to','teacherIds','periods','reason','eventId'] <> '{}'::jsonb or
    coalesce(next_payload->'work'->>'kind','') not in ('absence','event','schedule') or
    coalesce(next_payload->'work'->>'from','') !~ '^\d{4}-\d{2}-\d{2}$' or
    coalesce(next_payload->'work'->>'to','') !~ '^\d{4}-\d{2}-\d{2}$' or
    coalesce(next_payload->>'sourceDate','') !~ '^\d{4}-\d{2}-\d{2}$' or
    coalesce(next_payload->>'cursor','') !~ '^[0-9]{1,2}$' or
    length(next_payload->>'sourceStamp') not between 1 and 1024 or
    (next_payload->'work'->>'kind'='absence' and (
      coalesce(next_payload->'work'->>'reason','') not in ('출장','연가','병가','조퇴','기타') or
      jsonb_typeof(next_payload->'work'->'teacherIds') is distinct from 'array' or
      jsonb_typeof(next_payload->'work'->'periods') is distinct from 'array')) or
    (next_payload->'work'->>'kind'='event' and coalesce(next_payload->'work'->>'eventId','')='')
  then raise exception '조정안의 저장 형식을 확인하세요.'; end if;
  if jsonb_array_length(next_payload->'steps')>60 or (next_payload->>'cursor')::int>jsonb_array_length(next_payload->'steps') then raise exception '한 조정안에는 60개까지 변경을 담을 수 있어요.'; end if;

  -- Serialize creation/count checks per academic year and compare-and-swap the exact draft.
  perform pg_advisory_xact_lock(hashtextextended(year_id::text, 51));
  if expected_version=0 then
    if (select count(*) from private.daily_operation_drafts d where d.workspace_id=target and d.academic_year_id=year_id)>=30
    then raise exception '학년도별 조정안은 30개까지 저장할 수 있어요.'; end if;
    insert into private.daily_operation_drafts(workspace_id,academic_year_id,id,version,payload)
      values(target,year_id,draft_id,1,next_payload) on conflict do nothing returning * into result;
  else
    update private.daily_operation_drafts d set payload=next_payload,version=d.version+1,updated_at=clock_timestamp()
      where d.workspace_id=target and d.academic_year_id=year_id and d.id=draft_id and d.version=expected_version
      returning * into result;
  end if;
  if result.id is null then raise exception '다른 곳에서 저장했어요. 목록을 다시 불러와 최신 조정안을 확인하세요.' using errcode='40001'; end if;
  return to_jsonb(result)-'workspace_id'-'academic_year_id';
end;
$$;

