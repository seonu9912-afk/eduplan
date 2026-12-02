-- Prepared schema patch: apply through the normal migration workflow before enabling school menu settings.
-- Existing workspace_read/workspace_update policies restrict reads to members and writes to admins.
alter table public.workspaces add column hidden_menus text[] not null default '{}'
  check (cardinality(hidden_menus)<=7 and array_position(hidden_menus,null) is null
    and hidden_menus <@ array['curriculum','calendar','plans','tasks','timetable','lesson-operations','teaching']::text[]);
grant update(hidden_menus) on public.workspaces to authenticated;
