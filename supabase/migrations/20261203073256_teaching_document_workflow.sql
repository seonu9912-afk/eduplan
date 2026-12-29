-- An account that belongs to this school may own a private draft without a staff appointment.
-- Do not change the privileges for official school plans or submission.
create or replace function private.guard_teaching_writer() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then return coalesce(new,old); end if;
  if tg_table_name='teaching_courses' then
    if tg_op='INSERT' then
      if private.can_plan(new.workspace_id,'assessment') then return new; end if;
      if private.workspace_role(new.workspace_id) is not null
        and new.owner_id=auth.uid() and new.visibility='private' and new.teacher_id is null then
        return new;
      end if;
      if private.workspace_role(new.workspace_id) is not null
        and new.owner_id=auth.uid()
        and exists(select 1 from public.staff_appointments a
          where a.id=new.teacher_id and a.workspace_id=new.workspace_id
            and a.academic_year_id=new.academic_year_id and a.user_id=auth.uid()
            and a.status in ('재직','배치 예정') and a.display_name=new.teacher_name)
      then return new; end if;
    elsif tg_op='UPDATE' then
      if private.teaching_access(old.id,true) then
        if not private.can_plan(old.workspace_id,'assessment') then
          if new.owner_id is distinct from old.owner_id or new.workspace_id is distinct from old.workspace_id
            or new.academic_year_id is distinct from old.academic_year_id then
            raise exception '계획 소유자와 학교 범위를 변경할 수 없습니다.' using errcode='42501';
          end if;
          if old.visibility='private' and new.visibility='workspace'
            and not exists(select 1 from public.staff_appointments a
              where a.id=new.teacher_id and a.workspace_id=new.workspace_id
                and a.academic_year_id=new.academic_year_id and a.user_id=auth.uid()
                and a.status in ('재직','배치 예정') and a.display_name=new.teacher_name)
          then raise exception '학교 공유에는 본인 교원 명부 연결 또는 학교 관리 권한이 필요합니다.' using errcode='42501';end if;
          if (new.teacher_id is distinct from old.teacher_id or new.teacher_name is distinct from old.teacher_name)
            and not (old.owner_id=auth.uid() and old.visibility='private' and new.visibility='private' and new.teacher_id is null)
            and not exists(select 1 from public.staff_appointments a
              where a.id=new.teacher_id and a.workspace_id=new.workspace_id
                and a.academic_year_id=new.academic_year_id and a.user_id=auth.uid()
                and a.status in ('재직','배치 예정') and a.display_name=new.teacher_name)
          then raise exception '본인 교원 명부만 연결할 수 있습니다.' using errcode='42501'; end if;
        end if;
        return new;
      elsif to_jsonb(new)-'version'-'updated_at'=to_jsonb(old)-'version'-'updated_at'
        and private.teaching_plan_write_access(old.id) then return new;
      end if;
    elsif private.teaching_access(old.id,true) then return old;
    end if;
  elsif private.teaching_plan_write_access(coalesce(new.course_id,old.course_id))
    or private.can_plan(coalesce(new.workspace_id,old.workspace_id),'assessment') then
    return coalesce(new,old);
  end if;
  raise exception '담당 수업과 평가계획만 편집할 수 있습니다.' using errcode='42501';
end $$;
revoke all on function private.guard_teaching_writer() from public,anon,authenticated;

-- Keep the established workspace lock for every official or linked plan.
-- Use a narrow alternative for a school member's own unlinked private plan.
do $migration$
declare
  body text:=pg_catalog.pg_get_functiondef('private.save_teaching_course(uuid,uuid,integer,jsonb,uuid)'::regprocedure);
  anchor text:='limit_grade:=private.lock_workspace_grade_count(target);';
  staff_anchor text:=$predicate$elsif length(btrim(coalesce(settings->>'link_reason','')))=0 and target_course is null then$predicate$;
  subject_anchor text:=$predicate$if subj is null and length(btrim(coalesce(settings->>'link_reason','')))=0 and target_course is null then$predicate$;

