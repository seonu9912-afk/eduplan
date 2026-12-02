-- Keep the shared revision and the dynamic table in one transaction. No update
-- or backfill touches a historical submission or a legacy plan on installation.
create function private.carry_dynamic_lesson_revision() returns trigger
language plpgsql security definer set search_path='' as $$
declare saved jsonb;
begin
 select v.course_snapshot->'dynamic_lesson' into saved
 from public.teaching_plan_versions v
 where v.course_id=new.course_id and v.version<new.version
   and v.document->'units'=new.document->'units'
 order by v.version desc limit 1;
 if saved is not null then new.course_snapshot:=new.course_snapshot||jsonb_build_object('dynamic_lesson',saved); end if;
 return new;
end $$;
create trigger carry_dynamic_lesson_revision before insert on public.teaching_plan_versions
for each row execute function private.carry_dynamic_lesson_revision();
revoke all on function private.carry_dynamic_lesson_revision() from public,anon,authenticated;

create function private.save_dynamic_lesson_release(target_course uuid,term integer,expected_version integer,expected_draft integer,payload jsonb,projected_units jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.teaching_courses%rowtype; doc jsonb; saved jsonb; next_version integer; tables jsonb; prior_tables jsonb;
begin
 if auth.uid() is null or not coalesce(private.teaching_plan_write_access(target_course),false) then
   raise exception '담당 계획 저장 권한이 없습니다.' using errcode='42501';
 end if;
 select * into c from public.teaching_courses where id=target_course for update;
 if not found or c.archived or c.version is distinct from expected_version then
   raise exception '계획이 변경되었습니다. 다시 불러오세요.' using errcode='40001';
 end if;
 select p.document into strict doc from public.teaching_plans p where p.course_id=c.id;
 select v.course_snapshot->'dynamic_lesson' into prior_tables from public.teaching_plan_versions v
   where v.course_id=c.id and v.version=c.version;
 saved:=private.save_dynamic_teaching_draft(target_course,term,expected_draft,payload);
 if jsonb_typeof(projected_units) is distinct from 'array' then
   raise exception '교수학습계획 행을 확인하세요.' using errcode='22023';
 end if;
 doc:=jsonb_set(doc,'{units}',projected_units);
 doc:=jsonb_set(doc,'{lesson_status}','"작성 중"');
 next_version:=private.save_teaching_plan(target_course,expected_version,doc,false);
 select jsonb_agg(entry order by entry->>'semester') into tables
 from (select entry from jsonb_array_elements(coalesce(prior_tables,'[]'::jsonb)) entry
  where entry->>'semester'<>term::text
  union all select jsonb_build_object('semester',term,'table',payload->'table','references',
    (select coalesce(jsonb_agg(jsonb_build_object('id',ref.id,'label',ref.label) order by ref.id),'[]'::jsonb)
     from (
       select a.id::text id,concat_ws(' ',a.code,a.content) label
       from public.achievement_standards a where a.workspace_id=c.workspace_id
       union
       select item->>'id',coalesce(item->>'name','') from jsonb_array_elements(doc->'evaluations') e
       cross join lateral jsonb_array_elements(e->'items') item where e->>'semester'=term::text
     ) ref
     where exists(select 1 from jsonb_array_elements(payload->'table'->'rows') r
       cross join lateral jsonb_each(r->'cells') k
       where jsonb_typeof(k.value->'ids')='array' and (k.value->'ids') ? ref.id)
    ))) as t;
 update public.teaching_plan_versions
 set course_snapshot=course_snapshot||jsonb_build_object('dynamic_lesson',tables)
 where course_id=c.id and version=next_version;
 return jsonb_build_object('draft',saved,'course_version',next_version,'tables',tables,
  'document',(select document from public.teaching_plans where course_id=c.id));
end $$;
create function public.save_dynamic_lesson_release(target_course uuid,term integer,expected_version integer,expected_draft integer,payload jsonb,projected_units jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select private.save_dynamic_lesson_release(target_course,term,expected_version,expected_draft,payload,projected_units)
$$;
revoke all on function private.save_dynamic_lesson_release(uuid,integer,integer,integer,jsonb,jsonb),public.save_dynamic_lesson_release(uuid,integer,integer,integer,jsonb,jsonb) from public,anon,authenticated;
grant execute on function private.save_dynamic_lesson_release(uuid,integer,integer,integer,jsonb,jsonb),public.save_dynamic_lesson_release(uuid,integer,integer,integer,jsonb,jsonb) to authenticated;
create function private.visible_dynamic_lesson_tables(tables jsonb) returns jsonb
language sql immutable set search_path='' as $$
 select jsonb_agg(entry || jsonb_build_object('table', (entry->'table')||
   jsonb_build_object('retiredColumns','[]'::jsonb,'retiredRows','[]'::jsonb,'rows',
     (select coalesce(jsonb_agg(row || jsonb_build_object('cells',
       (select coalesce(jsonb_object_agg(k.key,k.value),'{}'::jsonb) from jsonb_each(row->'cells') k
        where exists(select 1 from jsonb_array_elements(entry->'table'->'columns') col where col->>'id'=k.key))
     ) order by n),'[]'::jsonb) from jsonb_array_elements(entry->'table'->'rows') with ordinality as r(row,n))
   )) order by entry->>'semester')
 from jsonb_array_elements(tables) entry
$$;
revoke all on function private.visible_dynamic_lesson_tables(jsonb) from public,anon,authenticated;
do $migration$
declare body text; anchor text:='''report'',v.document->''report'',';
begin
 select pg_get_functiondef('private.read_teaching_submission(uuid)'::regprocedure) into body;
 if body is null or (length(body)-length(replace(body,anchor,'')))/length(anchor)<>1 then
  raise exception 'Unexpected teaching submission reader';
 end if;
 execute replace(body,anchor,anchor||'''dynamic_lesson'',case when s.scope=''lesson'' then private.visible_dynamic_lesson_tables(v.course_snapshot->''dynamic_lesson'') end,');
end $migration$;

create function private.read_dynamic_lesson_release(target_course uuid,expected_version integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(private.teaching_access(target_course,false),false) then
  raise exception '담당 계획 조회 권한이 없습니다.' using errcode='42501';
 end if;
 return coalesce((select v.course_snapshot->'dynamic_lesson'
   from public.teaching_plan_versions v where v.course_id=target_course and v.version=expected_version),'[]'::jsonb);
end $$;
create function public.read_dynamic_lesson_release(target_course uuid,expected_version integer)
returns jsonb language sql stable security invoker set search_path='' as $$
 select private.read_dynamic_lesson_release(target_course,expected_version)
$$;
revoke all on function private.read_dynamic_lesson_release(uuid,integer),public.read_dynamic_lesson_release(uuid,integer) from public,anon,authenticated;
grant execute on function private.read_dynamic_lesson_release(uuid,integer),public.read_dynamic_lesson_release(uuid,integer) to authenticated;

-- Plans authored before school template distribution must keep their existing
-- data instead of being overwritten by newly distributed blank rows.
do $migration$
declare body text; anchor text:='if assignment is not null then';
begin
 select pg_get_functiondef('private.save_dynamic_teaching_draft(uuid,integer,integer,jsonb)'::regprocedure) into body;
 if body is null or (length(body)-length(replace(body,anchor,'')))/length(anchor)<>1 then
  raise exception 'Unexpected dynamic draft writer';
 end if;
 execute replace(body,anchor,$replacement$if assignment is not null and not (
   source='null'::jsonb and exists (
    select 1 from public.teaching_plans p
    cross join lateral jsonb_array_elements(p.document->'units') u
    where p.course_id=course.id and btrim(coalesce(u->>'title',''))<>''
   )
  ) then$replacement$);
end $migration$;
