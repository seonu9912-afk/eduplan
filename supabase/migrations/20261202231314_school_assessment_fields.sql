-- Optional text fields for school assessment plans. No existing row is rewritten.
-- Reuse the existing, permission-checked and versioned school catalog.
do $migration$
declare
  fields text := '{"type":"array","maxItems":8,"items":{"type":"object","additionalProperties":false,"required":["id","name"],"properties":{"id":{"type":"string","pattern":"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"},"name":{"type":"string","minLength":1,"maxLength":60,"pattern":"\\S"}}}}';
  value_schema text := '{"type":"object","maxProperties":8,"patternProperties":{"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$":{"type":"string","maxLength":2000}},"additionalProperties":false}';
  anchor text := '"schema_version":{"const":1}';
  ev_anchor text := '"items":{"maxItems":200';
  item_anchor text := '"written_points":{';
  original text;
  revised text;
  path integer;
begin
  for path in 1..4 loop
    case path
      when 1 then select pg_get_constraintdef(oid) into original from pg_constraint where conrelid='private.teaching_template_catalog_versions'::regclass and conname='teaching_template_catalog_shape';
      when 2 then select pg_get_functiondef('private.validate_teaching_template_catalog(jsonb)'::regprocedure) into original;
      when 3 then select pg_get_constraintdef(oid) into original from pg_constraint where conrelid='public.teaching_plans'::regclass and conname='teaching_document_schema';
      when 4 then select pg_get_functiondef('private.validate_teaching_document(jsonb,uuid,integer)'::regprocedure) into original;
    end case;
    if path in (1,2) then
      if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 or position('"assessmentFields"' in original)>0
      then raise exception 'Unexpected teaching catalog schema'; end if;
      revised:=replace(original,anchor,'"assessmentFields":'||fields||','||anchor);
    else
      if original is null or (length(original)-length(replace(original,ev_anchor,'')))/length(ev_anchor)<>1
        or (length(original)-length(replace(original,item_anchor,'')))/length(item_anchor)<>1 or position('"school_fields"' in original)>0
      then raise exception 'Unexpected teaching document schema'; end if;
      revised:=replace(replace(original,ev_anchor,'"school_fields":'||fields||','||ev_anchor),item_anchor,'"school_values":'||value_schema||','||item_anchor);
    end if;
    revised:=regexp_replace(revised,'(^|[^.[:alnum:]_])jsonb_matches_schema\(', '\1extensions.jsonb_matches_schema(', 'g');
    if path=1 then
      alter table private.teaching_template_catalog_versions drop constraint teaching_template_catalog_shape;
      execute 'alter table private.teaching_template_catalog_versions add constraint teaching_template_catalog_shape '||revised;
    elsif path=3 then
      alter table public.teaching_plans drop constraint teaching_document_schema;
      execute 'alter table public.teaching_plans add constraint teaching_document_schema '||revised;
    else
      execute revised;
    end if;
  end loop;
end $migration$;

create function private.validate_school_assessment_field_names() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if not new.settings ? 'assessmentFields' then return new; end if;
  if jsonb_typeof(new.settings->'assessmentFields') is distinct from 'array' then
    raise exception '학교 평가 작성 항목을 확인하세요.' using errcode='22023';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(new.settings->'assessmentFields') f
    group by lower(regexp_replace(normalize(f->>'name',NFKC),'[[:space:]]+','','g'))
    having count(*)>1 or lower(regexp_replace(normalize(f->>'name',NFKC),'[[:space:]]+','','g')) in
      ('평가유형','평가명','평가명칭','실시예정시기','평가시기','평가예정시기','배점','영역배점','반영비율','세부작성')
  ) or exists (
    select 1 from jsonb_array_elements(new.settings->'assessmentFields') f
    group by lower(f->>'id') having count(*)>1
  ) then
    raise exception '학교 평가 작성 항목 이름이나 ID가 중복됩니다.' using errcode='22023';
  end if;
  return new;
end $$;
create trigger validate_school_assessment_field_names before insert on private.teaching_template_catalog_versions
for each row execute function private.validate_school_assessment_field_names();

-- Inserting a new plan snapshots the saved template for that school and year.
-- A copied assessment with a snapshot or with existing items keeps the source format.
create function private.bind_school_assessment_fields() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  fields jsonb;
  evaluation jsonb;
  item jsonb;
begin
  if tg_op='INSERT' then
    select s.settings->'assessmentFields' into fields
    from private.teaching_template_catalog_versions s
    where s.workspace_id=new.workspace_id and s.academic_year_id=new.academic_year_id
    order by version desc limit 1;
    if jsonb_typeof(fields)='array' and jsonb_array_length(fields)>0 then
      new.document:=jsonb_set(new.document,'{evaluations}',(
        select jsonb_agg(case when not ev ? 'school_fields' and jsonb_array_length(ev->'items')=0
          then ev||jsonb_build_object('school_fields',fields) else ev end order by ord)
        from jsonb_array_elements(new.document->'evaluations') with ordinality e(ev,ord)));
    end if;
  elsif exists (
    select 1 from jsonb_array_elements(new.document->'evaluations') ev
    where ev->'school_fields' is distinct from (
      select previous->'school_fields' from jsonb_array_elements(old.document->'evaluations') previous
      where previous->>'semester'=ev->>'semester'
    )
  ) then
    raise exception '이미 만든 평가계획의 학교 양식은 변경할 수 없습니다.' using errcode='22023';
  end if;
  for evaluation in select value from jsonb_array_elements(new.document->'evaluations') loop
    for item in select value from jsonb_array_elements(evaluation->'items') loop
      if item ? 'school_values' and exists (
        select 1 from jsonb_object_keys(item->'school_values') k(field_id)
        where not exists (
          select 1 from jsonb_array_elements(evaluation->'school_fields') f where f->>'id'=k.field_id
        )
      ) then
        raise exception '저장된 학교 양식에 없는 항목입니다.' using errcode='22023';
      end if;
    end loop;
  end loop;
  return new;
end $$;
create trigger bind_school_assessment_fields before insert or update of document on public.teaching_plans
for each row execute function private.bind_school_assessment_fields();
revoke all on function private.validate_school_assessment_field_names(),private.bind_school_assessment_fields() from public,anon,authenticated;
