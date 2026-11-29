-- Deploy the compatible reader before applying this cutover. All previous documents are retained.
create function private.start_shared_work_year() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform private.activate_work_year(new.workspace_id,new.id);
  return new;
end $$;
revoke all on function private.start_shared_work_year() from public,anon,authenticated;
create trigger start_shared_work_year after insert on public.academic_years for each row execute function private.start_shared_work_year();
do $cutover$
declare y record; status text;
begin
  for y in select a.workspace_id,a.id from public.academic_years a join public.schools s on s.id=a.workspace_id order by a.id loop
    status:=private.activate_work_year(y.workspace_id,y.id);
    raise notice 'Work year %: %',y.id,status;
  end loop;
end $cutover$;
