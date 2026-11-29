-- Optional score interpretation; legacy numeric values retain exact meaning.
do $migration$
declare original text; revised text; anchor text:='"written_points":{'; insertion text:='"written_points_mode":{"type":"string","enum":["exact","minimum","undecided"]},"written_points":{';
begin
  select pg_get_constraintdef(oid) into original from pg_constraint where conrelid='public.teaching_plans'::regclass and conname='teaching_document_schema';
  if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 or position('"written_points_mode"' in original)>0 then raise exception 'Unexpected teaching document constraint';end if;
  revised:=replace(replace(original,anchor,insertion),'CHECK (jsonb_matches_schema(','CHECK (extensions.jsonb_matches_schema(');
  alter table public.teaching_plans drop constraint teaching_document_schema;
  execute 'alter table public.teaching_plans add constraint teaching_document_schema '||revised;
  select pg_get_functiondef('private.validate_teaching_document(jsonb,uuid,integer)'::regprocedure) into original;
  if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 or position('"written_points_mode"' in original)>0 then raise exception 'Unexpected teaching validator';end if;
  execute replace(original,anchor,insertion);
end $migration$;

-- The existing numeric validator already computes a guaranteed lower bound
-- when the recorded score is a minimum. Prevent an undecided stale value
-- from contributing and explain why an inadequate lower bound blocks submission.
do $migration$
declare source text; old_body text; new_body text;
begin
 select pg_get_functiondef('private.assert_school_assessment_submission(jsonb,jsonb)'::regprocedure) into source;
 old_body:='if item->>''written_points'' is not null and item->>''type'' in';
 new_body:='if item->>''written_points_mode'' = ''undecided'' and item->>''written_points'' is not null and item->>''type'' in (''정기시험'',''수행평가'') then raise exception ''미정인 서·논술형 배점의 수치를 삭제하세요.'' using errcode=''22023'';end if;
    if item->>''written_points'' is not null and item->>''type'' in';
 if position(old_body in source)=0 then raise exception 'Unexpected written score validation';end if;
 source:=replace(source,old_body,new_body);
 source:=replace(source,'개별 정기시험의 서·논술형 배점이 학교 최소 기준에 미달합니다.','개별 정기시험의 서·논술형 배점 또는 보장된 최소 배점으로 학교 기준 충족을 확인할 수 없습니다.');
 source:=replace(source,'서·논술형 평가 반영 비율이 학교 공통 최소 기준에 미달합니다.','서·논술형 평가 반영 비율 또는 보장된 최소 반영 비율로 학교 기준 충족을 확인할 수 없습니다.');
 execute source;
end $migration$;
