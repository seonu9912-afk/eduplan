-- Optional per-column presentation; preserve deployed permission and version logic.
do $migration$
declare spec text; body text; old_schema text; schema_doc jsonb; root text[]; field text;
 appearance jsonb:='{"type":"object","properties":{"style":{"type":"object","properties":{"bold":{"type":"boolean"},"color":{"enum":["ink","red","blue","green","violet"]},"h":{"enum":["left","center","right"]},"v":{"enum":["top","middle","bottom"]},"bullet":{"type":"boolean"}},"additionalProperties":false},"wrap":{"type":"boolean"},"merge":{"type":"boolean"},"group":{"type":"string","maxLength":80},"print":{"type":"boolean"}},"additionalProperties":false}';
 visible_col jsonb:='{"not":{"required":["options"],"properties":{"options":{"required":["appearance"],"properties":{"appearance":{"required":["print"],"properties":{"print":{"const":false}}}}}}}}';
 guard text:='where c->>''id''=m->>''columnId'')';
begin
 foreach spec in array array['private.validate_teaching_template_catalog(jsonb)','private.save_dynamic_teaching_draft(uuid,integer,integer,jsonb)'] loop
   select pg_get_functiondef(spec::regprocedure) into body;
   old_schema:=split_part(body,'$schema$',2);
   if coalesce(old_schema,'')='' then raise exception 'Unexpected teaching column writer';end if;
   schema_doc:=old_schema::jsonb;
   root:=case when spec like '%catalog%' then array['properties','templates','items','properties'] else array['properties','table','properties'] end;
   foreach field in array array['columns','retiredColumns'] loop
     if schema_doc#>(root||array[field,'items','properties','options','properties']) is null then raise exception 'Unexpected teaching column schema';end if;
     schema_doc:=jsonb_set(schema_doc,root||array[field,'items','properties','options','properties','appearance'],appearance);
   end loop;
   schema_doc:=jsonb_set(schema_doc,root||array['columns','contains'],visible_col);
   body:=replace(body,'$schema$'||old_schema||'$schema$','$schema$'||schema_doc::text||'$schema$');
   if spec like '%draft%' then
     if (length(body)-length(replace(body,guard,'')))/length(guard)<>1 then raise exception 'Unexpected merge eligibility guard';end if;
     body:=replace(body,guard,'where c->>''id''=m->>''columnId'' and (c->''options''->''appearance''->>''merge'') is distinct from ''false'')');
   end if;
   execute body;
 end loop;
end $migration$;
