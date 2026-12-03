-- Preserve the exact header at each new revision. No prior submissions are
-- rewritten, and historical readers never join current header settings.
create function private.capture_teaching_print_header() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.teaching_courses; layout jsonb; school_name text; fields jsonb;
begin
 select * into c from public.teaching_courses where id=new.course_id and workspace_id=new.workspace_id;
 if c.id is null then return new; end if;
 select w.name into school_name from public.workspaces w where w.id=c.workspace_id;
 layout:=private.teaching_header_layout(c);
 select jsonb_agg(jsonb_build_object('label',f->>'label','width',(f->>'width')::integer,
  'value',case when f->>'id'='school' then school_name
   else coalesce(c.header_values->>(f->>'id'),case f->>'id'
    when 'grade' then c.grade::text||'학년' when 'subject' then c.subject_name
    when 'teachers' then c.teacher_name when 'hours' then coalesce(c.expected_hours,c.manual_hours)::text
    else '' end,'') end,
  'id',f->>'id') order by ord) into fields
 from jsonb_array_elements(layout) with ordinality as item(f,ord);
 new.course_snapshot:=new.course_snapshot||jsonb_build_object('header_print',fields);
 return new;
end $$;
revoke all on function private.capture_teaching_print_header() from public,anon,authenticated;
create trigger capture_teaching_print_header before insert on public.teaching_plan_versions
 for each row execute function private.capture_teaching_print_header();

do $migration$
declare body text:=pg_catalog.pg_get_functiondef('private.read_teaching_submission(uuid)'::regprocedure);
anchor text:='end);';
begin
 if body is null or (length(body)-length(replace(body,anchor,'')))/length(anchor)<>1 then
  raise exception 'Unexpected teaching submission print reader';
 end if;
 -- Keep the old response shape when the revision predates header snapshots.
 body:=replace(body,anchor,
  'end)||case when v.course_snapshot ? ''header_print'' then jsonb_build_object(''header_print'',v.course_snapshot->''header_print'') else ''{}''::jsonb end;');
 if position('''header_print''' in body)=0 then raise exception 'Missing teaching submission return';end if;
 execute body;
end $migration$;

-- Keep the catalog table constraint consistent with its installed validator.
-- The earlier appearance migration widened the validator, not this constraint.
do $catalog$
declare
 shape text;
 printed text;
 schema_doc jsonb;
 writer jsonb;
 name text;
 field_path text[];
begin
 select pg_catalog.pg_get_constraintdef(oid) into shape
 from pg_catalog.pg_constraint where conrelid='private.teaching_template_catalog_versions'::regclass and conname='teaching_template_catalog_shape';
 printed:=(regexp_match(shape,$schema$jsonb_matches_schema\('(.+)'::json, settings\)$schema$))[1];
 if printed is null then raise exception 'Unexpected catalog table appearance contract'; end if;
 schema_doc:=replace(printed,'''''','''')::jsonb;
 writer:=split_part(pg_catalog.pg_get_functiondef('private.validate_teaching_template_catalog(jsonb)'::regprocedure),'$schema$',2)::jsonb;
 foreach name in array array['columns','retiredColumns'] loop
  field_path:=array['properties','templates','items','properties',name,'items','properties','options','properties','appearance'];
  if writer#>field_path is null then raise exception 'Missing approved teaching column appearance schema'; end if;
  schema_doc:=jsonb_set(schema_doc,field_path,writer#>field_path);
 end loop;
 alter table private.teaching_template_catalog_versions drop constraint teaching_template_catalog_shape;
 execute format('alter table private.teaching_template_catalog_versions add constraint teaching_template_catalog_shape check
  (octet_length(settings::text)<=500000 and extensions.jsonb_matches_schema(%L::json,settings))',schema_doc::text);
end $catalog$;
