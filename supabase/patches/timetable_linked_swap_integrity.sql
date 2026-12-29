-- REVIEWED PATCH CANDIDATE; not automatically applied. Promote to a new migration after CLI review.
create or replace function private.save_timetable_operation_days(target uuid,year_id uuid,publication uuid,expected_stamp text,days jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare sy integer; item jsonb; entry jsonb; d date; doc jsonb; effective_id uuid; base_rows jsonb; next_rows jsonb;
 before_all jsonb; after_all jsonb; swap_key text; old_pair jsonb; new_pair jsonb;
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
 select coalesce(v->'document'->'overrides','[]'::jsonb) into before_all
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
   if jsonb_array_length(new_pair)<>2
     or exists(select 1 from jsonb_array_elements(new_pair) x where x->>'scope' is distinct from 'class' or x->>'action' is distinct from 'replace' or x->>'scopeId' is distinct from new_pair->0->>'scopeId')
     or (new_pair->0->>'date'=new_pair->1->>'date' and new_pair->0->>'period'=new_pair->1->>'period') then
     raise exception '수업 교환은 같은 학급의 서로 다른 두 교시를 함께 저장해야 합니다.';
   end if;
   if exists(select 1 from jsonb_array_elements(new_pair) x join jsonb_array_elements(before_all) y
     on x->>'date'=y->>'date' and x->>'scope'=y->>'scope' and x->>'scopeId'=y->>'scopeId' and x->>'period'=y->>'period') then
     raise exception '이미 변경된 수업은 기존 변경을 먼저 해제한 후 교환하세요.';
   end if;
 end loop;
end $$;
