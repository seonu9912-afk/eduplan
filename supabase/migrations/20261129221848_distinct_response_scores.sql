-- Distinct response-answer and essay scores; omitted category keeps legacy essay meaning.
do $migration$
declare original text; revised text; anchor text:='"written_points":{'; insertion text:='"response_points":{"type":["number","null"],"minimum":0,"maximum":10000},"response_points_mode":{"type":"string","enum":["exact","minimum","undecided"]},"written_points":{';
begin
 select pg_get_constraintdef(oid) into original from pg_constraint where conrelid='public.teaching_plans'::regclass and conname='teaching_document_schema';
 if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 or position('"response_points"' in original)>0 then raise exception 'Unexpected teaching schema';end if;
 revised:=replace(replace(original,anchor,insertion),'CHECK (jsonb_matches_schema(','CHECK (extensions.jsonb_matches_schema(');
 alter table public.teaching_plans drop constraint teaching_document_schema;
 execute 'alter table public.teaching_plans add constraint teaching_document_schema '||revised;
 select pg_get_functiondef('private.validate_teaching_document(jsonb,uuid,integer)'::regprocedure) into original;
 if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 then raise exception 'Unexpected teaching validator';end if;
 execute replace(original,anchor,insertion);
 anchor:='"include_performance":{"type":"boolean"}';
 insertion:='"category":{"enum":["essay","response"]},"include_performance":{"type":"boolean"}';
 select pg_get_constraintdef(oid) into original from pg_constraint where conrelid='private.school_assessment_rule_versions'::regclass and conname='school_assessment_rules_shape';
 if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 then raise exception 'Unexpected school rules schema';end if;
 revised:=replace(replace(original,anchor,insertion),'jsonb_matches_schema(','extensions.jsonb_matches_schema(');
 revised:=replace(revised,'extensions.extensions.','extensions.');
 alter table private.school_assessment_rule_versions drop constraint school_assessment_rules_shape;
 execute 'alter table private.school_assessment_rule_versions add constraint school_assessment_rules_shape '||revised;
 select pg_get_functiondef('private.validate_school_assessment_rules(jsonb)'::regprocedure) into original;
 if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 then raise exception 'Unexpected school rules validator';end if;
 execute replace(original,anchor,insertion);
end $migration$;
do $migration$
declare original text; anchor text; revised text;
begin
 select pg_get_functiondef('private.assert_school_assessment_submission(jsonb,jsonb)'::regprocedure) into original;
 anchor:='    if item->>''written_points_mode''';
 if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 then raise exception 'Unexpected submission validator';end if;
 revised:=replace(original,anchor,$insert$    if item->>'type' in ('정기시험','수행평가') then
      if item->>'response_points' is not null and (item->>'response_points_mode'='undecided' or item->>'points' is null or (item->>'response_points')::numeric>(item->>'points')::numeric)
      then raise exception '서답형 배점의 입력 방식과 총배점을 확인하세요.' using errcode='22023';end if;
      if item->>'response_points' is not null and coalesce(item->>'response_points_mode','exact')='exact' and item->>'written_points' is not null and coalesce(item->>'written_points_mode','exact')<>'undecided' and (item->>'written_points')::numeric>(item->>'response_points')::numeric
      then raise exception '서·논술형 배점은 확정 서답형 전체 배점을 초과할 수 없습니다.' using errcode='22023';end if;
    end if;
    if item->>'written_points_mode'$insert$);
 anchor:='wp:=(item->>''written_points'')::numeric;';
 if (length(revised)-length(replace(revised,anchor,'')))/length(anchor)<>1 then raise exception 'Unexpected metric calculation';end if;
 revised:=replace(revised,anchor,$metric$wp:=case when written->>'category'='response' then (item->>'response_points')::numeric else (item->>'written_points')::numeric end;$metric$);
 revised:=replace(revised,'서·논술형 기준의 지필평가 실시 여부','학교 문항 유형 기준의 지필평가 실시 여부');
 revised:=replace(revised,'서·논술형 평가 검증을 위해 해당 평가의 총배점과 서·논술형 배점을 입력하세요.','학교 문항 유형 기준 검증을 위해 총배점과 해당 유형의 배점을 입력하세요.');
 revised:=replace(revised,'개별 정기시험의 서·논술형 배점 또는 보장된 최소 배점','개별 정기시험의 해당 유형 배점 또는 보장된 최소 배점');
 revised:=replace(revised,'서·논술형 평가 반영 비율 또는 보장된 최소 반영 비율','학교 문항 유형의 반영 비율 또는 보장된 최소 반영 비율');
 execute revised;
end $migration$;
