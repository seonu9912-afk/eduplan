-- Extend existing strict JSON schemas with an optional written points field.
-- No legacy document, plan version or submission is rewritten.
do $migration$
declare original text; revised text; anchor text:='"rubric":{'; insertion text:='"written_points":{"anyOf":[{"type":"number","minimum":0,"maximum":10000},{"type":"null"}]},"rubric":{';
begin
  select pg_get_constraintdef(oid) into original from pg_constraint where conrelid='public.teaching_plans'::regclass and conname='teaching_document_schema';
  if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 or position('"written_points"' in original)>0 then raise exception 'Unexpected teaching document constraint'; end if;
  revised:=replace(original,anchor,insertion);
  -- pg_get_constraintdef can omit the extension schema when visible in search_path.
  revised:=replace(revised,'CHECK (jsonb_matches_schema(','CHECK (extensions.jsonb_matches_schema(');
  alter table public.teaching_plans drop constraint teaching_document_schema;
  execute 'alter table public.teaching_plans add constraint teaching_document_schema '||revised;
  select pg_get_functiondef('private.validate_teaching_document(jsonb,uuid,integer)'::regprocedure) into original;
  if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 or position('"written_points"' in original)>0 then raise exception 'Unexpected teaching document validator'; end if;
  execute replace(original,anchor,insertion);
end $migration$;

-- A null version indicates an old submission without a recorded rules version.
-- Zero indicates an actual submission checked when no school rules were configured.
alter table private.teaching_submissions add column assessment_rule_version integer check(assessment_rule_version>=0);

create function private.assert_school_assessment_submission(rules jsonb,evaluation jsonb) returns void
language plpgsql immutable security invoker set search_path='' as $$
declare
  item jsonb; written jsonb; ratio numeric; points numeric; wp numeric; total numeric:=0;
  performance numeric:=0; exams integer:=0; exam_weight numeric:=0; contribution numeric:=0;
  minimum numeric; actual numeric; basis text; include_performance boolean; exempt_without_exam boolean;
  relevant boolean; epsilon constant numeric:=0.000001;
begin
  if evaluation->>'mode'<>'weighted' then return; end if;
  -- An explicitly entered written score must not exceed the area's total.
  for item in select value from jsonb_array_elements(evaluation->'items') loop
    if item->>'written_points' is not null and item->>'type' in ('정기시험','수행평가') then
      if item->>'points' is null or (item->>'written_points')::numeric>(item->>'points')::numeric
      then raise exception '서·논술형 배점은 영역 총배점 이내로 입력하세요.' using errcode='22023'; end if;
    end if;
  end loop;
  if rules is null then return; end if;
  written:=nullif(rules->'written_rule','null'::jsonb);
  if rules->>'performance_minimum' is null and written is null then return; end if;
  for item in select value from jsonb_array_elements(evaluation->'items') loop
    if item->>'ratio' is null then raise exception '학교 공통 기준 검증을 위해 평가 반영 비율을 모두 입력하세요.' using errcode='22023'; end if;
    ratio:=(item->>'ratio')::numeric; total:=total+ratio;
    if item->>'type'='수행평가' then performance:=performance+ratio; end if;
    if item->>'type'='정기시험' then exams:=exams+1;exam_weight:=exam_weight+ratio;end if;
  end loop;
  if abs(total-100)>epsilon then raise exception '학교 공통 기준 검증을 위해 평가 반영 비율 합계를 100%%로 맞추세요.' using errcode='22023';end if;
  if rules->>'performance_minimum' is not null and performance+epsilon<(rules->>'performance_minimum')::numeric
  then raise exception '수행평가 반영 비율이 학교 공통 최소 기준에 미달합니다.' using errcode='22023';end if;
  if written is null then return;end if;
  basis:=written->>'basis'; minimum:=(written->>'minimum')::numeric;
  include_performance:=(written->>'include_performance')::boolean;exempt_without_exam:=(written->>'exempt_without_exam')::boolean;
  if exams=0 and exempt_without_exam then return;end if;
  if exams=0 and basis='each_exam' then raise exception '서·논술형 기준의 지필평가 실시 여부를 확인하세요.' using errcode='22023';end if;
  for item in select value from jsonb_array_elements(evaluation->'items') loop
    relevant:=item->>'type'='정기시험' or (basis='semester_total' and include_performance and item->>'type'='수행평가');
    if not relevant then continue;end if;
    points:=(item->>'points')::numeric;wp:=(item->>'written_points')::numeric;
    if points is null or points<=0 or wp is null or wp<0 or wp>points
    then raise exception '서·논술형 평가 검증을 위해 해당 평가의 총배점과 서·논술형 배점을 입력하세요. 해당 문항이 없으면 0을 입력하세요.' using errcode='22023';end if;
    if basis='each_exam' and wp*100/points+epsilon<minimum
    then raise exception '개별 정기시험의 서·논술형 배점이 학교 최소 기준에 미달합니다.' using errcode='22023';end if;
    contribution:=contribution+(item->>'ratio')::numeric*wp/points;
  end loop;
  if basis='each_exam' then return;end if;
  if basis='exam_total' then
    if exam_weight<=0 then raise exception '지필평가 전체 반영 비율을 확인하세요.' using errcode='22023';end if;
    actual:=100*contribution/exam_weight;
  else actual:=contribution;end if;
  if actual+epsilon<minimum then raise exception '서·논술형 평가 반영 비율이 학교 공통 최소 기준에 미달합니다.' using errcode='22023';end if;
end $$;

-- The existing authorized submit RPC inserts the immutable saved version.
-- Enforce the rules in that transaction, including direct RPC callers.
create function private.check_school_assessment_submission() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.teaching_courses; doc jsonb; evaluation jsonb; current_rules jsonb; current_rule_version integer;
begin
  if new.scope='lesson' then return new;end if;
  if (select auth.uid()) is null or new.submitted_by is distinct from (select auth.uid()) or not private.teaching_submission_author(new.course_id)
    then raise exception '담당 교사만 계획을 제출할 수 있습니다.' using errcode='42501';end if;
  select * into c from public.teaching_courses where id=new.course_id;
  select v.document into doc from public.teaching_plan_versions v where v.course_id=new.course_id and v.version=new.version;
  select e into evaluation from jsonb_array_elements(doc->'evaluations') e where e->>'semester'=right(new.scope,1);
  if evaluation is null then raise exception '제출할 학기의 평가계획을 확인하세요.' using errcode='22023';end if;
  select v.version,v.rules into current_rule_version,current_rules from private.school_assessment_rule_versions v
    where v.workspace_id=c.workspace_id and v.academic_year_id=c.academic_year_id order by v.version desc limit 1;
  perform private.assert_school_assessment_submission(current_rules,evaluation);
  new.assessment_rule_version:=coalesce(current_rule_version,0);
  return new;
end $$;
create trigger school_assessment_submission_guard before insert on private.teaching_submissions
for each row execute function private.check_school_assessment_submission();
revoke all on function private.assert_school_assessment_submission(jsonb,jsonb),private.check_school_assessment_submission() from public,anon,authenticated;

-- Return the recorded rules version in the existing authorized submission detail.
do $migration$
declare original text; anchor text:='''scope'',s.scope,''status'',s.status'; replacement text:='''scope'',s.scope,''assessment_rule_version'',s.assessment_rule_version,''status'',s.status';
begin
  select pg_get_functiondef('private.read_teaching_submission(uuid)'::regprocedure) into original;
  if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 then raise exception 'Unexpected submission reader';end if;
  execute replace(original,anchor,replacement);
end $migration$;
