begin;
create temp table resize_test(k text primary key,v uuid);
grant all on resize_test to authenticated;
create function pg_temp.id(k text) returns uuid language sql as $$select v from resize_test where resize_test.k=$1$$;
create function pg_temp.ok(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label; end if; end$$;
insert into resize_test values('admin',gen_random_uuid()),('event',gen_random_uuid());
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data) values(pg_temp.id('admin'),'authenticated','authenticated',pg_temp.id('admin')||'@example.invalid',now(),'{}');
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
insert into resize_test values('school',public.create_school('학급별 행사 감축 검증 '||left(gen_random_uuid()::text,8),'부산','중학교'));
insert into resize_test values('year',public.save_academic_year(pg_temp.id('school'),2027,0,'[{"start_date":"2027-03-02","end_date":"2027-07-20"},{"start_date":"2027-08-23","end_date":"2028-02-29"}]',array[2,3,2]));
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('admin'),'calendar',true,0);
insert into resize_test select 'class',id from public.classes where academic_year_id=pg_temp.id('year') and grade=2 and class_number=3;
insert into public.events(id,workspace_id,academic_year_id,title,start_date,end_date,event_type,target_grades,target_class_ids)
values(pg_temp.id('event'),pg_temp.id('school'),pg_temp.id('year'),'2학년 3반 진로 행사','2027-05-06','2027-05-06','school',array[2]::smallint[],array[pg_temp.id('class')]);
do $probe$ begin
 perform public.save_academic_year(pg_temp.id('school'),2027,1,'[{"start_date":"2027-03-02","end_date":"2027-07-20"},{"start_date":"2027-08-23","end_date":"2028-02-29"}]',array[2,2,2]);
 set constraints all immediate;
 perform pg_temp.ok(not exists(select from public.classes where id=pg_temp.id('class')),'class removed');
 perform pg_temp.ok((select pg_temp.id('class')=any(target_class_ids) from public.events where id=pg_temp.id('event')),'orphan target retained');
end $probe$;
rollback;
select 'REPRO orphan event target after class reduction' result;