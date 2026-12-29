-- Candidate patch; not applied to any persistent database. Review before migration.
CREATE OR REPLACE FUNCTION private.guard_planning_domain()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  target uuid;
  area text := tg_argv[0];
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  target := coalesce(new.workspace_id, old.workspace_id);

  if tg_table_name = 'annual_academic_plans' then
    if tg_op = 'INSERT' and private.can_plan(target, 'plans') then
      return new;
    end if;
    if tg_op = 'UPDATE' then
      -- An unchanged calendar save must not require unrelated work-plan permission.
      if new.document is not distinct from old.document
        and new.calendar_confirmation is not distinct from old.calendar_confirmation
        and private.can_plan(target, 'calendar') then
        return new;
      end if;
      if new.calendar_confirmation is not distinct from old.calendar_confirmation
        and (new.document - 'business' - 'departments' - 'workSettings')
          = (old.document - 'business' - 'departments' - 'workSettings') then
        area := 'plans';
      end if;
    end if;
  end if;

  if not private.can_plan(target, area) then
    raise exception '이 계획의 업무별 수정 권한이 없습니다.' using errcode='42501';
  end if;
  return coalesce(new, old);
end
$function$
;