begin
  if body is null or (length(body)-length(replace(body,anchor,'')))/length(anchor)<>1 then
    raise exception 'Unexpected teaching course grade lock';
  end if;
  if (length(body)-length(replace(body,subject_anchor,'')))/length(subject_anchor)<>1 then
    raise exception 'Unexpected teaching course subject validation';
  end if;
  body:=replace(body,subject_anchor,replace(subject_anchor,'if subj is null','if settings->>''visibility'' is distinct from ''private'' and subj is null'));
  if (length(body)-length(replace(body,staff_anchor,'')))/length(staff_anchor)<>1 then
    raise exception 'Unexpected teaching course staff validation';
  end if;
  body:=replace(body,staff_anchor,replace(staff_anchor,'elsif length','elsif settings->>''visibility'' is distinct from ''private'' and length'));
  execute replace(body,anchor,$lock$
    if settings->>'visibility'='private' and settings->>'teacher_id' is null
      and auth.uid() is not null and private.workspace_role(target) is not null
      and (target_course is null or exists (
        select 1 from public.teaching_courses owned where owned.id=target_course
          and owned.workspace_id=target and owned.owner_id=auth.uid() and owned.visibility='private'
      )) then
      select case when w.school_type='초등학교' then 6 else 3 end into limit_grade
        from public.workspaces w where w.id=target for share;
      if limit_grade is null then raise exception '작업공간을 찾을 수 없습니다.' using errcode='42501'; end if;
    else
      limit_grade:=private.lock_workspace_grade_count(target);
    end if;
$lock$);
end $migration$;

