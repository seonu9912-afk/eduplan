-- A linked assessment may change independently of the lesson table. Carry the
-- saved table into the new revision, removing only missing assessment links.
-- Do not rewrite any stored plan versions or existing submissions.
create function private.dynamic_lesson_unit_contents(units jsonb) returns jsonb
language sql immutable strict set search_path='' as $$
 select coalesce(jsonb_agg(unit - 'assessment_links' order by ordinal),'[]'::jsonb)
 from jsonb_array_elements(units) with ordinality u(unit,ordinal)
$$;

create function private.refresh_dynamic_lesson_assessments(tables jsonb, doc jsonb) returns jsonb
language sql immutable strict set search_path='' as $$
 select jsonb_agg(p.plan || jsonb_build_object(
  'table',p.plan->'table'||jsonb_build_object('rows',r.active_rows,'retiredRows',r.retired_rows),
  'references',refs.entries) order by p.ordinal)
 from jsonb_array_elements(tables) with ordinality p(plan,ordinal)
 cross join lateral (
  select coalesce(jsonb_object_agg(i.item->>'id', to_jsonb(coalesce(nullif(i.item->>'name',''),'이름 없음'))),'{}'::jsonb) as labels
  from jsonb_array_elements(doc->'evaluations') e
  cross join lateral jsonb_array_elements(e->'items') i(item)
  where e->>'semester'=p.plan->>'semester'
 ) current_eval
 cross join lateral (
  select coalesce(jsonb_object_agg(col->>'id',col->'type'),'{}'::jsonb) as types
  from jsonb_array_elements((p.plan->'table'->'columns')||(p.plan->'table'->'retiredColumns')) col
 ) columns
 cross join lateral (
  select
   coalesce(jsonb_agg(t.row order by t.ordinal) filter(where not t.retired),'[]'::jsonb) as active_rows,
   coalesce(jsonb_agg(t.row order by t.ordinal) filter(where t.retired),'[]'::jsonb) as retired_rows
  from (
   select (row.value || jsonb_build_object('cells',cells.updated)) as row, row.ordinal, kind.retired
   from (values (false,'rows'),(true,'retiredRows')) kind(retired,key)
   cross join lateral jsonb_array_elements(p.plan->'table'->kind.key) with ordinality row(value,ordinal)
   cross join lateral (
    select coalesce(jsonb_object_agg(cell.key,case
      when columns.types->>cell.key='assessment' and jsonb_typeof(cell.value->'ids')='array' then
       jsonb_set(cell.value,'{ids}',(select coalesce(jsonb_agg(id.value order by id.ordinal),'[]'::jsonb)
        from jsonb_array_elements_text(cell.value->'ids') with ordinality id(value,ordinal)
        where current_eval.labels ? id.value),false)
      else cell.value end),'{}'::jsonb) as updated
    from jsonb_each(row.value->'cells') cell
   ) cells
  ) t
 ) r
 cross join lateral (
  select coalesce(jsonb_agg(jsonb_build_object('id',known.id,'label',known.label) order by known.id),'[]'::jsonb) as entries
  from (
   select distinct on (selected.id) selected.id, coalesce(current_eval.labels->>selected.id, selected.previous) as label
   from (
    select cell_id.id, columns.types->>cell.key as column_type, old.ref->>'label' as previous
    from jsonb_array_elements(r.active_rows) active
    cross join lateral jsonb_each(active->'cells') cell
    cross join lateral jsonb_array_elements_text(case when jsonb_typeof(cell.value->'ids')='array' then cell.value->'ids' else '[]'::jsonb end) cell_id(id)
    left join lateral (select ref from jsonb_array_elements(p.plan->'references') ref where ref->>'id'=cell_id.id limit 1) old on true
    where exists(select 1 from jsonb_array_elements(p.plan->'table'->'columns') col where col->>'id'=cell.key)
   ) selected
   where (selected.column_type='assessment' and current_eval.labels ? selected.id)
     or (selected.column_type<>'assessment' and selected.previous is not null)
   order by selected.id, (selected.column_type='assessment') desc
  ) known
 ) refs
