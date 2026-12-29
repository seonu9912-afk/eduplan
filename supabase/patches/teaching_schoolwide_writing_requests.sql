-- Unapplied migration candidate. Apply only after integration and authorization tests.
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
declare q private.teaching_writing_requests%rowtype; staff_id uuid; staff_name text; subject_name text; cid uuid; template jsonb; weeks jsonb; rows jsonb; draft jsonb; existing_id uuid; staff_count integer;
begin
 if auth.uid() is null or private.workspace_role(target) is null then raise exception '학교 작성 요청을 열 권한이 없습니다.' using errcode='42501';end if;
 select * into q from private.teaching_writing_requests r where r.id=request_id and r.workspace_id=target and r.academic_year_id=year_id;
 if not found or grade is null or grade not between 1 and 6 or subject_id is null then raise exception '작성 요청의 학교·학년도·학년·교과를 확인하세요.' using errcode='22023';end if;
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
 -- Seed only from trusted, immutable catalog rows. Do not use latest per-course
 -- distribution as authorization; the broadcast is the original source.
 insert into private.dynamic_teaching_drafts(course_id,semester,version,payload,updated_by) values(cid,q.semester,1,draft,auth.uid());
 insert into private.teaching_writing_request_documents(request_id,course_id) values(q.id,cid);
 return cid;
end $$;

create function public.publish_teaching_request(target uuid,year_id uuid,payload jsonb) returns uuid language sql security invoker set search_path='' as $$select private.publish_teaching_request(target,year_id,payload)$$;
create function public.list_teaching_requests(target uuid,year_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$select private.list_teaching_requests(target,year_id)$$;
create function public.start_teaching_request(target uuid,year_id uuid,request_id uuid,grade integer,subject_id uuid) returns uuid language sql security invoker set search_path='' as $$select private.start_teaching_request(target,year_id,request_id,grade,subject_id)$$;
revoke all on function private.publish_teaching_request(uuid,uuid,jsonb),public.publish_teaching_request(uuid,uuid,jsonb),private.list_teaching_requests(uuid,uuid),public.list_teaching_requests(uuid,uuid),private.start_teaching_request(uuid,uuid,uuid,integer,uuid),public.start_teaching_request(uuid,uuid,uuid,integer,uuid) from public,anon,authenticated;
grant execute on function private.publish_teaching_request(uuid,uuid,jsonb),public.publish_teaching_request(uuid,uuid,jsonb),private.list_teaching_requests(uuid,uuid),public.list_teaching_requests(uuid,uuid),private.start_teaching_request(uuid,uuid,uuid,integer,uuid),public.start_teaching_request(uuid,uuid,uuid,integer,uuid) to authenticated;
