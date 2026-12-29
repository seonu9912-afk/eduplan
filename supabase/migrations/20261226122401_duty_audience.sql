-- A position holds appointment IDs from its own snapshot. Match by the stable
-- school teacher identity, but return only currently eligible recipients.
create or replace function private.school_task_audience(target uuid, year_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  with current_book as (
    select positions from private.duty_revisions where workspace_id=target
      and starts_on <= (now() at time zone 'Asia/Seoul')::date
    order by starts_on desc,revision desc limit 1
  ), assigned as (
    select distinct prev.teacher_id,pos->>'department' department
    from current_book b cross join lateral jsonb_array_elements(b.positions) pos
    cross join lateral jsonb_array_elements_text(pos->'people') person
    join public.staff_appointments prev on prev.workspace_id=target and prev.id=person::uuid
    where pos->>'department'<>''
  ), staff as (
    select s.*,a.is_department_head,
      case when exists(select from current_book) then
        array(select x.department from assigned x where x.teacher_id=s.teacher_id order by 1)
        else array[s.department] end as departments
    from private.school_task_staff(target,year_id) s
    join public.staff_appointments a on a.workspace_id=target and a.academic_year_id=year_id
      and a.teacher_id=s.teacher_id and a.user_id=s.user_id
  )
  select case when exists(select from staff where user_id=auth.uid()) then
    coalesce((select jsonb_agg(to_jsonb(s) order by s.display_name,s.teacher_id) from staff s),'[]'::jsonb)
    else '[]'::jsonb end
$$;
