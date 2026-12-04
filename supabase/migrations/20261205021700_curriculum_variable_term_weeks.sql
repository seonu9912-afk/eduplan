-- Expand only the existing week validation; retain the save RPC and its security contract.
do $migration$
declare
  definition text := pg_get_functiondef('private.curriculum_design_save(uuid,integer,integer,jsonb)'::regprocedure);
  old_rule text := $old$coalesce(rule->>'count','') not in ('16','17')$old$;
  new_rule text := $new$(jsonb_typeof(rule->'count') is distinct from 'number' or coalesce(rule->>'count','') !~ '^([1-9]|[1-4][0-9]|5[0-2])$')$new$;
  old_basis text := 'basis_weeks not in (16,17)';
  new_basis text := 'basis_weeks not between 1 and 52';
begin
  if position(old_rule in definition) = 0 or position(old_basis in definition) = 0 then
    raise exception 'Existing curriculum week validation differs; review before migrating';
  end if;
  definition := replace(definition, old_rule, new_rule);
  definition := replace(definition, old_basis, new_basis);
  definition := replace(definition, '기준 주수는 16주 또는 17주이며 확정 상태가 필요합니다.', '기준 주수는 1~52 사이의 정수이며 확정 상태가 필요합니다.');
  definition := replace(definition, '기준 주수는 16주 또는 17주여야 합니다.', '기준 주수는 1~52 사이의 정수여야 합니다.');
  execute definition;
end;
$migration$;
