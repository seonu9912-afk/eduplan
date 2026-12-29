-- Version mismatches are application conflicts. PostgreSQL serialization errors signal
-- transient database failures to upstream clients and can trigger unnecessary retries.
do $migration$
declare
  definition text := pg_get_functiondef('public.write_shared_work(uuid,uuid,uuid,jsonb)'::regprocedure);
  old_code constant text := 'using errcode=''40001''';
  conflict_code constant text := 'using errcode=''PT409''';
begin
  if (length(definition)-length(replace(definition,old_code,''))) <> 2*length(old_code) then
    raise exception 'Unexpected work version guards';
  end if;
  execute replace(definition,old_code,conflict_code);
end $migration$;
