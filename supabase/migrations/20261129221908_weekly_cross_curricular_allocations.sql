-- Optional cross-curricular allocation within an authored lesson. No extra teaching hours.
do $migration$
declare original text; revised text; anchor text:='"assessment_links":{'; insertion text:='"cross_curricular":{"type":"array","maxItems":100,"items":{"type":"object","properties":{"topic_id":{"type":"string","format":"uuid"},"topic_name":{"type":"string","minLength":1,"maxLength":160},"hours":{"anyOf":[{"type":"number","exclusiveMinimum":0,"maximum":10000},{"type":"null"}]},"note":{"type":"string","maxLength":1000}},"required":["topic_id","topic_name","hours","note"],"additionalProperties":false}},'||anchor;
begin
 select pg_get_constraintdef(oid) into original from pg_constraint where conrelid='public.teaching_plans'::regclass and conname='teaching_document_schema';
 if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 then raise exception 'Unexpected teaching schema';end if;
 revised:=replace(original,anchor,insertion);
 revised:=replace(revised,'jsonb_matches_schema(','extensions.jsonb_matches_schema(');
 revised:=replace(revised,'extensions.extensions.','extensions.');
 alter table public.teaching_plans drop constraint teaching_document_schema;
 execute 'alter table public.teaching_plans add constraint teaching_document_schema '||revised;
 select pg_get_functiondef('private.validate_teaching_document(jsonb,uuid,integer)'::regprocedure) into original;
 if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 then raise exception 'Unexpected teaching validator';end if;
 revised:=replace(original,anchor,insertion);
 anchor:=' for author_unit in select value from jsonb_array_elements(payload->''units'') loop';
 if (length(revised)-length(replace(revised,anchor,'')))/length(anchor)<>1 then raise exception 'Unexpected unit validator';end if;
 revised:=replace(revised,anchor,anchor||$check$
  if exists(select 1 from jsonb_array_elements(coalesce(author_unit->'cross_curricular','[]')) l group by (l->>'topic_id')::uuid having count(*)>1) or exists(select 1 from jsonb_array_elements(coalesce(author_unit->'cross_curricular','[]')) l where btrim(l->>'topic_name')='')
  then raise exception '범교과 주제 중복 또는 이름을 확인하세요.' using errcode='22023';end if;
$check$);
 execute revised;
end $migration$;