-- Atomic, version-checked distribution. No existing plan is modified.
create function private.distribute_teaching_documents(target uuid, year_id uuid, expected_version integer, recipients jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare latest jsonb; current_version integer; req jsonb; assignment jsonb; template jsonb; weeks jsonb; draft jsonb; rows jsonb; tid uuid; subj uuid; g integer; sem integer; name text; teacher_name text; cid uuid; created jsonb:='[]'; skipped jsonb:='[]'; grade_limit integer;
begin
 if auth.uid() is null or not private.can_plan(target,'assessment') then raise exception '학교 작성 문서 배부 권한이 없습니다.' using errcode='42501';end if;
 if jsonb_typeof(recipients) is distinct from 'array' or jsonb_array_length(recipients) not between 1 and 100 then raise exception '배부 대상을 1~100개 선택하세요.' using errcode='22023';end if;
 grade_limit:=private.lock_workspace_grade_count(target);
 perform 1 from public.academic_years y join public.schools sc on sc.id=y.workspace_id where y.id=year_id and y.workspace_id=target for update of y;
 if not found then raise exception '학교와 학년도를 확인하세요.' using errcode='42501';end if;
 if not private.can_plan(target,'assessment') then raise exception '학교 작성 문서 배부 권한이 없습니다.' using errcode='42501';end if;
 select v.version,v.settings into current_version,latest from private.teaching_template_catalog_versions v where v.workspace_id=target and v.academic_year_id=year_id order by v.version desc limit 1;
 if current_version is null or current_version is distinct from expected_version then raise exception '다른 담당자가 양식을 변경했습니다. 최신 버전을 확인하세요.' using errcode='40001';end if;
 if exists(select 1 from jsonb_array_elements(recipients) x where jsonb_typeof(x) is distinct from 'object' or not (x ?& array['semester','grade','subjectId','teacherId']) or (x-'semester'-'grade'-'subjectId'-'teacherId')<>'{}'::jsonb) then raise exception '배부 대상 형식을 확인하세요.' using errcode='22023';end if;
 if (select count(distinct (x->>'semester',x->>'grade',lower(x->>'subjectId'))) from jsonb_array_elements(recipients) x)<>jsonb_array_length(recipients) then raise exception '배부 대상이 중복됩니다.' using errcode='22023';end if;
 -- Stable lock order; the existing common-plan guard uses the same key.
 for req in select x from jsonb_array_elements(recipients) x order by x->>'grade',x->>'subjectId',x->>'semester' loop
  sem:=(req->>'semester')::integer;g:=(req->>'grade')::integer;subj:=(req->>'subjectId')::uuid;tid:=(req->>'teacherId')::uuid;
  if sem is null or sem not in (1,2) or g is null or g not between 1 and grade_limit or subj is null or tid is null then raise exception '학년·학기·교과·담당 교사를 확인하세요.' using errcode='22023';end if;
  select s.name into name from public.subjects s where s.id=subj and s.workspace_id=target;
  if name is null then raise exception '학교 교과를 확인하세요.' using errcode='42501';end if;
  select a.display_name into teacher_name from public.staff_appointments a join public.workspace_members m on m.workspace_id=a.workspace_id and m.user_id=a.user_id where a.id=tid and a.workspace_id=target and a.academic_year_id=year_id and a.status in ('재직','배치 예정');
  if teacher_name is null then raise exception '같은 학년도의 계정 연결된 담당 교사를 선택하세요.' using errcode='42501';end if;
  select d into assignment from jsonb_array_elements(latest->'distributions') d where (d->>'semester')::int=sem and (d->>'grade')::int=g and (d->>'subjectId')::uuid=subj;
  if assignment is null then raise exception '저장된 배부 양식이 없습니다.' using errcode='22023';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target::text||':'||year_id::text||':'||g::text||':'||subj::text,0));
  if exists(select 1 from public.teaching_courses p where p.workspace_id=target and p.academic_year_id=year_id and p.grade=g and p.subject_id=subj and p.semester in (0,sem) and p.visibility='workspace' and not p.archived) then
   skipped:=skipped||jsonb_build_array(jsonb_build_object('semester',sem,'grade',g,'subjectId',subj,'reason','기존 학교 공유 문서 유지'));continue;
  end if;
  select t,p->'rows' into template,weeks from private.teaching_template_catalog_versions v cross join lateral jsonb_array_elements(v.settings->'templates') t cross join lateral jsonb_array_elements(v.settings->'weekPlans') p
   where v.workspace_id=target and v.academic_year_id=year_id and v.version=(assignment->>'sourceVersion')::int and t->>'id'=assignment->>'templateId' and (p->>'semester')::int=sem;
  if template is null or weeks is null or jsonb_array_length(weeks)=0 then raise exception '배부 원본과 기본 행을 확인하세요.' using errcode='22023';end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',pg_catalog.gen_random_uuid(),'cells',coalesce((select jsonb_object_agg(col->>'id',case col->>'type' when 'month' then w->'month' when 'week' then w->'week' when 'range' then jsonb_build_object('start',w->>'start','end',w->>'end') when 'calendar' then jsonb_build_object('ids','[]'::jsonb,'note',w->>'note') end) from jsonb_array_elements(template->'columns') col where col->>'type' in ('range','calendar') or (col->>'type'='month' and w->'month'<>'null'::jsonb) or (col->>'type'='week' and w->'week'<>'null'::jsonb)),'{}'::jsonb)) order by ord),'[]'::jsonb) into rows from jsonb_array_elements(weeks) with ordinality as wr(w,ord);
  draft:=jsonb_build_object('source',jsonb_build_object('templateId',assignment->'templateId','sourceVersion',assignment->'sourceVersion'),'table',jsonb_build_object('version',1,'columns',template->'columns','retiredColumns',template->'retiredColumns','rows',rows,'retiredRows','[]'::jsonb));
  cid:=private.save_teaching_course(target,null,0,jsonb_build_object('workspace_id',target,'academic_year_id',year_id,'grade',g,'semester',sem,'subject_id',subj,'subject_name',name,'teacher_id',tid,'teacher_name',teacher_name,'visibility','workspace','plan_scope','grade','class_ids','[]'::jsonb,'link_reason','','manual_hours',null),null);
  perform private.save_dynamic_teaching_draft(cid,sem,0,draft);
  created:=created||jsonb_build_array(jsonb_build_object('semester',sem,'grade',g,'subjectId',subj,'courseId',cid));
 end loop;
 return jsonb_build_object('created',created,'skipped',skipped);
