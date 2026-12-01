CREATE OR REPLACE FUNCTION private.save_bell_schedule(target uuid, label text, schedule_kind text, rows jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare new_id uuid; r jsonb; last_end time; seq integer:=0;
begin
 if auth.uid() is null or not private.can_plan(target,'timetable') then raise exception '시정표 관리 권한이 없습니다.'; end if;
 if jsonb_typeof(rows) is distinct from 'array' or jsonb_array_length(rows) not between 1 and 40 then raise exception '시정표 교시 목록을 확인하세요.'; end if;
 if not exists(select 1 from jsonb_array_elements(rows) as lesson_row(value) where lesson_row.value->>'type'='lesson') then raise exception '수업 교시가 필요합니다.'; end if;
 insert into public.bell_schedules(workspace_id,name,kind,created_by) values(target,btrim(label),schedule_kind,auth.uid()) returning id into new_id;
 for r in select value from jsonb_array_elements(rows) loop
  if coalesce(r->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(r->>'end','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
   or (r->>'start')::time<last_end then raise exception '시정표 시각이 잘못되었거나 겹칩니다.'; end if;
  if r->>'type'='lesson' and (r->>'period') is null then raise exception '수업 교시를 지정하세요.'; end if;
  insert into public.bell_periods values(new_id,seq,case when r->>'type'='lesson' then (r->>'period')::integer end,r->>'type',coalesce(r->>'label',''),(r->>'start')::time,(r->>'end')::time);
  seq:=seq+1;last_end:=(r->>'end')::time;
 end loop;
 return new_id;
end $function$;
