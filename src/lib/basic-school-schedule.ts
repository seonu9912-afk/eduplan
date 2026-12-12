import { annualSchema, academicDays, type AnnualPlan } from "./academic";
import { addDays, monthRange } from "./domain";

export type BasicScheduleKey = "start" | "summer" | "winter" | "end";
export type BasicScheduleValues = Record<BasicScheduleKey, string[]>;
const patterns = { start:/시업식|입학식|개학식/, summer:/여름|하계/, winter:/겨울|동계/, end:/종업식|졸업식|졸업·종업/, early:/^학년초\s*방학$/, late:/^학년말\s*방학$/ };
const labels = {start:"시업식/입학식",summer:"여름방학",winter:"겨울방학",end:"종업식/졸업식"};
export function parseSchoolDate(raw:string,year:number):string|null {
  const value=raw.trim();
  const split=value.match(/^(\d{1,2})[.\-/\s](\d{1,2})\.?$/);
  const digits=value.match(/^\d{3,4}$/);
  if(!split&&!digits)return null;
  const month=Number(split?split[1]:value.slice(0,-2)),day=Number(split?split[2]:value.slice(-2));
  if(month<1||month>12||day<1||day>31)return null;
  const y=year+(month<3?1:0);
  const date=new Date(Date.UTC(y,month-1,day));
  if(date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return null;
  return date.toISOString().slice(0,10);
}
export const shortSchoolDate=(date:string)=>date?date.slice(5).replace("-","."):"";
export function basicScheduleValues(plan:AnnualPlan,events:readonly {title:string;start_date:string}[],year:number):BasicScheduleValues {
  const first=year+"-03-01",last=monthRange((year+1)+"-02").end;
  const within=(d:string)=>d>=first&&d<=last;
  const range=(pattern:RegExp)=>{
    const dates=[...plan.vacations.filter(v=>pattern.test(v.name)).flatMap(v=>[v.start,v.end]),...Object.entries(plan.days).filter(([,v])=>v.enabled&&v.type==="vacation"&&pattern.test(v.name)).map(([d])=>d)].filter(within).sort();
    return dates.length?[dates[0],dates[dates.length-1]]:["",""];
  };
  const milestone=(key:"start"|"end")=>{
    const derived=range(key==="start"?patterns.early:patterns.late);
    const boundary=key==="start"?derived[1]:derived[0];
    const named=Object.entries(plan.days).filter(([d,v])=>within(d)&&v.enabled&&(v.type==="instructional"||v.type==="swap")&&patterns[key].test(v.name)).map(([d])=>d).sort();
    if(boundary)return [addDays(boundary,key==="start"?1:-1)];
    const explicit=named.filter(d=>plan.days[d]?.name===labels[key]);
    if(explicit.length)return [key==="start"?explicit[0]:explicit[explicit.length-1]];
    if(named.length)return [key==="start"?named[0]:named[named.length-1]];
    const candidates=events.filter(e=>within(e.start_date)&&patterns[key].test(e.title)).map(e=>e.start_date).sort();
    return [candidates.length?(key==="start"?candidates[0]:candidates[candidates.length-1]):""];
  };
  return {start:milestone("start"),summer:range(patterns.summer),winter:range(patterns.winter),end:milestone("end")};
}
/** Change only the selected basic schedule; never overwrite another named range or day exception. */
export function updateBasicSchedule(plan:AnnualPlan,year:number,key:BasicScheduleKey,raw:string[]):AnnualPlan {
  const first=year+"-03-01",last=monthRange((year+1)+"-02").end;
  const clear=key==="winter"&&raw.every(v=>!v.trim());
  const dates=raw.map(v=>parseSchoolDate(v,year));
  const pair=key==="summer"||key==="winter";
  if(!clear&&(dates.length!==(pair?2:1)||dates.some(d=>!d)||dates.length===2&&dates[0]!>dates[1]!))throw Error("날짜 또는 기간을 확인해 주세요.");
  const next=structuredClone(plan);
  const pattern=pair?patterns[key]:key==="start"?patterns.early:patterns.late;
  const name=pair?labels[key]:key==="start"?"학년초방학":"학년말방학";
  const old=next.vacations.filter(v=>pattern.test(v.name));
  if(old.length>1)throw Error("같은 종류의 방학이 여러 구간입니다. 기본 운영·자료 관리에서 확인해 주세요.");
  next.vacations=next.vacations.filter(v=>!pattern.test(v.name));
  const legacy=Object.entries(next.days).filter(([,v])=>v.enabled&&v.type==="vacation"&&pattern.test(v.name));
  // Existing named overrides may carry custom operating data; preserve those rather than guessing.
  for(const [d,v] of legacy){
    if(v.start!=null||v.end!=null||v.gradePeriods)throw Error(d+"의 개별 운영 설정을 먼저 확인해 주세요.");
    delete next.days[d];
  }
  if(!pair){
    const target=dates[0]!;
    for(const [d,v] of Object.entries(next.days)){
      if(d!==target&&v.enabled&&(v.type==="instructional"||v.type==="swap")&&v.name===labels[key]){
        next.days[d]={...v,name:""};
      }
    }
    const current=academicDays(year,next,[]).find(d=>d.date===target);
    if(!current?.enabled||current.type!=="instructional"&&current.type!=="swap")throw Error("수업이 가능한 날짜를 지정해 주세요.");
    const v=next.days[target];
    if(v&&v.name&&!patterns[key].test(v.name))throw Error(target+"의 기존 일정은 날짜 편집에서 먼저 확인해 주세요.");
    // Do not turn a weekday-exchange rule into an ordinary day.
    next.days[target]={...(v??{type:"instructional",enabled:true,weekday:1}),name:v?.name||labels[key]};
  }
  if(!clear){
    const from=pair?dates[0]!:key==="start"?first:addDays(dates[0]!,1);
    const to=pair?dates[1]!:key==="start"?addDays(dates[0]!,-1):last;
    if(from<=to){
      if(next.vacations.some(v=>v.start<=to&&v.end>=from))throw Error("기존 방학 기간과 겹칩니다.");
      for(const [d,v] of Object.entries(next.days))if(d>=from&&d<=to&&v.enabled&&(v.type==="instructional"||v.type==="swap"))throw Error(d+"의 수업일 개별 설정과 겹칩니다.");
      next.vacations.push({name:old[0]?.name??name,start:from,end:to});
      next.vacations.sort((a,b)=>a.start.localeCompare(b.start));
    }
  }
  return annualSchema.parse(next);
}

export type BasicScheduleDraft=Partial<BasicScheduleValues>;
export type BasicPreviewRange={start:string;end:string;name:string;removed?:boolean};
export function projectBasicSchedule(plan:AnnualPlan,year:number,draft:BasicScheduleDraft){
  const errors:Partial<Record<BasicScheduleKey,string>>={};
  let projected=plan;
  // Apply the entered values as a single preview; do not save a partial draft.
  for(const field of ["start","summer","winter","end"] as const){
    const values=draft[field];
    if(!values)continue;
    try{projected=updateBasicSchedule(projected,year,field,values);}
    catch(error){errors[field]=(error as Error).message;}
  }
  const ranges:BasicPreviewRange[]=[];
  if(!Object.keys(errors).length){
    const equal=(a:AnnualPlan["vacations"][number],b:AnnualPlan["vacations"][number])=>a.start===b.start&&a.end===b.end&&a.name===b.name;
    for(const range of projected.vacations)if(!plan.vacations.some(old=>equal(old,range)))ranges.push(range);
    // A cleared winter vacation needs a visible removal preview too, even though no new range exists.
    if(draft.winter?.every(v=>!v.trim())){
      for(const range of plan.vacations.filter(v=>patterns.winter.test(v.name)))ranges.push({...range,removed:true});
      const old=basicScheduleValues(plan,[],year).winter;
      if(old[0]&&old[1]&&!ranges.some(r=>r.removed))ranges.push({start:old[0],end:old[1],name:"겨울방학",removed:true});
    }
    for(const field of ["start","end"] as const){
      const value=draft[field]?.[0],day=value&&parseSchoolDate(value,year);
      if(day)ranges.push({start:day,end:day,name:labels[field]});
    }
  }
  return {plan:Object.keys(errors).length?plan:projected,errors,ranges};
}
/** A vertical annual matrix wraps each range at month boundaries, not across unrelated cells. */
export function basicPreviewEdges(day:string,ranges:readonly BasicPreviewRange[],axis:"month"|"week"="month"){
  const range=ranges.find(r=>r.start<=day&&r.end>=day);
  if(!range)return undefined;
  const previous=addDays(day,-1),next=addDays(day,1);
  const weekDay=new Date(day+"T12:00:00Z").getUTCDay();
  const first=day===range.start||(axis==="month"?previous.slice(0,7)!==day.slice(0,7):weekDay===0);
  const last=day===range.end||(axis==="month"?next.slice(0,7)!==day.slice(0,7):weekDay===6);
  return {first,last,removed:!!range.removed};
}
