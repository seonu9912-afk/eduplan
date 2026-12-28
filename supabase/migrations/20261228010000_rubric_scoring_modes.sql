-- Optional per-element rubric scoring configuration (deduction, cumulative, free).
-- Default level-based rubrics omit "scoring" and keep exact backward compatibility.
-- No existing rows or submitted documents are rewritten.
do $migration$
declare
  original text;
  revised text;
  anchor text := '"levels":{"maxItems":50';
  scoring_schema text := '"scoring":{"oneOf":[{"type":"object","additionalProperties":false,"required":["mode"],"properties":{"mode":{"const":"levels"}}},{"type":"object","additionalProperties":false,"required":["mode","base_points","rules"],"properties":{"mode":{"const":"deduction"},"base_points":{"anyOf":[{"type":"number","minimum":0,"maximum":10000},{"type":"null"}]},"floor_points":{"anyOf":[{"type":"number","minimum":0,"maximum":10000},{"type":"null"}]},"max_deduction":{"anyOf":[{"type":"number","minimum":0,"maximum":10000},{"type":"null"}]},"rules":{"type":"array","maxItems":30,"items":{"type":"object","additionalProperties":false,"required":["id","condition","deduction","unit"],"properties":{"id":{"type":"string","format":"uuid"},"condition":{"type":"string","maxLength":500},"deduction":{"anyOf":[{"type":"number","minimum":0,"maximum":10000},{"type":"null"}]},"unit":{"type":"string","enum":["건당","항목당","회당","고정"]}}}}}},{"type":"object","additionalProperties":false,"required":["mode","criteria"],"properties":{"mode":{"const":"cumulative"},"criteria":{"type":"array","maxItems":30,"items":{"type":"object","additionalProperties":false,"required":["id","condition","points"],"properties":{"id":{"type":"string","format":"uuid"},"condition":{"type":"string","maxLength":500},"points":{"anyOf":[{"type":"number","minimum":0,"maximum":10000},{"type":"null"}]}}}}}},{"type":"object","additionalProperties":false,"required":["mode","content","max_points","min_points"],"properties":{"mode":{"const":"free"},"content":{"type":"string","maxLength":3000},"max_points":{"anyOf":[{"type":"number","minimum":0,"maximum":10000},{"type":"null"}]},"min_points":{"anyOf":[{"type":"number","minimum":0,"maximum":10000},{"type":"null"}]}}}]},';
begin
  select pg_get_constraintdef(oid) into original
  from pg_constraint
  where conrelid = 'public.teaching_plans'::regclass and conname = 'teaching_document_schema';
  if original is null or (length(original) - length(replace(original, anchor, ''))) / length(anchor) <> 1 or position('"scoring"' in original) > 0 then
    raise exception 'Unexpected teaching document constraint';
  end if;
  revised := regexp_replace(replace(original, anchor, scoring_schema || anchor), '(^|[^.[:alnum:]_])jsonb_matches_schema\(', '\1extensions.jsonb_matches_schema(', 'g');
  alter table public.teaching_plans drop constraint teaching_document_schema;
  execute 'alter table public.teaching_plans add constraint teaching_document_schema ' || revised;

  select pg_get_functiondef('private.validate_teaching_document(jsonb,uuid,integer)'::regprocedure) into original;
  if original is null or (length(original) - length(replace(original, anchor, ''))) / length(anchor) <> 1 or position('"scoring"' in original) > 0 then
    raise exception 'Unexpected teaching validator';
  end if;
  execute replace(original, anchor, scoring_schema || anchor);
end $migration$;
