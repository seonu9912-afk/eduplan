alter table public.staff_appointments add column if not exists is_department_head boolean not null default false;
alter table public.staff_appointments add constraint staff_head_has_department check (not is_department_head or length(btrim(department))>0);
create unique index staff_one_active_department_head on public.staff_appointments(workspace_id,academic_year_id,department) where is_department_head and status='재직';
create or replace function private.is_work_department_head(target uuid, year_id uuid, dept text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and private.workspace_role(target) is not null and coalesce(dept,'')<>'' and exists(select 1 from public.staff_appointments s where s.workspace_id=target and s.academic_year_id=year_id and s.user_id=auth.uid() and s.status='재직' and s.is_department_head and s.department=dept)
$$;
create or replace function private.is_work_organization_department(target uuid, year_id uuid, dept text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and private.workspace_role(target) is not null and coalesce(dept,'')<>'' and exists(select 1 from public.staff_appointments s where s.workspace_id=target and s.academic_year_id=year_id and s.status in ('재직','배치 예정') and s.department=dept)
$$;
revoke all on function private.is_work_department_head(uuid,uuid,text),private.is_work_organization_department(uuid,uuid,text) from public,anon;
grant execute on function private.is_work_department_head(uuid,uuid,text),private.is_work_organization_department(uuid,uuid,text) to authenticated;
alter policy work_entry_edit on private.work_entries using(private.workspace_role(workspace_id) is not null and deleted_at is null and (created_by=auth.uid() or private.workspace_role(workspace_id)='admin' or private.is_work_department_head(workspace_id,academic_year_id,item->>'department'))) with check(private.workspace_role(workspace_id) is not null and updated_by=auth.uid() and (created_by=auth.uid() or private.workspace_role(workspace_id)='admin' or private.is_work_department_head(workspace_id,academic_year_id,item->>'department')));
do $migration$
declare f text; g text;
begin
 f:=pg_get_functiondef('private.save_staff_appointment_v1(uuid,uuid,uuid,integer,jsonb)'::regprocedure);
 g:=replace(f,'department,duties,homeroom_class_id,employment,status,target_hours,reduction_hours,version)','department,duties,homeroom_class_id,employment,status,target_hours,reduction_hours,version,is_department_head)');
 if g=f then raise exception 'staff insert signature mismatch'; end if; f:=g;
 g:=replace(f,'coalesce(old.version,0)+1)','coalesce(old.version,0)+1, case when length(btrim(payload->>''department''))=0 then false else coalesce((payload->>''is_department_head'')::boolean,case when old.department=payload->>''department'' then old.is_department_head else false end,false) end)');
 if g=f then raise exception 'staff values mismatch'; end if; f:=g;
 g:=replace(f,'version=excluded.version,updated_at=now() returning','version=excluded.version,is_department_head=excluded.is_department_head,updated_at=now() returning');
 if g=f then raise exception 'staff update mismatch'; end if; execute g;
 f:=pg_get_functiondef('private.staff_directory(uuid,uuid)'::regprocedure);
 g:=replace(f,'''department'',department,''duties'',duties,','''department'',department,''duties'',duties,''is_department_head'',is_department_head and status=''재직'',');
 if g=f then raise exception 'directory mismatch'; end if; execute g;
 f:=pg_get_functiondef('public.write_shared_work(uuid,uuid,uuid,jsonb)'::regprocedure);
 g:=replace(f,'member_role<>''admin'' and old.created_by is distinct from who)','member_role<>''admin'' and old.created_by is distinct from who and not private.is_work_department_head(target,year_id,old.item->>''department''))');
 if g=f then raise exception 'work auth mismatch'; end if; f:=g;
 g:=replace(f,'if not (area.departments ? (b->>''department'')) and','if not (area.departments ? (b->>''department'')) and not private.is_work_organization_department(target,year_id,b->>''department'') and');
 if g=f then raise exception 'work department mismatch'; end if; f:=g;
 g:=replace(f,'if b->>''id''<>old.id then','if member_role<>''admin'' and old.created_by is distinct from who and b->>''department'' is distinct from old.item->>''department'' then raise exception ''다른 교원의 일정은 담당 부서를 변경할 수 없습니다.'' using errcode=''42501''; end if; if b->>''id''<>old.id then');
 if g=f then raise exception 'work edit mismatch'; end if; execute g;
end $migration$;
;
