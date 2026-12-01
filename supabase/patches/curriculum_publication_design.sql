-- Candidate only; validate against current migration history before applying.
CREATE OR REPLACE FUNCTION private.school_curriculum_publications(target uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.cohort_year desc,rows.applied_on desc,
    rows.confirmed_at desc,rows.version desc,rows.id),'[]')
  from (
    select s.id,p.cohort_year,s.confirmed_at,s.version,s.hours,s.starts_on,s.change_note,s.subject_names,
      p.unit,s.document as design,
      coalesce(s.starts_on,(s.confirmed_at at time zone 'Asia/Seoul')::date) applied_on
    from public.curriculum_design_snapshots s
    join public.curriculum_plans p on p.id=s.plan_id and p.workspace_id=s.workspace_id
    where s.workspace_id=target and private.workspace_role(target) is not null
      and (s.starts_on is null or s.starts_on<=(now() at time zone 'Asia/Seoul')::date)
  ) rows
$function$
;
