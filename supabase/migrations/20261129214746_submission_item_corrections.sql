-- Structured item-specific correction requests, attached to an immutable submission event.
create function private.request_teaching_corrections(target_submission uuid,expected_status text,note text,comments jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare s private.teaching_submissions; c public.teaching_courses; v public.teaching_plan_versions; item jsonb; target_item jsonb; matches integer; items jsonb; saved jsonb:='[]'; msg text:=btrim(coalesce(note,'')); field_name text; item_id uuid;
begin
 select * into s from private.teaching_submissions where id=target_submission;
 select * into c from public.teaching_courses where id=s.course_id;
 if (select auth.uid()) is null or c.id is null or not private.teaching_submission_reviewer(c.workspace_id) then raise exception '제출 검토 권한이 없습니다.' using errcode='42501';end if;
 if comments is null or jsonb_typeof(comments)<>'array' or jsonb_array_length(comments)<1 or jsonb_array_length(comments)>20 or length(msg)>3000 then raise exception '수정 요청 항목은 1~20개로 작성하세요.' using errcode='22023';end if;
 select * into v from public.teaching_plan_versions where course_id=s.course_id and version=s.version;
 items:=case when s.scope='lesson' then v.document->'units' else (select e->'items' from jsonb_array_elements(v.document->'evaluations') e where e->>'semester'=right(s.scope,1)) end;
 for item in select value from jsonb_array_elements(comments) loop
  if jsonb_typeof(item)<>'object' or not (item?'target_id' and item?'field' and item?'note') or (item-'target_id'-'field'-'note')<>'{}'::jsonb or jsonb_typeof(item->'target_id')<>'string' or jsonb_typeof(item->'field')<>'string' or jsonb_typeof(item->'note')<>'string' or length(btrim(item->>'note')) not between 1 and 1000 then raise exception '수정 요청 항목의 형식을 확인하세요.' using errcode='22023';end if;
  item_id:=(item->>'target_id')::uuid;field_name:=item->>'field';
  if not (field_name=any(case when s.scope='lesson' then array['all','period','title','standard_ids','content','lessons','method','assessment_method','alignment','cross_curricular','note'] else array['all','name','standard_ids','task','element','method','period','ratio','points','rubric','detail','score_policy','notes'] end)) then raise exception '제출 범위에 해당하는 검토 항목을 선택하세요.' using errcode='22023';end if;
  select count(*) into matches from jsonb_array_elements(items) x where (x->>'id')::uuid=item_id;
  if matches<>1 then raise exception '제출본에서 검토 대상을 정확히 확인할 수 없습니다.' using errcode='22023';end if;
  select x into target_item from jsonb_array_elements(items) x where (x->>'id')::uuid=item_id;
  if exists(select 1 from jsonb_array_elements(saved) x where (x->>'target_id')::uuid=item_id and x->>'field'=field_name) then raise exception '같은 항목에 대한 수정 요청을 합쳐 작성하세요.' using errcode='22023';end if;
  saved:=saved||jsonb_build_array(jsonb_build_object('target_id',item_id,'field',field_name,'note',btrim(item->>'note'),'target_label',coalesce(nullif(target_item->>'title',''),nullif(target_item->>'name',''),'이름 미입력')));
 end loop;
 if msg='' then msg:='항목별 수정 요청 '||jsonb_array_length(saved)||'건';end if;
 perform private.change_teaching_submission(target_submission,expected_status,'changes_requested',msg);
 update private.teaching_submissions set events=jsonb_set(events,array[(jsonb_array_length(events)-1)::text,'comments'],saved,true) where id=target_submission;
end $$;
create function public.request_teaching_corrections(target_submission uuid,expected_status text,note text,comments jsonb) returns void
language sql security invoker set search_path='' as $$ select private.request_teaching_corrections(target_submission,expected_status,note,comments) $$;
revoke all on function private.request_teaching_corrections(uuid,text,text,jsonb),public.request_teaching_corrections(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function private.request_teaching_corrections(uuid,text,text,jsonb),public.request_teaching_corrections(uuid,text,text,jsonb) to authenticated;
