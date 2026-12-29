-- Optional provenance snapshot on standard-specific achievement levels only.
do $migration$
declare original text; revised text; anchor text:='"standard_levels":{"maxItems":50,"type":"array","items":{"type":"object","properties":{'; insertion text:=anchor||'"origin":{"anyOf":[{"type":"object","properties":{"kind":{"enum":["teacher"]}},"required":["kind"],"additionalProperties":false},{"type":"object","properties":{"kind":{"enum":["extracted"]},"source_sha256":{"type":"string","pattern":"^[0-9a-f]{64}$"},"title":{"type":"string","minLength":1,"maxLength":500},"code":{"type":"string","minLength":1,"maxLength":80},"standard_id":{"type":"string","format":"uuid"},"pdf_pages":{"type":"array","minItems":1,"maxItems":100,"items":{"type":"integer","minimum":1}},"page_offset":{"type":"integer"},"original_label":{"type":"string","minLength":1,"maxLength":160},"original_description":{"type":"string","minLength":1,"maxLength":10000}},"required":["kind","source_sha256","title","code","standard_id","pdf_pages","page_offset","original_label","original_description"],"additionalProperties":false}]},';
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
 execute replace(original,anchor,insertion);
end $migration$;
