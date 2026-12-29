import { academicDays, isTeachingDay, type AnnualPlan } from "./academic";
import { addDays } from "./domain";

type Terms = Parameters<typeof academicDays>[2];
type Event = {id:string; title:string; start_date:string; end_date:string};
type Target = {year:number; plan:AnnualPlan; terms:Terms};
const distance = (a:string,b:string)=> (Date.parse(a)-Date.parse(b))/86400000;
const nextYear = (date:string) => {
  const y=Number(date.slice(0,4))+1;
  return date.endsWith("02-29") ? y+"-02-28" : y+date.slice(4);
};

export function nearestPeriod(start:string, duration:number, available:(date:string,offset:number)=>boolean, limit=28){
  for(let n=0;n<=limit;n++){
    for(const shift of n ? [-n,n] : [0]){
      const date=addDays(start,shift);
      if(Array.from({length:duration},(_,i)=>available(addDays(date,i),i)).every(Boolean))return date;
    }
  }
  return null;
}

export function proposeCalendar(target:Target, prior:Target, events:Event[], requested?:number) {
  const original=academicDays(prior.year,prior.plan,prior.terms);
  const goal=requested??original.filter(isTeachingDay).length;
  if(target.year!==prior.year+1||!Number.isInteger(goal)||goal<1||goal>366)throw Error("전년도와 목표 수업일수를 확인하세요.");
  const notes:string[]=[];
  const first=target.year+"-03-01",end=(target.year+1)+"-03-01";
  const plan={...target.plan,days:{...target.plan.days}};
  const proposed:AnnualPlan["days"]={};
  const setClosed=(date:string,type:"vacation"|"discretionary",name:string)=>{
    if(plan.days[date]||date<first||date>=end||plan.holidays[date]||date===first)return;
    proposed[date]=plan.days[date]={name,type,enabled:true,weekday:1};
  };
  if(!Object.keys(plan.holidays).length)notes.push("대상 연도 공휴일·대체공휴일을 먼저 확인하세요.");
  // Preserve vacation intervals even when holidays hid days in the prior year's display.
  if(!plan.vacations.length) for(const vacation of prior.plan.vacations) {
    const from=nextYear(vacation.start), until=nextYear(vacation.end);
    for(let date=from;date<=until && date<end;date=addDays(date,1))
      setClosed(date,"vacation",vacation.name);
  }
  for(const d of original) {
    if(d.type==="vacation" && !plan.vacations.length)setClosed(nextYear(d.date),"vacation",d.name);
    if(d.type==="discretionary" && /개교기념|고정/.test(d.name))setClosed(nextYear(d.date),"discretionary",d.name);
  }
  const days=academicDays(target.year,plan,target.terms);
  const open=new Set(days.filter(isTeachingDay).map(d=>d.date));
  const counts=[0,0,0];
  days.forEach(d=>{if(open.has(d.date))counts[d.semester]++;});
  function length(date:string,step:number) {
    let n=0;
    for(let x=addDays(date,step);x>=first&&x<end&&!open.has(x);x=addDays(x,step))n++;
    return n;
  }
  const remaining=open.size-goal;
  for(let i=0;i<remaining;i++){
    const candidates=days.filter(d=>open.has(d.date)&&!plan.days[d.date]&&d.date!==first)
      .map(d=>{
        const left=length(d.date,-1),right=length(d.date,1);
        return {d,score:left&&right?100+Math.min(8,left+right):0};
      }).filter(c=>c.score>0).sort((a,b)=>counts[b.d.semester]-counts[a.d.semester]||
        b.score-a.score||a.d.date.localeCompare(b.d.date));
    const choice=candidates[0]?.d;
    if(!choice){
      if(remaining-i<2)break;
      // A two-day extension around a Wednesday is considered only after single bridges.
      const pairs=days.flatMap(d=>{
        if(d.weekday!==3 || d.type!=="holiday" || !d.semester)return [];
        return [[-2,-1],[1,2]].map(offsets=>offsets.map(n=>addDays(d.date,n))).filter(pair=>
          pair.every(x=>open.has(x)&&!plan.days[x]&&days.find(day=>day.date===x)?.semester===d.semester)&&
          length(pair[0],-1)>0 && length(pair[1],1)>0
        ).map(pair=>({pair,semester:d.semester}));
      }).sort((a,b)=>counts[b.semester]-counts[a.semester]||a.pair[0].localeCompare(b.pair[0]));
      const selected=pairs[0];
      if(!selected)break;
      for(const date of selected.pair){
        setClosed(date,"discretionary","재량휴업일");
        open.delete(date); counts[selected.semester]--;
      }
      notes.push(selected.pair.join(" ~ ")+" · 수요일 공휴일과 주말을 연결했습니다.");
      i++;
      continue;
    }
    setClosed(choice.date,"discretionary","재량휴업일");
    open.delete(choice.date); counts[choice.semester]--;
    notes.push(choice.date+" · 휴업일 사이의 수업일을 조정했습니다.");
  }
  if(open.size!==goal)notes.push("목표와 "+Math.abs(open.size-goal)+"일 차이가 있습니다. 방학 기간과 휴업일을 검토하세요.");
  const source=new Map(original.map(d=>[d.date,d]));
  const calendar=new Map(days.map(d=>[d.date,d]));
  const occupied=new Set<string>();
  const boundary=(before:boolean,expected:string,term:number)=>{
    const candidates=days.flatMap((day,i)=>{
      if(day.type!=="vacation" || days[i+(before?-1:1)]?.type==="vacation")return [];
      const teaching=days.filter(d=>d.semester===term && open.has(d.date));
      const date=before ? teaching.filter(d=>d.date<day.date).at(-1)?.date
        : teaching.find(d=>d.date>day.date)?.date;
      return date && Math.abs(distance(date,expected))<=28 ? [date] : [];
    });
    return candidates.sort((a,b)=>Math.abs(distance(a,expected))-Math.abs(distance(b,expected))||a.localeCompare(b))[0];
  };
  const anchors=(title:string)=>/입학식|시업식|개학식|졸업식|종업식|방학식/.test(title);
  const moves:{id:string;start:string;end:string;reason:string}[]=[];
  for(const e of [...events].sort((a,b)=>Number(anchors(b.title))-Number(anchors(a.title))||
    a.start_date.localeCompare(b.start_date)||a.id.localeCompare(b.id))) {
    const term=source.get(e.start_date)?.semester;
    const duration=distance(e.end_date,e.start_date)+1;
    if(!term||duration<1||duration>366||/일회성|임시/.test(e.title)){notes.push(e.title+" · 직접 검토 필요");continue;}
    const termDays=days.filter(d=>d.semester===term&&open.has(d.date));
    const expected=addDays(e.start_date,364);
    const vacation=/방학식|개학식/.test(e.title)?boundary(/방학식/.test(e.title),expected,term):undefined;
    const reference=vacation??(/입학식|시업식|개학식/.test(e.title)?termDays[0]?.date:
      /방학식|졸업식|종업식/.test(e.title)?termDays.at(-1)?.date:undefined);
    const candidate=reference??expected;
    const date=nearestPeriod(candidate,duration,(x,offset)=>{
      const old=source.get(addDays(e.start_date,offset));
      return !!old&&old.semester>0&&calendar.get(x)?.semester===old.semester&&!occupied.has(x)&&
        (open.has(x)||(duration>1&&!isTeachingDay(old)));
    });
    if(!date){notes.push(e.title+" · 같은 학기 28일 이내에 전체 기간을 배치할 수 없습니다.");continue;}
    for(let i=0;i<duration;i++)occupied.add(addDays(date,i));
    moves.push({id:e.id,start:date,end:addDays(date,duration-1),
      reason:(vacation?"방학 경계":reference?"학기 경계":"52주 이동")+(date===candidate?"":" · 충돌로 "+distance(date,candidate)+"일 조정")});
  }
  return {goal,actual:open.size,counts,remaining,proposed,moves,notes};
}