end $$;
create function public.distribute_teaching_documents(target uuid, year_id uuid, expected_version integer, recipients jsonb)
returns jsonb language sql security invoker set search_path='' as $$select private.distribute_teaching_documents(target,year_id,expected_version,recipients)$$;
revoke all on function private.distribute_teaching_documents(uuid,uuid,integer,jsonb),public.distribute_teaching_documents(uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function private.distribute_teaching_documents(uuid,uuid,integer,jsonb),public.distribute_teaching_documents(uuid,uuid,integer,jsonb) to authenticated;

-- A broadcast is a versioned invitation, not a per-user document assignment.
create table private.teaching_writing_requests(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,
 academic_year_id uuid not null,
 semester integer not null check (semester in (1,2)),
 template_id uuid not null,
 source_version integer not null check (source_version>0),
 title text not null check (length(btrim(title)) between 1 and 160),
 deadline date,
 note text not null default '' check (length(note)<=3000),
 published_by uuid not null,
 published_at timestamptz not null default now(),
 foreign key(workspace_id,academic_year_id,source_version) references private.teaching_template_catalog_versions(workspace_id,academic_year_id,version) on delete cascade
);
create index teaching_writing_requests_scope_idx on private.teaching_writing_requests(workspace_id,academic_year_id,semester,published_at desc);
alter table private.teaching_writing_requests enable row level security;
revoke all on private.teaching_writing_requests from public,anon,authenticated;

-- A request reference identifies the immutable origin of newly started documents.
create table private.teaching_writing_request_documents(
 request_id uuid not null references private.teaching_writing_requests(id) on delete cascade,
 course_id uuid not null references public.teaching_courses(id) on delete cascade,
 primary key(request_id,course_id),
 unique(course_id)
);
alter table private.teaching_writing_request_documents enable row level security;
revoke all on private.teaching_writing_request_documents from public,anon,authenticated;

create function private.publish_teaching_request(target uuid,year_id uuid,payload jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare source jsonb; sem integer; tid uuid; v integer; current_v integer; name text; due date; guide text; result uuid;
begin
 if auth.uid() is null or not coalesce(private.teaching_submission_reviewer(target),false) then raise exception '학교 작성 요청을 배부할 권한이 없습니다.' using errcode='42501';end if;
 if jsonb_typeof(payload) is distinct from 'object' or not(payload ?& array['semester','templateId','sourceVersion','title','deadline','note']) or (payload-'semester'-'templateId'-'sourceVersion'-'title'-'deadline'-'note')<>'{}'::jsonb then raise exception '작성 요청 형식을 확인하세요.' using errcode='22023';end if;
 sem:=(payload->>'semester')::int;tid:=(payload->>'templateId')::uuid;v:=(payload->>'sourceVersion')::int;name:=btrim(payload->>'title');due:=(payload->>'deadline')::date;guide:=payload->>'note';
 if sem is null or sem not in (1,2) or tid is null or v is null or v<1 or name is null or length(name) not between 1 and 160 or guide is null or length(guide)>3000 then raise exception '작성 요청 정보를 확인하세요.' using errcode='22023';end if;
 perform 1 from public.academic_years y join public.schools sc on sc.id=y.workspace_id where y.id=year_id and y.workspace_id=target for update of y;
 if not found or not coalesce(private.teaching_submission_reviewer(target),false) then raise exception '학교와 학년도 또는 배부 권한을 확인하세요.' using errcode='42501';end if;
 select c.version,c.settings into current_v,source from private.teaching_template_catalog_versions c where c.workspace_id=target and c.academic_year_id=year_id order by c.version desc limit 1;
 if current_v is distinct from v then raise exception '양식 버전이 변경되었습니다. 다시 불러오세요.' using errcode='40001';end if;
 if not exists(select 1 from jsonb_array_elements(source->'templates') t where (t->>'id')::uuid=tid and not (t->>'archived')::boolean and jsonb_array_length(t->'scope'->'grades')=0 and jsonb_array_length(t->'scope'->'subjectNames')=0 and (jsonb_array_length(t->'scope'->'semesters')=0 or t->'scope'->'semesters' @> jsonb_build_array(sem))) or not exists(select 1 from jsonb_array_elements(source->'weekPlans') p where (p->>'semester')::int=sem and jsonb_array_length(p->'rows')>0) then raise exception '전체 교원용 공통 양식과 기본 행을 확인하세요.' using errcode='22023';end if;
 select q.id into result from private.teaching_writing_requests q where q.workspace_id=target and q.academic_year_id=year_id and q.semester=sem and q.template_id=tid and q.source_version=v and q.title=name and q.deadline is not distinct from due and q.note=guide order by q.published_at desc limit 1;
 if result is not null then return result;end if;
 insert into private.teaching_writing_requests(workspace_id,academic_year_id,semester,template_id,source_version,title,deadline,note,published_by) values(target,year_id,sem,tid,v,name,due,guide,auth.uid()) returning id into result;
 return result;
end $$;

create function private.list_teaching_requests(target uuid,year_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or private.workspace_role(target) is null or not exists(select 1 from public.academic_years y join public.schools sc on sc.id=y.workspace_id where y.id=year_id and y.workspace_id=target) then raise exception '학교 작성 요청을 조회할 권한이 없습니다.' using errcode='42501';end if;
 -- Preserve every publication; expose the latest request per semester in the writing menu.
 return coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'semester',q.semester,'templateId',q.template_id,'sourceVersion',q.source_version,'title',q.title,'deadline',q.deadline,'note',q.note,'publishedAt',q.published_at) order by q.semester) from (select distinct on (r.semester) r.* from private.teaching_writing_requests r where r.workspace_id=target and r.academic_year_id=year_id order by r.semester,r.published_at desc,r.id desc) q),'[]'::jsonb);
