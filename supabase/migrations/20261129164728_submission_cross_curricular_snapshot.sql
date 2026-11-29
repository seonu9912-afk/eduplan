-- Preserve the cross-curricular settings applicable to a lesson submission.
-- Existing immutable unit/version and class snapshots already contain the allocation rows.
alter table private.teaching_submissions
 add column cross_curricular_version integer,
 add column cross_curricular_snapshot jsonb,
 add constraint teaching_submission_cross_curricular_snapshot_shape check (
 case when cross_curricular_version is null then cross_curricular_snapshot is null
 when scope<>'lesson' then false
 when cross_curricular_version=0 then cross_curricular_snapshot is null
 else cross_curricular_version>0 and cross_curricular_snapshot is not null and jsonb_typeof(cross_curricular_snapshot)='object' end
 );
create function private.pin_teaching_submission_cross_curricular() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.teaching_courses; saved_version integer; saved_settings jsonb;
begin
 if tg_op='UPDATE' then
  if new.cross_curricular_version is distinct from old.cross_curricular_version or new.cross_curricular_snapshot is distinct from old.cross_curricular_snapshot
  then raise exception '제출 당시 범교과 운영 기준은 변경할 수 없습니다.' using errcode='42501';end if;
  return new;
 end if;
 if (select auth.uid()) is null or new.submitted_by is distinct from (select auth.uid()) or not private.teaching_submission_author(new.course_id)
 then raise exception '담당 교사만 계획을 제출할 수 있습니다.' using errcode='42501';end if;
 new.cross_curricular_version:=null;new.cross_curricular_snapshot:=null;
 if new.scope<>'lesson' then return new;end if;
 select * into c from public.teaching_courses where id=new.course_id;
 if c.id is null or not exists(select 1 from public.teaching_plan_versions v where v.course_id=c.id and v.version=new.version)
 then raise exception '제출할 저장본을 확인하세요.' using errcode='22023';end if;
 perform 1 from public.academic_years y where y.id=c.academic_year_id and y.workspace_id=c.workspace_id for share;
 if not found then raise exception '학교와 학년도를 확인하세요.' using errcode='22023';end if;
 select t.version,t.settings into saved_version,saved_settings from private.school_cross_curricular_versions t
 where t.workspace_id=c.workspace_id and t.academic_year_id=c.academic_year_id order by t.version desc limit 1;
 if saved_settings is not null then perform private.validate_school_cross_curricular(saved_settings);end if;
 new.cross_curricular_version:=coalesce(saved_version,0);new.cross_curricular_snapshot:=saved_settings;
 return new;
end $$;
create trigger teaching_submission_cross_curricular_pin before insert or update of cross_curricular_version,cross_curricular_snapshot
 on private.teaching_submissions for each row execute function private.pin_teaching_submission_cross_curricular();
revoke all on function private.pin_teaching_submission_cross_curricular() from public,anon,authenticated;
do $migration$
declare original text; anchor text:='''teaching_format_snapshot'',s.teaching_format_snapshot,''status'',s.status';
 replacement text:='''teaching_format_snapshot'',s.teaching_format_snapshot,''cross_curricular_version'',s.cross_curricular_version,''cross_curricular_snapshot'',s.cross_curricular_snapshot,''status'',s.status';
begin
 select pg_get_functiondef('private.read_teaching_submission(uuid)'::regprocedure) into original;
 if original is null or (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 then raise exception 'Unexpected submission reader';end if;
 execute replace(original,anchor,replacement);
end $migration$;
