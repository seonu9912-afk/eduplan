-- Preserve the exact common narrative accompanying each newly submitted assessment.
-- NULL version = legacy/lesson; zero = no policy at the actual time of submission.
-- Snapshot text is deliberately copied only at the immutable submission boundary.
alter table private.teaching_submissions
 add column assessment_policy_version integer,
 add column assessment_policy_snapshot jsonb,
 add constraint teaching_submission_policy_snapshot_shape check (
   (assessment_policy_version is null and assessment_policy_snapshot is null)
   or (assessment_policy_version=0 and assessment_policy_snapshot is null)
   or (assessment_policy_version>0 and assessment_policy_snapshot is not null
       and jsonb_typeof(assessment_policy_snapshot)='object')
 );

create function private.pin_school_assessment_policy() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.teaching_courses; pinned_version integer; pinned_policy jsonb;
begin
  if tg_op='UPDATE' then
    if new.assessment_policy_version is distinct from old.assessment_policy_version
       or new.assessment_policy_snapshot is distinct from old.assessment_policy_snapshot
    then raise exception '제출 당시의 공통 평가 방침은 변경할 수 없습니다.' using errcode='42501';end if;
    return new;
  end if;
  if new.scope='lesson' then
    new.assessment_policy_version:=null;new.assessment_policy_snapshot:=null;return new;
  end if;
  if (select auth.uid()) is null or new.submitted_by is distinct from (select auth.uid())
     or not private.teaching_submission_author(new.course_id)
  then raise exception '담당 교사만 계획을 제출할 수 있습니다.' using errcode='42501';end if;
  select * into c from public.teaching_courses where id=new.course_id;
  if c.id is null then raise exception '제출할 수업을 확인하세요.' using errcode='22023';end if;
  select p.version,p.policy into pinned_version,pinned_policy
    from private.school_assessment_policy_versions p
    where p.workspace_id=c.workspace_id and p.academic_year_id=c.academic_year_id
    order by p.version desc limit 1;
  new.assessment_policy_version:=coalesce(pinned_version,0);
  new.assessment_policy_snapshot:=pinned_policy;
  return new;
end $$;

create trigger school_assessment_policy_pin before insert or update of assessment_policy_version,assessment_policy_snapshot
on private.teaching_submissions for each row execute function private.pin_school_assessment_policy();
revoke all on function private.pin_school_assessment_policy() from public,anon,authenticated;

-- Reuse the existing authorized submission reader, never the latest policy.
do $migration$
declare original text; anchor text:='''assessment_rule_version'',s.assessment_rule_version,''status'',s.status';
 replacement text:='''assessment_rule_version'',s.assessment_rule_version,''assessment_policy_version'',s.assessment_policy_version,''assessment_policy_snapshot'',s.assessment_policy_snapshot,''status'',s.status';
begin
  select pg_get_functiondef('private.read_teaching_submission(uuid)'::regprocedure) into original;
  if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1
  then raise exception 'Unexpected submission reader';end if;
  execute replace(original,anchor,replacement);
end $migration$;