end $$;

create function private.start_teaching_request(target uuid,year_id uuid,request_id uuid,grade integer,subject_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare q private.teaching_writing_requests%rowtype; staff_id uuid; staff_name text; subject_name text; cid uuid; template jsonb; weeks jsonb; rows jsonb; draft jsonb; existing_id uuid; staff_count integer; grade_limit integer;
begin
 if auth.uid() is null or private.workspace_role(target) is null then raise exception '학교 작성 요청을 열 권한이 없습니다.' using errcode='42501';end if;
 select * into q from private.teaching_writing_requests r where r.id=request_id and r.workspace_id=target and r.academic_year_id=year_id;
 if not found or grade is null or grade not between 1 and 6 or subject_id is null then raise exception '작성 요청의 학교·학년도·학년·교과를 확인하세요.' using errcode='22023';end if;
 grade_limit:=private.lock_workspace_grade_count(target);
 if grade>grade_limit then raise exception '학교급에 맞는 학년을 선택하세요.' using errcode='22023';end if;
 select count(*) into staff_count from public.staff_appointments a where a.workspace_id=target and a.academic_year_id=year_id and a.user_id=auth.uid() and a.status in ('재직','배치 예정');
 if staff_count<>1 then raise exception '학교 공유 계획을 작성하려면 본인 교원 명부 연결을 확인하세요. 개인 문서는 별도로 작성할 수 있습니다.' using errcode='42501';end if;
 select a.id,a.display_name into staff_id,staff_name from public.staff_appointments a where a.workspace_id=target and a.academic_year_id=year_id and a.user_id=auth.uid() and a.status in ('재직','배치 예정');
 select s.name into subject_name from public.subjects s where s.workspace_id=target and s.id=subject_id;
 if subject_name is null then raise exception '학교 교과를 선택하세요.' using errcode='22023';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target::text||':'||year_id::text||':'||grade::text||':'||subject_id::text,0));
 select p.id into existing_id from public.teaching_courses p where p.workspace_id=target and p.academic_year_id=year_id and p.grade=start_teaching_request.grade and p.subject_id=start_teaching_request.subject_id and p.semester in (0,q.semester) and p.visibility='workspace' and not p.archived and private.teaching_plan_write_access(p.id) order by (p.plan_scope='grade') desc,p.id limit 1;
 if existing_id is not null then return existing_id;end if;
 if exists(select 1 from public.teaching_courses p where p.workspace_id=target and p.academic_year_id=year_id and p.grade=start_teaching_request.grade and p.subject_id=start_teaching_request.subject_id and p.semester in (0,q.semester) and p.visibility='workspace' and not p.archived) then raise exception '이미 학교 공유 문서가 있습니다. 기존 작성자에게 공동작성 권한을 요청하세요.' using errcode='42501';end if;
 select t,p->'rows' into template,weeks from private.teaching_template_catalog_versions v cross join lateral jsonb_array_elements(v.settings->'templates') t cross join lateral jsonb_array_elements(v.settings->'weekPlans') p where v.workspace_id=target and v.academic_year_id=year_id and v.version=q.source_version and (t->>'id')::uuid=q.template_id and (p->>'semester')::int=q.semester;
 if template is null or weeks is null or jsonb_array_length(weeks)=0 then raise exception '배부 원본 양식과 기본 행을 확인하세요.' using errcode='22023';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',pg_catalog.gen_random_uuid(),'cells',coalesce((select jsonb_object_agg(col->>'id',case col->>'type' when 'month' then w->'month' when 'week' then w->'week' when 'range' then jsonb_build_object('start',w->>'start','end',w->>'end') when 'calendar' then jsonb_build_object('ids','[]'::jsonb,'note',w->>'note') end) from jsonb_array_elements(template->'columns') col where col->>'type' in ('range','calendar') or (col->>'type'='month' and w->'month'<>'null'::jsonb) or (col->>'type'='week' and w->'week'<>'null'::jsonb)),'{}'::jsonb)) order by ord),'[]'::jsonb) into rows from jsonb_array_elements(weeks) with ordinality as wr(w,ord);
 draft:=jsonb_build_object('source',jsonb_build_object('templateId',q.template_id,'sourceVersion',q.source_version),'table',jsonb_build_object('version',1,'columns',template->'columns','retiredColumns',template->'retiredColumns','rows',rows,'retiredRows','[]'::jsonb));
 cid:=private.save_teaching_course(target,null,0,jsonb_build_object('workspace_id',target,'academic_year_id',year_id,'grade',grade,'semester',q.semester,'subject_id',subject_id,'subject_name',subject_name,'teacher_id',staff_id,'teacher_name',staff_name,'visibility','workspace','plan_scope','grade','class_ids','[]'::jsonb,'link_reason','','manual_hours',null),null);
 if not private.teaching_plan_write_access(cid) then raise exception '생성된 계획 작성 권한을 확인하세요.' using errcode='42501';end if;
 -- Bind the immutable source before using the normal validating draft writer.
 insert into private.teaching_writing_request_documents(request_id,course_id) values(q.id,cid);
 perform private.save_dynamic_teaching_draft(cid,q.semester,0,draft);
 return cid;
