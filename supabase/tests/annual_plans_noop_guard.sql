begin;
CREATE OR REPLACE FUNCTION private.guard_planning_domain()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  target uuid;
  area text := tg_argv[0];
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  target := coalesce(new.workspace_id, old.workspace_id);

  if tg_table_name = 'annual_academic_plans' then
    if tg_op = 'INSERT' and private.can_plan(target, 'plans') then
      return new;
    end if;
    if tg_op = 'UPDATE' then
      -- An unchanged calendar save must not require unrelated work-plan permission.
      if new.document is not distinct from old.document
        and new.calendar_confirmation is not distinct from old.calendar_confirmation
        and private.can_plan(target, 'calendar') then
        return new;
      end if;
      if new.calendar_confirmation is not distinct from old.calendar_confirmation
        and (new.document - 'business' - 'departments' - 'workSettings')
          = (old.document - 'business' - 'departments' - 'workSettings') then
        area := 'plans';
      end if;
    end if;
  end if;

  if not private.can_plan(target, area) then
    raise exception '이 계획의 업무별 수정 권한이 없습니다.' using errcode='42501';
  end if;
  return coalesce(new, old);
end
$function$
;
create temporary table annual_test(k text primary key,v uuid);grant all on annual_test to authenticated;
create function pg_temp.ok(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label;end if;end$$;
create function pg_temp.denied(s text) returns void language plpgsql as $$begin begin execute s;exception when insufficient_privilege or check_violation or raise_exception then return;end;raise exception 'FAIL: allowed';end$$;
insert into annual_test values('admin',gen_random_uuid()),('other',gen_random_uuid());
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data) select v,'authenticated','authenticated',v||'@example.test',now(),'{}' from annual_test;
set local role authenticated;
select set_config('request.jwt.claim.sub',(select v::text from annual_test where k='admin'),true);
insert into annual_test values('school',public.create_school('연간 테스트','서울','중학교'));
select public.save_planning_permission((select v from annual_test where k='school'),(select v from annual_test where k='admin'),'calendar',true,0);
insert into annual_test values('year',public.save_academic_year((select v from annual_test where k='school'),2026,0,'[{"start_date":"2026-03-01","end_date":"2026-07-20"},{"start_date":"2026-08-17","end_date":"2027-02-28"}]',array[1,1,1]));
select pg_temp.ok(public.save_annual_plan((select v from annual_test where k='school'),(select v from annual_test where k='year'),0,$doc${"vacations":[],"days":{},"holidays":{},"timetable":[{"grade":1,"weekday":1,"start":1,"end":6},{"grade":1,"weekday":2,"start":1,"end":6},{"grade":1,"weekday":3,"start":1,"end":6},{"grade":1,"weekday":4,"start":1,"end":6},{"grade":1,"weekday":5,"start":1,"end":6},{"grade":2,"weekday":1,"start":1,"end":6},{"grade":2,"weekday":2,"start":1,"end":6},{"grade":2,"weekday":3,"start":1,"end":6},{"grade":2,"weekday":4,"start":1,"end":6},{"grade":2,"weekday":5,"start":1,"end":6},{"grade":3,"weekday":1,"start":1,"end":6},{"grade":3,"weekday":2,"start":1,"end":6},{"grade":3,"weekday":3,"start":1,"end":6},{"grade":3,"weekday":4,"start":1,"end":6},{"grade":3,"weekday":5,"start":1,"end":6}],"recurring":[],"allocations":[],"business":[],"departments":["교무지원부","교육과정지원부","학생활동지원부","기숙사지원부","방과후학교지원부","행정실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}$doc$)=1,'first save');
select pg_temp.ok(public.save_annual_plan((select v from annual_test where k='school'),(select v from annual_test where k='year'),1,$doc${"vacations":[],"days":{},"holidays":{},"timetable":[{"grade":1,"weekday":1,"start":1,"end":6},{"grade":1,"weekday":2,"start":1,"end":6},{"grade":1,"weekday":3,"start":1,"end":6},{"grade":1,"weekday":4,"start":1,"end":6},{"grade":1,"weekday":5,"start":1,"end":6},{"grade":2,"weekday":1,"start":1,"end":6},{"grade":2,"weekday":2,"start":1,"end":6},{"grade":2,"weekday":3,"start":1,"end":6},{"grade":2,"weekday":4,"start":1,"end":6},{"grade":2,"weekday":5,"start":1,"end":6},{"grade":3,"weekday":1,"start":1,"end":6},{"grade":3,"weekday":2,"start":1,"end":6},{"grade":3,"weekday":3,"start":1,"end":6},{"grade":3,"weekday":4,"start":1,"end":6},{"grade":3,"weekday":5,"start":1,"end":6}],"recurring":[],"allocations":[],"business":[],"departments":["교무지원부","교육과정지원부","학생활동지원부","기숙사지원부","방과후학교지원부","행정실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}$doc$)=2,'second save');
select pg_temp.ok((select jsonb_array_length(history)=1 from public.annual_academic_plans where academic_year_id=(select v from annual_test where k='year')),'history');
select pg_temp.denied(format('select public.save_annual_plan(%L,%L,0,%L)',(select v from annual_test where k='school'),(select v from annual_test where k='year'),$doc${"vacations":[],"days":{},"holidays":{},"timetable":[{"grade":1,"weekday":1,"start":1,"end":6},{"grade":1,"weekday":2,"start":1,"end":6},{"grade":1,"weekday":3,"start":1,"end":6},{"grade":1,"weekday":4,"start":1,"end":6},{"grade":1,"weekday":5,"start":1,"end":6},{"grade":2,"weekday":1,"start":1,"end":6},{"grade":2,"weekday":2,"start":1,"end":6},{"grade":2,"weekday":3,"start":1,"end":6},{"grade":2,"weekday":4,"start":1,"end":6},{"grade":2,"weekday":5,"start":1,"end":6},{"grade":3,"weekday":1,"start":1,"end":6},{"grade":3,"weekday":2,"start":1,"end":6},{"grade":3,"weekday":3,"start":1,"end":6},{"grade":3,"weekday":4,"start":1,"end":6},{"grade":3,"weekday":5,"start":1,"end":6}],"recurring":[],"allocations":[],"business":[],"departments":["교무지원부","교육과정지원부","학생활동지원부","기숙사지원부","방과후학교지원부","행정실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}$doc$));
select pg_temp.denied(format('select public.save_annual_plan(%L,%L,2,%L)',(select v from annual_test where k='school'),(select v from annual_test where k='year'),'{"days":{}}'));
select set_config('request.jwt.claim.sub',(select v::text from annual_test where k='other'),true);
select pg_temp.ok((select count(*)=0 from public.annual_academic_plans where academic_year_id=(select v from annual_test where k='year')),'outsider cannot read');
select pg_temp.denied(format('select public.save_annual_plan(%L,%L,2,%L)',(select v from annual_test where k='school'),(select v from annual_test where k='year'),$doc${"vacations":[],"days":{},"holidays":{},"timetable":[{"grade":1,"weekday":1,"start":1,"end":6},{"grade":1,"weekday":2,"start":1,"end":6},{"grade":1,"weekday":3,"start":1,"end":6},{"grade":1,"weekday":4,"start":1,"end":6},{"grade":1,"weekday":5,"start":1,"end":6},{"grade":2,"weekday":1,"start":1,"end":6},{"grade":2,"weekday":2,"start":1,"end":6},{"grade":2,"weekday":3,"start":1,"end":6},{"grade":2,"weekday":4,"start":1,"end":6},{"grade":2,"weekday":5,"start":1,"end":6},{"grade":3,"weekday":1,"start":1,"end":6},{"grade":3,"weekday":2,"start":1,"end":6},{"grade":3,"weekday":3,"start":1,"end":6},{"grade":3,"weekday":4,"start":1,"end":6},{"grade":3,"weekday":5,"start":1,"end":6}],"recurring":[],"allocations":[],"business":[],"departments":["교무지원부","교육과정지원부","학생활동지원부","기숙사지원부","방과후학교지원부","행정실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}$doc$));
rollback;
select 'Annual plan isolation, history, validation and version checks passed; rolled back' as result;
