-- Operations can freeze writes to one school year while all readers continue serving it.
alter table private.work_years add column writes_paused boolean not null default false;

create function private.check_work_write_pause() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if exists(select from private.work_years
    where workspace_id=new.workspace_id and academic_year_id=new.academic_year_id and writes_paused) then
    raise exception '이 학년도의 업무 저장을 일시 중지했습니다. 입력을 유지한 뒤 다시 시도하세요.';
  end if;
  return new;
end $$;
revoke all on function private.check_work_write_pause() from public,anon,authenticated;
-- The receipt is in the same transaction as every schedule or settings mutation.
create trigger respect_work_write_pause before insert on private.work_commands
  for each row execute function private.check_work_write_pause();
