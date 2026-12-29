-- Optional, separate basic-score and exceptional assessment treatment.
-- Existing documents remain valid and are not backfilled.
do $migration$
declare original text; revised text; anchor text:='"written_points":{'; insertion text:='"score_policy":{"type":"object","additionalProperties":false,"required":["basic_mode","basic_points","basic_note","absence_note","non_submission_note"],"properties":{"basic_mode":{"type":"string","enum":["undecided","none","fixed","rule"]},"basic_points":{"type":["number","null"],"minimum":0,"maximum":10000},"basic_note":{"type":"string","maxLength":3000},"absence_note":{"type":"string","maxLength":3000},"non_submission_note":{"type":"string","maxLength":3000}}},"written_points":{';
begin
 select pg_get_constraintdef(oid) into original from pg_constraint where conrelid='public.teaching_plans'::regclass and conname='teaching_document_schema';
 if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 or position('"score_policy"' in original)>0 then raise exception 'Unexpected teaching document constraint';end if;
 revised:=replace(replace(original,anchor,insertion),'CHECK (jsonb_matches_schema(','CHECK (extensions.jsonb_matches_schema(');
 alter table public.teaching_plans drop constraint teaching_document_schema;
 execute 'alter table public.teaching_plans add constraint teaching_document_schema '||revised;
 select pg_get_functiondef('private.validate_teaching_document(jsonb,uuid,integer)'::regprocedure) into original;
 if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 or position('"score_policy"' in original)>0 then raise exception 'Unexpected teaching validator';end if;
 execute replace(original,anchor,insertion);
end $migration$;
-- Numeric sanity is a submission gate; incomplete drafts remain editable.
-- The meaning and scope of school basic-score rules are advisory until specified.
do $migration$
declare original text; anchor text:='    if item->>''written_points_mode'''; insertion text:='    if item->''score_policy''->>''basic_mode'' = ''fixed'' then
      if item->''score_policy''->>''basic_points'' is null or item->>''points'' is null or (item->''score_policy''->>''basic_points'')::numeric>(item->>''points'')::numeric then raise exception ''기본점수는 영역 총배점 이내로 명시하세요.'' using errcode=''22023'';end if;
    elsif item->''score_policy''->>''basic_mode'' = ''rule'' and btrim(coalesce(item->''score_policy''->>''basic_note'',''''))='''' then raise exception ''기본점수 산정 기준을 작성하세요.'' using errcode=''22023'';
    end if;
    if item->>''written_points_mode''';
begin
 select pg_get_functiondef('private.assert_school_assessment_submission(jsonb,jsonb)'::regprocedure) into original;
 if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 then raise exception 'Unexpected submission validator';end if;
 execute replace(original,anchor,insertion);
end $migration$;
