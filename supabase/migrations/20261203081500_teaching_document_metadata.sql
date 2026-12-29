-- Displayed document fields are never used for school grouping or access checks.
alter table public.teaching_courses
  add column if not exists header_values jsonb not null default '{}'::jsonb,
  add column if not exists header_layout jsonb;

do $metadata$
declare
  body text:=pg_catalog.pg_get_functiondef('private.validate_teaching_template_catalog(jsonb)'::regprocedure);
  old_schema text;
  shape text;
  anchor text:='"schema_version":{"const":1}';
  fields jsonb:='{"type":"array","minItems":1,"maxItems":20,"items":{"type":"object","additionalProperties":false,"required":["id","label","width"],"properties":{"id":{"type":"string","pattern":"^(school|grade|subject|hours|teachers|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$"},"label":{"type":"string","minLength":1,"maxLength":30,"pattern":"[^ ]"},"width":{"type":"integer","minimum":64,"maximum":480}}}}'::jsonb;
  new_schema jsonb;
  guard text:=E'\nbegin\n';
begin
  old_schema:=split_part(body,'$schema$',2);
  if coalesce(old_schema,'')='' or (old_schema::jsonb)->'properties' is null
    or (length(body)-length(replace(body,guard,'')))/length(guard)<>1 then
    raise exception 'Unexpected teaching template validator';
  end if;
  new_schema:=jsonb_set(old_schema::jsonb,'{properties,headerFields}',fields);
  body:=replace(body,'$schema$'||old_schema||'$schema$','$schema$'||new_schema::text||'$schema$');
  execute replace(body,guard,$guard$
begin
  if jsonb_typeof(payload->'headerFields')='array' and exists (
    select 1 from jsonb_array_elements(payload->'headerFields') item
    group by item->>'id' having count(*)>1
  ) then raise exception '중복된 기본 정보 항목입니다.' using errcode='22023'; end if;
$guard$);

  select pg_catalog.pg_get_constraintdef(oid) into shape
    from pg_catalog.pg_constraint where conrelid='private.teaching_template_catalog_versions'::regclass
    and conname='teaching_template_catalog_shape';
  if shape is null or (length(shape)-length(replace(shape,anchor,'')))/length(anchor)<>1 then
    raise exception 'Unexpected teaching template catalog constraint';
  end if;
  shape:=replace(shape,anchor,'"headerFields":'||fields::text||','||anchor);
  shape:=regexp_replace(shape,'(^|[^.[:alnum:]_])jsonb_matches_schema\(', '\1extensions.jsonb_matches_schema(', 'g');
  alter table private.teaching_template_catalog_versions drop constraint teaching_template_catalog_shape;
  execute 'alter table private.teaching_template_catalog_versions add constraint teaching_template_catalog_shape '||shape;
end $metadata$;

create function private.teaching_header_layout(c public.teaching_courses) returns jsonb
language sql stable set search_path='' as $$
  select coalesce(c.header_layout,(
    select v.settings->'headerFields'
    from private.teaching_template_catalog_versions v
    where v.workspace_id=c.workspace_id and v.academic_year_id=c.academic_year_id
    and v.version=coalesce(
      (select q.source_version from private.teaching_writing_request_documents r
       join private.teaching_writing_requests q on q.id=r.request_id
       where r.course_id=c.id and q.workspace_id=c.workspace_id and q.academic_year_id=c.academic_year_id),
      (select (d.payload->'source'->>'sourceVersion')::integer
       from private.dynamic_teaching_drafts d where d.course_id=c.id
       and d.payload->'source'->>'sourceVersion' is not null order by d.semester limit 1),
      (select max(latest.version) from private.teaching_template_catalog_versions latest
       where latest.workspace_id=c.workspace_id and latest.academic_year_id=c.academic_year_id)
    )
  ),'[{"id":"school","label":"학교","width":145},{"id":"grade","label":"학년","width":80},{"id":"subject","label":"교과","width":130},{"id":"hours","label":"편성 시수","width":115},{"id":"teachers","label":"지도교사","width":165}]'::jsonb)
$$;
revoke all on function private.teaching_header_layout(public.teaching_courses) from public,anon,authenticated;

create function private.read_teaching_document_header(target_course uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare c public.teaching_courses;
begin
  if auth.uid() is null or not private.teaching_access(target_course,false) then
    raise exception '문서 기본 정보를 조회할 권한이 없습니다.' using errcode='42501';
  end if;
  select * into c from public.teaching_courses where id=target_course;
  return jsonb_build_object('layout',private.teaching_header_layout(c),'values',c.header_values);
end $$;

create function private.save_teaching_document_header(target_course uuid, expected_version int, values_to_save jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare c public.teaching_courses; layout jsonb; next_values jsonb;
begin
  if auth.uid() is null or not private.teaching_access(target_course,true) then
    raise exception '문서 기본 정보를 편집할 권한이 없습니다.' using errcode='42501';
  end if;
  select * into c from public.teaching_courses where id=target_course for update;
  if c.id is null or c.archived or not private.teaching_access(target_course,true) then
    raise exception '문서 기본 정보를 편집할 권한이 없습니다.' using errcode='42501';
  end if;
  if c.version is distinct from expected_version then
    raise exception '문서가 변경되었습니다. 최신 버전을 확인하세요.' using errcode='40001';
  end if;
  if jsonb_typeof(values_to_save) is distinct from 'object' or octet_length(values_to_save::text)>16000 then
    raise exception '문서 기본 정보 형식을 확인하세요.' using errcode='22023';
  end if;
  layout:=private.teaching_header_layout(c);
  if exists(select 1 from jsonb_each(values_to_save) v
    where v.key='school' or jsonb_typeof(v.value)<>'string' or length(v.value#>>'{}')>200
      or not exists(select 1 from jsonb_array_elements(layout) f where f->>'id'=v.key)
  ) then raise exception '문서 기본 정보 항목 또는 값을 확인하세요.' using errcode='22023'; end if;
  if coalesce(values_to_save->>'hours','')<>'' and (case
      when (values_to_save->>'hours') ~ '^[0-9]{1,5}([.][0-9]{1,2})?$' then (values_to_save->>'hours')::numeric>10000
      else true end)
    then raise exception '편성 시수는 0~10000 사이로 입력하세요.' using errcode='22023'; end if;
  next_values:=c.header_values||values_to_save;
  if next_values=c.header_values then return c.version; end if;
  update public.teaching_courses
    set header_values=next_values,header_layout=layout,version=c.version+1,updated_at=now()
    where id=c.id;
  perform private.teaching_record_revision(c.id,'문서 기본 정보 저장');
  return c.version+1;
end $$;

create function public.read_teaching_document_header(target_course uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select private.read_teaching_document_header(target_course)$$;
create function public.save_teaching_document_header(target_course uuid, expected_version int, values_to_save jsonb) returns integer
language sql security invoker set search_path='' as $$select private.save_teaching_document_header(target_course, expected_version, values_to_save)$$;

revoke all on function private.read_teaching_document_header(uuid),public.read_teaching_document_header(uuid),
  private.save_teaching_document_header(uuid,int,jsonb),public.save_teaching_document_header(uuid,int,jsonb) from public,anon,authenticated;
grant execute on function private.read_teaching_document_header(uuid),public.read_teaching_document_header(uuid),
  private.save_teaching_document_header(uuid,int,jsonb),public.save_teaching_document_header(uuid,int,jsonb) to authenticated;