$$;

create function private.find_compatible_dynamic_lesson(target_course uuid, through_version integer, doc jsonb) returns jsonb
language sql stable strict set search_path='' as $$
 select private.refresh_dynamic_lesson_assessments(v.course_snapshot->'dynamic_lesson',doc)
 from public.teaching_plan_versions v
 where v.course_id=target_course and v.version<=through_version
   and jsonb_typeof(v.course_snapshot->'dynamic_lesson')='array'
   and private.dynamic_lesson_unit_contents(v.document->'units')=private.dynamic_lesson_unit_contents(doc->'units')
 order by v.version desc limit 1
$$;

create or replace function private.carry_dynamic_lesson_revision() returns trigger
language plpgsql security definer set search_path='' as $$
declare saved jsonb;
begin
 saved:=private.find_compatible_dynamic_lesson(new.course_id,new.version-1,new.document);
 if saved is not null then new.course_snapshot:=new.course_snapshot||jsonb_build_object('dynamic_lesson',saved); end if;
 return new;
end $$;

-- Current drafts can also recover from assessment edits made just before this
-- fix. The original snapshot, if any, is left intact on historical versions.
create or replace function private.read_dynamic_lesson_release(target_course uuid,expected_version integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(private.teaching_access(target_course,false),false) then
  raise exception '담당 계획 조회 권한이 없습니다.' using errcode='42501';
 end if;
 return coalesce((select case when v.version=c.version
   then private.find_compatible_dynamic_lesson(v.course_id,v.version,v.document)
   else v.course_snapshot->'dynamic_lesson' end
   from public.teaching_plan_versions v join public.teaching_courses c on c.id=v.course_id
   where v.course_id=target_course and v.version=expected_version),'[]'::jsonb);
end $$;

do $migration$
declare body text; anchor text:=$anchor$ select v.course_snapshot->'dynamic_lesson' into prior_tables from public.teaching_plan_versions v
   where v.course_id=c.id and v.version=c.version;$anchor$;
begin
 select pg_get_functiondef('private.save_dynamic_lesson_release(uuid,integer,integer,integer,jsonb,jsonb)'::regprocedure) into body;
 if body is null or (length(body)-length(replace(body,anchor,'')))/length(anchor)<>1 then
  raise exception 'Unexpected dynamic lesson writer';
 end if;
 execute replace(body,anchor,' prior_tables:=private.find_compatible_dynamic_lesson(c.id,c.version,doc);');
end $migration$;

-- Freeze the resolved output when a lesson is submitted, including from a
-- still-current revision created before this fix. Leave every old submission
-- on its original stored version snapshot.
alter table private.teaching_submissions add column dynamic_lesson_snapshot jsonb;
create function private.pin_dynamic_lesson_submission() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.scope='lesson' then
  select private.visible_dynamic_lesson_tables(
   private.find_compatible_dynamic_lesson(v.course_id,v.version,v.document))
   into new.dynamic_lesson_snapshot
  from public.teaching_plan_versions v where v.course_id=new.course_id and v.version=new.version;
 end if;
 return new;
end $$;
create trigger pin_dynamic_lesson_submission before insert on private.teaching_submissions
for each row execute function private.pin_dynamic_lesson_submission();

do $migration$
declare body text; anchor text:=$anchor$private.visible_dynamic_lesson_tables(v.course_snapshot->'dynamic_lesson')$anchor$;
begin
 select pg_get_functiondef('private.read_teaching_submission(uuid)'::regprocedure) into body;
 if body is null or (length(body)-length(replace(body,anchor,'')))/length(anchor)<>1 then
  raise exception 'Unexpected teaching submission reader';
 end if;
 execute replace(body,anchor,'coalesce(s.dynamic_lesson_snapshot,'||anchor||')');
end $migration$;

revoke all on function
 private.dynamic_lesson_unit_contents(jsonb),
 private.refresh_dynamic_lesson_assessments(jsonb,jsonb),
 private.find_compatible_dynamic_lesson(uuid,integer,jsonb),
 private.pin_dynamic_lesson_submission()
 from public,anon,authenticated;
