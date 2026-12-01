-- Synthetic acceptance fixture; never run on the production project.
begin;
create temp table tt(k text primary key,v uuid);
grant all on tt to authenticated;
create function pg_temp.id(k text) returns uuid language sql as $$select v from tt where tt.k=$1$$;
create function pg_temp.ok(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label; end if; end$$;
insert into tt select k,gen_random_uuid() from unnest(array['admin','viewer','p1','p2','bell']) k;
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data) select v,'authenticated','authenticated',v||'@example.invalid',now(),'{}' from tt where k in ('admin','viewer');
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
insert into tt values('school',public.create_school('가상 시간표 A '||left(gen_random_uuid()::text,8),'부산','중학교'));
insert into tt values('year',public.save_academic_year(pg_temp.id('school'),2027,0,'[{"start_date":"2027-03-02","end_date":"2027-07-20"},{"start_date":"2027-08-23","end_date":"2028-02-29"}]',array[2,2,2]));
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('admin'),'timetable',true,0);
reset role;
insert into public.workspace_members(workspace_id,user_id,role) values(pg_temp.id('school'),pg_temp.id('viewer'),'viewer');
create function pg_temp.doc(label text) returns jsonb language sql as $$select jsonb_build_object('year',2027,'status','confirmed','classes','[{"id":"c1","label":"1-1"}]'::jsonb,'subjects','[{"id":"kor","label":"국어"},{"id":"math","label":"수학"}]'::jsonb,'teachers','[{"id":"a","label":"A"},{"id":"b","label":"B"}]'::jsonb,'groups','[]'::jsonb,'rooms','[]'::jsonb,'weekly',jsonb_build_array(jsonb_build_object('id','w1','scope','class','scopeId','c1','weekday',2,'period',1,'subjectId','kor','teacherId','a','room','','label',label)),'overrides','[]'::jsonb,'dayRules','[]'::jsonb)$$;
insert into public.timetable_publications(id,workspace_id,academic_year_id,source_version,document,published_by) values(pg_temp.id('p1'),pg_temp.id('school'),pg_temp.id('year'),1,pg_temp.doc('old'),pg_temp.id('admin')),(pg_temp.id('p2'),pg_temp.id('school'),pg_temp.id('year'),2,pg_temp.doc('new'),pg_temp.id('admin'));
insert into public.timetable_effective_versions(workspace_id,academic_year_id,starts_on,publication_id,created_by) values(pg_temp.id('school'),pg_temp.id('year'),'2027-03-01',pg_temp.id('p1'),pg_temp.id('admin'));
set local role authenticated;
create function pg_temp.days(d text,p integer,sub text,t text,id text) returns jsonb language sql as $$select jsonb_build_object('date',d,'overrides',jsonb_build_array(jsonb_build_object('id',id,'date',d,'period',p,'scope','class','scopeId','c1','action','replace','subjectId',sub,'teacherId',t,'room','','swapId','linked-pair')))$$;
create function pg_temp.save(p uuid,days jsonb) returns void language sql as $$select public.save_timetable_operation_days(pg_temp.id('school'),pg_temp.id('year'),p,public.planning_source_stamp(pg_temp.id('school'),pg_temp.id('year')),days)$$;
do $$
declare old_stamp text; days jsonb; original jsonb;
begin
 select document into original from public.timetable_publications where id=pg_temp.id('p1');
 perform pg_temp.ok(original is not null,'read baseline snapshot');
 old_stamp:=public.planning_source_stamp(pg_temp.id('school'),pg_temp.id('year'));
 days:=jsonb_build_array(pg_temp.days('2027-03-02',1,'math','b','first'),pg_temp.days('2027-03-03',2,'kor','a','second'));
 perform pg_temp.save(pg_temp.id('p1'),days);
 perform pg_temp.ok((select count(*)=2 from public.timetable_operation_days where academic_year_id=pg_temp.id('year')),'two dates saved atomically');
 perform pg_temp.ok(jsonb_array_length(public.effective_timetables(pg_temp.id('school'),pg_temp.id('year'))->0->'document'->'overrides')=2,'effective document contains pair');
 perform pg_temp.ok((select document=original from public.timetable_publications where id=pg_temp.id('p1')),'basic timetable unchanged');
 begin
  perform public.save_timetable_operation_days(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('p1'),old_stamp,days);
  raise exception 'FAIL stale write accepted';
 exception when raise_exception then if sqlerrm not like '학교 운영 자료가 변경%' then raise; end if; end;
 begin
  perform pg_temp.save(pg_temp.id('p1'),jsonb_build_array(jsonb_build_object('date','2027-03-02','overrides','[]'::jsonb),pg_temp.days('2028-03-01',1,'kor','a','outside')));
  raise exception 'FAIL partial invalid write accepted';
 exception when raise_exception then if sqlerrm not like '운영 날짜를 확인%' then raise; end if; end;
 perform pg_temp.ok((select count(*)=2 from public.timetable_operation_days where academic_year_id=pg_temp.id('year')),'invalid second date rolls back first date');