end $$;

create function public.publish_teaching_request(target uuid,year_id uuid,payload jsonb) returns uuid language sql security invoker set search_path='' as $$select private.publish_teaching_request(target,year_id,payload)$$;
create function public.list_teaching_requests(target uuid,year_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$select private.list_teaching_requests(target,year_id)$$;
create function public.start_teaching_request(target uuid,year_id uuid,request_id uuid,grade integer,subject_id uuid) returns uuid language sql security invoker set search_path='' as $$select private.start_teaching_request(target,year_id,request_id,grade,subject_id)$$;
revoke all on function private.publish_teaching_request(uuid,uuid,jsonb),public.publish_teaching_request(uuid,uuid,jsonb),private.list_teaching_requests(uuid,uuid),public.list_teaching_requests(uuid,uuid),private.start_teaching_request(uuid,uuid,uuid,integer,uuid),public.start_teaching_request(uuid,uuid,uuid,integer,uuid) from public,anon,authenticated;
grant execute on function private.publish_teaching_request(uuid,uuid,jsonb),public.publish_teaching_request(uuid,uuid,jsonb),private.list_teaching_requests(uuid,uuid),public.list_teaching_requests(uuid,uuid),private.start_teaching_request(uuid,uuid,uuid,integer,uuid),public.start_teaching_request(uuid,uuid,uuid,integer,uuid) to authenticated;

-- The existing first-save validator also recognizes the server-created broadcast
-- link. It still validates the payload, school version, template and column types.
do $migration$
declare
  body text:=pg_catalog.pg_get_functiondef('private.save_dynamic_teaching_draft(uuid,integer,integer,jsonb)'::regprocedure);
  anchor text:='if assignment is not null and not (';
begin
  if body is null or (length(body)-length(replace(body,anchor,'')))/length(anchor)<>1 then
    raise exception 'Unexpected dynamic teaching draft assignment check';
  end if;
  execute replace(body,anchor,$request$
  select coalesce((
    select jsonb_build_object('templateId',q.template_id,'sourceVersion',q.source_version)
      from private.teaching_writing_request_documents link
      join private.teaching_writing_requests q on q.id=link.request_id
      where link.course_id=course.id and q.workspace_id=course.workspace_id
        and q.academic_year_id=course.academic_year_id and q.semester=term
    ),assignment) into assignment;
  if assignment is not null and not ($request$);
end $migration$;

-- A personal draft is not an official school submission. Restrict new
-- submissions, without changing read/review/withdraw permissions on history.
do $migration$
declare
  body text := pg_catalog.pg_get_functiondef('private.submit_teaching_version(uuid,integer,text[])'::regprocedure);
  anchor text := 'if c.archived or c.version is distinct from expected_version then';
begin
  if body is null or (length(body)-length(replace(body,anchor,'')))/length(anchor) <> 1 then
    raise exception 'Unexpected teaching submission guard';
  end if;
  execute replace(body,anchor,$guard$
    if c.visibility is distinct from 'workspace' then
      raise exception '학교 공유 문서만 공식 제출할 수 있습니다.' using errcode='42501';
    end if;
    if c.archived or c.version is distinct from expected_version then$guard$);
end $migration$;
