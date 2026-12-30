begin read only;
do $verify$
begin
  if exists(select from auth.users) or exists(select from public.profiles)
     or exists(select from public.workspaces) or exists(select from public.schools)
     or exists(select from public.academic_years) or exists(select from public.curriculum_plans)
     or exists(select from public.staff_appointments) or exists(select from public.staffing_scenarios)
     or exists(select from public.timetable_documents) or exists(select from storage.objects)
  then raise exception 'Expected a new, empty workspace'; end if;
  if exists(select from pg_class where relnamespace='public'::regnamespace
      and relname in ('workspaces','profiles','staff_appointments','staffing_scenarios','curriculum_plans','timetable_documents')
      and not relrowsecurity)
  then raise exception 'Expected RLS on protected tables'; end if;
end
$verify$;
rollback;
