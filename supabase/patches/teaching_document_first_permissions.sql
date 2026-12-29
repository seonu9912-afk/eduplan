-- Candidate: integrate as a new reviewed migration; do not edit applied history.
-- Permit a linked, active school member to create only their own plan.
-- Existing manager privileges, cross-school scope and all submission checks remain intact.
create or replace function private.guard_teaching_writer() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then return coalesce(new,old); end if;
  if tg_table_name='teaching_courses' then
    if tg_op='INSERT' then
      if private.can_plan(new.workspace_id,'assessment') then return new; end if;
      if private.workspace_role(new.workspace_id)='admin' and new.visibility='workspace' and exists(select 1 from public.schools s where s.id=new.workspace_id) then return new; end if;
      if private.workspace_role(new.workspace_id) is not null and new.owner_id=auth.uid() and new.visibility='private' and new.teacher_id is null then return new; end if;
      if private.workspace_role(new.workspace_id) is not null
        and new.owner_id=auth.uid()
        and exists(select 1 from public.staff_appointments a
          where a.id=new.teacher_id and a.workspace_id=new.workspace_id
            and a.academic_year_id=new.academic_year_id and a.user_id=auth.uid()
            and a.status in ('재직','배치 예정') and a.display_name=new.teacher_name)
      then return new; end if;
    elsif tg_op='UPDATE' then
      if private.teaching_access(old.id,true) then
        if not private.can_plan(old.workspace_id,'assessment') then
          if new.owner_id is distinct from old.owner_id or new.workspace_id is distinct from old.workspace_id
            or new.academic_year_id is distinct from old.academic_year_id then
            raise exception '계획 소유자와 학교 범위를 변경할 수 없습니다.' using errcode='42501';
          end if;
          if old.visibility='private' and new.visibility='workspace' and not (private.workspace_role(old.workspace_id)='admin' and exists(select 1 from public.schools s where s.id=old.workspace_id))
            and not exists(select 1 from public.staff_appointments a where a.id=new.teacher_id and a.workspace_id=new.workspace_id and a.academic_year_id=new.academic_year_id and a.user_id=auth.uid() and a.status in ('재직','배치 예정')) then
            raise exception '학교 공유에는 본인 교원 명부 연결 또는 학교 관리 권한이 필요합니다.' using errcode='42501';
          end if;
          if (new.teacher_id is distinct from old.teacher_id or new.teacher_name is distinct from old.teacher_name)
            and not (old.owner_id=auth.uid() and old.visibility='private' and new.visibility='private' and new.teacher_id is null)
            and not (private.workspace_role(old.workspace_id)='admin' and old.owner_id=auth.uid() and old.visibility='workspace' and new.visibility='workspace')
            and not exists(select 1 from public.staff_appointments a
              where a.id=new.teacher_id and a.workspace_id=new.workspace_id
                and a.academic_year_id=new.academic_year_id and a.user_id=auth.uid()
                and a.status in ('재직','배치 예정') and a.display_name=new.teacher_name)
          then raise exception '본인 교원 명부만 연결할 수 있습니다.' using errcode='42501'; end if;
        end if;
        return new;
      elsif to_jsonb(new)-'version'-'updated_at'=to_jsonb(old)-'version'-'updated_at'
        and private.teaching_plan_write_access(old.id) then return new;
      end if;
    elsif private.teaching_access(old.id,true) then return old;
    end if;
  elsif private.teaching_plan_write_access(coalesce(new.course_id,old.course_id))
    or private.can_plan(coalesce(new.workspace_id,old.workspace_id),'assessment') then
    return coalesce(new,old);
  end if;
  raise exception '담당 수업과 평가계획만 편집할 수 있습니다.' using errcode='42501';
end $$;
revoke all on function private.guard_teaching_writer() from public,anon,authenticated;
