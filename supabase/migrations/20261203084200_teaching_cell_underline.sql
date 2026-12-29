-- Allow an optional cell underline flag without altering the stored table,
-- access checks, concurrent-write rules, or existing style values.
do $migration$
declare
  body text := pg_catalog.pg_get_functiondef('private.save_dynamic_teaching_draft(uuid,integer,integer,jsonb)'::regprocedure);
  old_schema text;
  doc jsonb;
  style_path text[] := '{properties,table,properties,presentation,properties,styles,items,properties,style,properties}';
begin
  old_schema:=split_part(body,'$schema$',2);
  if coalesce(old_schema,'')='' then raise exception 'Unexpected teaching style schema'; end if;
  doc:=old_schema::jsonb;
  if doc#>(style_path||array['bold']) is null then raise exception 'Unexpected teaching style fields'; end if;
  doc:=jsonb_set(doc,style_path||array['underline'],'{"type":"boolean"}'::jsonb);
  execute replace(body,'$schema$'||old_schema||'$schema$','$schema$'||doc::text||'$schema$');
end $migration$;
