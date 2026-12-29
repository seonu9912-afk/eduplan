-- A school broadcast opens an existing shared plan first. Opening a plan does
-- not grant write access or change ownership, publication, or version history.
do $migration$
declare
  body text := pg_catalog.pg_get_functiondef('private.start_teaching_request(uuid,uuid,uuid,integer,uuid)'::regprocedure);
  anchor text := ' grade_limit:=private.lock_workspace_grade_count(target);';
  existing_guard text := 'and not p.archived and private.teaching_plan_write_access(p.id) order by (p.plan_scope=''grade'') desc,p.id limit 1;';
begin
  if body is null or (length(body)-length(replace(body,anchor,'')))/length(anchor)<>1
    or (length(body)-length(replace(body,existing_guard,'')))/length(existing_guard)<>1 then
    raise exception 'Unexpected teaching request scope checks';
  end if;
  body:=replace(body,anchor,$lookup$
 select p.id into existing_id from public.teaching_courses p
  where p.workspace_id=target and p.academic_year_id=year_id
    and p.grade=start_teaching_request.grade and p.subject_id=start_teaching_request.subject_id
    and p.semester in (0,q.semester) and p.visibility='workspace' and not p.archived
    and private.teaching_access(p.id,false)
  order by private.teaching_plan_write_access(p.id) desc,(p.plan_scope='grade') desc,(p.semester=q.semester) desc,p.id limit 1;
 if existing_id is not null then return existing_id; end if;
 grade_limit:=private.lock_workspace_grade_count(target);$lookup$);
  -- Repeat the authorized existing-plan check after the existing creation lock.
  body:=replace(body,existing_guard,$locked$and not p.archived and private.teaching_access(p.id,false)
  order by private.teaching_plan_write_access(p.id) desc,(p.plan_scope='grade') desc,(p.semester=q.semester) desc,p.id limit 1;$locked$);
  execute body;
end $migration$;
