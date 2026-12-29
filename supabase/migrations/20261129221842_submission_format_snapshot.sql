-- Pin actual output format, including legacy course/default fallback.
-- Legacy submissions have NULL in all new fields and are never backfilled.
alter table private.teaching_submissions
 add column teaching_format_version integer,
 add column teaching_format_source text,
 add column teaching_format_snapshot jsonb,
 add constraint teaching_submission_format_snapshot_shape check (
 case when teaching_format_version is null then teaching_format_source is null and teaching_format_snapshot is null
 else teaching_format_version>=0 and teaching_format_source is not null
      and teaching_format_source in ('school','course','default')
      and (teaching_format_source<>'school' or teaching_format_version>0)
      and teaching_format_snapshot is not null and jsonb_typeof(teaching_format_snapshot)='object'
 end
 );

-- This v1 fallback matches defaultReportFormat() at the time of this migration.
-- Keep this literal unchanged when the live default evolves; new defaults require a migration.
create function private.default_teaching_submission_format_v1() returns jsonb
language sql immutable security invoker set search_path='' as $$
 select $format${"version":1,"name":"학교 제출용 기본 서식","lesson_title":"교수학습 및 평가 운영 계획","assessment_title":"평가 운영 계획","lesson_orientation":"landscape","assessment_orientation":"portrait","lesson_columns":[{"key":"month","label":"월","width":3,"enabled":true},{"key":"week","label":"주","width":3,"enabled":true},{"key":"day","label":"일","width":6,"enabled":true},{"key":"title","label":"단원명","width":10,"enabled":true},{"key":"standards","label":"성취기준","width":18,"enabled":true},{"key":"content","label":"평가요소","width":15,"enabled":true},{"key":"method","label":"수업방법(재구성)","width":9,"enabled":true},{"key":"assessment_method","label":"평가방법","width":9,"enabled":true},{"key":"alignment","label":"수업-평가 연계 주안점","width":19,"enabled":true},{"key":"note","label":"비고","width":8,"enabled":true},{"key":"lessons","label":"차시","width":4,"enabled":false}],"sections":[{"key":"purpose","title":"Ⅰ. 평가 목적 및 방향","enabled":true},{"key":"policy","title":"Ⅱ. 평가 방침 및 유의사항","enabled":true},{"key":"criteria","title":"Ⅲ. 평가 기준","enabled":true},{"key":"semester_levels","title":"Ⅳ. 학기 단위 성취수준","enabled":true},{"key":"overview","title":"Ⅴ. 평가의 종류와 반영비율","enabled":true},{"key":"details","title":"Ⅵ. 수행평가 세부 계획","enabled":true},{"key":"additional","title":"Ⅶ. 추가 사항","enabled":true}],"footer":""}$format$::jsonb
$$;
revoke all on function private.default_teaching_submission_format_v1() from public,anon,authenticated;

create function private.pin_teaching_submission_format() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.teaching_courses; v public.teaching_plan_versions; school_version integer; school_settings jsonb; selected_format jsonb;
begin
  if tg_op='UPDATE' then
    if new.teaching_format_version is distinct from old.teaching_format_version
       or new.teaching_format_source is distinct from old.teaching_format_source
       or new.teaching_format_snapshot is distinct from old.teaching_format_snapshot
    then raise exception '제출 당시의 출력 양식은 변경할 수 없습니다.' using errcode='42501';end if;
    return new;
  end if;
  if (select auth.uid()) is null or new.submitted_by is distinct from (select auth.uid())
     or not private.teaching_submission_author(new.course_id)
  then raise exception '담당 교사만 계획을 제출할 수 있습니다.' using errcode='42501';end if;
  select * into c from public.teaching_courses where id=new.course_id;
  select * into v from public.teaching_plan_versions where course_id=new.course_id and version=new.version;
  if c.id is null or v.course_id is null then raise exception '제출할 저장본을 확인하세요.' using errcode='22023';end if;
  -- The settings writer locks this same year row FOR UPDATE. A share lock
  -- keeps the chosen template stable across a multi-scope submission.
  perform 1 from public.academic_years y where y.id=c.academic_year_id and y.workspace_id=c.workspace_id for share;
  if not found then raise exception '학교와 학년도를 확인하세요.' using errcode='22023';end if;
  select t.version,t.settings into school_version,school_settings from private.school_teaching_format_versions t
   where t.workspace_id=c.workspace_id and t.academic_year_id=c.academic_year_id order by t.version desc limit 1;
  new.teaching_format_version:=coalesce(school_version,0);
  selected_format:=nullif(school_settings->'format','null'::jsonb);
  if selected_format is not null then
    new.teaching_format_source:='school';
  else
    selected_format:=nullif(v.document->'report'->'format','null'::jsonb);
    if selected_format is not null then new.teaching_format_source:='course';
    else new.teaching_format_source:='default';selected_format:=private.default_teaching_submission_format_v1();end if;
  end if;
  perform private.validate_school_teaching_format(jsonb_build_object('schema_version',1,'format',selected_format));
  new.teaching_format_snapshot:=selected_format;
  return new;
end $$;
create trigger teaching_submission_format_pin before insert or update of teaching_format_version,teaching_format_source,teaching_format_snapshot
 on private.teaching_submissions for each row execute function private.pin_teaching_submission_format();
revoke all on function private.pin_teaching_submission_format() from public,anon,authenticated;

do $migration$
declare original text; anchor text:='''assessment_policy_snapshot'',s.assessment_policy_snapshot,''status'',s.status';
 replacement text:='''assessment_policy_snapshot'',s.assessment_policy_snapshot,''teaching_format_version'',s.teaching_format_version,''teaching_format_source'',s.teaching_format_source,''teaching_format_snapshot'',s.teaching_format_snapshot,''status'',s.status';
begin
 select pg_get_functiondef('private.read_teaching_submission(uuid)'::regprocedure) into original;
 if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 then raise exception 'Unexpected submission reader';end if;
 execute replace(original,anchor,replacement);
end $migration$;