end$$;
reset role;
do $$begin
 begin
  insert into public.timetable_effective_versions(workspace_id,academic_year_id,starts_on,publication_id,created_by) values(pg_temp.id('school'),pg_temp.id('year'),'2027-03-03',pg_temp.id('p2'),pg_temp.id('admin'));
  raise exception 'FAIL orphaned change';
 exception when raise_exception then if sqlerrm not like '새 기본 시간표 적용일 이후%' then raise; end if; end;
end$$;
set local role authenticated;
select pg_temp.save(pg_temp.id('p1'),'[{"date":"2027-03-02","overrides":[]},{"date":"2027-03-03","overrides":[]}]');
select pg_temp.ok(not exists(select 1 from public.timetable_operation_days where academic_year_id=pg_temp.id('year')),'restore clears both operation days');
reset role;
insert into public.timetable_effective_versions(workspace_id,academic_year_id,starts_on,publication_id,created_by) values(pg_temp.id('school'),pg_temp.id('year'),'2027-04-01',pg_temp.id('p2'),pg_temp.id('admin'));
insert into public.bell_schedules(id,workspace_id,name,kind,created_by) values(pg_temp.id('bell'),pg_temp.id('school'),'특별시정','event',pg_temp.id('admin'));
insert into public.bell_periods(schedule_id,position,period,kind,label,starts_at,ends_at) values(pg_temp.id('bell'),1,1,'lesson','1교시','09:00','09:35');
insert into public.bell_applications(workspace_id,academic_year_id,schedule_id,starts_on,ends_on,reason,created_by) values(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('bell'),'2027-04-02','2027-04-02','행사',pg_temp.id('admin'));
set local role authenticated;
select pg_temp.ok(public.effective_timetables(pg_temp.id('school'),pg_temp.id('year'))->0->>'id'=pg_temp.id('p1')::text and public.effective_timetables(pg_temp.id('school'),pg_temp.id('year'))->1->>'id'=pg_temp.id('p2')::text,'old and new basic versions retained');
select pg_temp.ok(public.effective_timetables(pg_temp.id('school'),pg_temp.id('year'))->1#>>'{document,publishedResources,bells,0,rows,0,end}'='09:35','applied special bells projected');
do $$begin
 begin
  perform pg_temp.save(pg_temp.id('p1'),jsonb_build_array(pg_temp.days('2027-04-02',1,'math','b','wrong-version')));
  raise exception 'FAIL wrong effective publication';
 exception when raise_exception then if sqlerrm not like '해당 날짜에 적용되는 기본 시간표%' then raise; end if; end;
end$$;
-- A temporary cover replaces only the dated assignment; the subject stays unchanged.
do $cover$
declare baseline jsonb; replacement jsonb; effective jsonb;
begin
 select document into baseline from public.timetable_publications where id=pg_temp.id('p2');
 replacement:=jsonb_build_object('id','cover-only','date','2027-04-06','period',1,'scope','class','scopeId','c1','action','replace','subjectId','kor','teacherId','b','room','','note','가상 보결');
 perform pg_temp.save(pg_temp.id('p2'),jsonb_build_array(jsonb_build_object('date','2027-04-06','overrides',jsonb_build_array(replacement))));
 effective:=public.effective_timetables(pg_temp.id('school'),pg_temp.id('year'))->1->'document';
 perform pg_temp.ok((select count(*)=1 from jsonb_array_elements(effective->'overrides') o where o->>'id'='cover-only' and o->>'subjectId'='kor' and o->>'teacherId'='b'),'dated cover stored');
 perform pg_temp.ok((select document=baseline from public.timetable_publications where id=pg_temp.id('p2')),'baseline unchanged by cover');
 perform pg_temp.save(pg_temp.id('p2'),'[{"date":"2027-04-06","overrides":[]}]');
 perform pg_temp.ok(not exists(select 1 from public.timetable_operation_days where academic_year_id=pg_temp.id('year')),'cover reversal clears dated exception');
 perform pg_temp.ok((select document=baseline from public.timetable_publications where id=pg_temp.id('p2')),'baseline unchanged after cover reversal');
end $cover$;
select set_config('request.jwt.claim.sub',pg_temp.id('viewer')::text,true);
do $$begin
 begin
  perform pg_temp.save(pg_temp.id('p2'),jsonb_build_array(pg_temp.days('2027-04-02',1,'math','b','unauthorized')));
  raise exception 'FAIL unauthorized write';
 exception when raise_exception then if sqlerrm not like '수업 운영 수정 권한%' then raise; end if; end;
end$$;
reset role;
rollback;
select 'PASS timetable operations; rolled back' as result;
