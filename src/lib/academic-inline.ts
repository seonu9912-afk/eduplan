import { planningAreas as areas, type AnnualPlan } from "./academic";
import { calendarDates, type Area, type EventDraft } from "./academic-calendar";
import { addDays, isoDate } from "./domain";

export type InlineAllocation = { periods: number[]; grades: number[]; area: Area };
const compact = (s: string) => s.normalize("NFKC").replace(/\s+/g, "").replace(/～/g, "~");
export function expandInlineRange(raw: string, maximum: number): number[] {
  const values = new Set<number>();
  for (const token of compact(raw).split(",")) {
    const m = token.match(/^(\d+)(?:~(\d+))?$/);
    if (!m) throw Error("숫자, 쉼표 또는 ~로 범위를 입력하세요.");
    const a=Number(m[1]), b=Number(m[2] ?? m[1]);
    if (a<1 || b<a || b>maximum) throw Error("범위를 확인해 주세요.");
    for(let n=a;n<=b;n++) values.add(n);
  }
  return [...values].sort((a,b)=>a-b);
}
export function formatInlineRange(values: readonly number[]) {
  const sorted=[...new Set(values)].sort((a,b)=>a-b);
  const out:string[]=[];
  for(let i=0;i<sorted.length;i++){
    const start=sorted[i];let end=start;
    while(sorted[i+1]===end+1){end=sorted[++i];}
    out.push(start===end?String(start):start+"~"+end);
  }
  return out.join(", ");
}
export function parseInlinePeriod(text:string, year:number) {
  const clean=compact(text).replace(/\([일월화수목금토](?:요일)?\)/g,"").replace(/\//g,".").replace(/(\d)월/g,"$1.").replace(/일/g,"");
  const parts=clean.split("~");
  if(parts.length>2) throw Error("기간을 3.31~4.2 형식으로 입력하세요.");
  function parseDate(raw:string, previous?:string):string {
    const iso=raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    const m=raw.match(/^(\d{1,2})\.(\d{1,2})\.?$/);
    const d=raw.match(/^(\d{1,2})\.?$/);
    let date:string;
    const pad=(n:number)=>String(n).padStart(2,"0");
    if(iso)date=iso[1]+"-"+pad(+iso[2])+"-"+pad(+iso[3]);
    else if(m)date=(+m[1]<3?year+1:year)+"-"+pad(+m[1])+"-"+pad(+m[2]);
    else if(d&&previous)date=previous.slice(0,8)+pad(+d[1]);
    else throw Error("날짜를 3.3 또는 3.31~4.2 형식으로 입력하세요.");
    if(!isoDate.safeParse(date).success)throw Error("실제로 존재하는 날짜를 입력하세요.");
    return date;
  }
  const start=parseDate(parts[0]),end=parts.length===2?parseDate(parts[1],start):start;
  if(!calendarDates(year,start,end).length)throw Error("해당 학년도 안의 올바른 기간을 입력하세요.");
  return {start,end};
}
export function inlineDateLabel(date:string,weekday=true) {
  const [,m,d]=date.split("-").map(Number);
  return m+"."+d+(weekday?"("+"일월화수목금토"[new Date(date+"T12:00:00Z").getUTCDay()]+")":"");
}
export function inlinePeriodLabel(start:string,end:string,weekday=true) {
  return inlineDateLabel(start,weekday)+(start===end?"":"~"+inlineDateLabel(end,weekday));
}
export function parseInlineAllocation(raw:string, schoolGrades:readonly number[], defaultGrades=schoolGrades):InlineAllocation {
  let text=raw.normalize("NFKC").replace(/～/g,"~").replace(/\s*([,~])\s*/g,"$1").replace(/\s+(교시|학년)/g,"$1").trim();
  const gradeMatches=[...text.matchAll(/([\d~,]+)학년/g)];
  const full=(text.match(/전체(?:학년)?/g)??[]).length;
  if(gradeMatches.length>1||full>1||(full&&gradeMatches.length))throw Error("학년을 한 번만 지정하세요.");
  const grades=gradeMatches.length?expandInlineRange(gradeMatches[0][1],6):[...new Set(full?schoolGrades:defaultGrades)].sort((a,b)=>a-b);
  if(!grades.length||grades.some(g=>!schoolGrades.includes(g)))throw Error("학교에 설정된 학년을 지정하세요.");
  if(gradeMatches.length)text=text.replace(gradeMatches[0][0],"");
  if(full)text=text.replace(/전체(?:학년)?/,"");
  const periodMatches=[...text.matchAll(/([\d~,]+)(?:교시)?/g)];
  if(periodMatches.length!==1)throw Error("교시를 한 번만 지정하세요. 예: 1~2 자율자치");
  const periods=expandInlineRange(periodMatches[0][1],12);
  const remainder=compact(text.replace(periodMatches[0][0],""));
  const aliases:Record<string,Area>={"자율활동":"자율","자율자치":"자율·자치","자율자치활동":"자율·자치","자율·자치활동":"자율·자치","자치":"자율·자치","동아리활동":"동아리","진로활동":"진로","봉사활동":"봉사","학교자율":"교과","자율시간":"교과","학교자율시간":"교과","교과활동":"교과"};
  const area=areas.find(a=>a!=="없음"&&a===(aliases[remainder]??remainder));
  if(!area)throw Error("영역을 확인하세요. 예: 1~2 자율자치");
  return {periods,grades,area};
}
export function formatInlineAllocation(a:InlineAllocation, schoolGrades:readonly number[], input=false) {
  const all=schoolGrades.length===a.grades.length&&schoolGrades.every(g=>a.grades.includes(g));
  const p=formatInlineRange(a.periods)+"교시";
  const g=all?(input?"전체":""):formatInlineRange(a.grades)+"학년";
  return input?[p,g,a.area].filter(Boolean).join(" "):[p,g,a.area+String(a.periods.length)].filter(Boolean).join(" · ");
}
/** Regroup the existing grade slots without changing their canonical storage. */
export function inlineAllocations(draft:EventDraft,date:string):InlineAllocation[] {
  const byKey=new Map<string,InlineAllocation>();
  for(let p=1;p<=12;p++){
    const byArea=new Map<Area,number[]>();
    for(const grade of draft.event.target_grades){
      const area=draft.slots["g:"+grade]?.[date]?.[p];
      if(!area||area==="없음")continue;
      const grades=byArea.get(area)??[];grades.push(grade);byArea.set(area,grades);
    }
    for(const [area,raw] of byArea){
      const grades=[...new Set(raw)].sort((a,b)=>a-b);
      const key=area+":"+grades.join(",");
      const entry=byKey.get(key)??{periods:[],grades,area};
      entry.periods.push(p);byKey.set(key,entry);
    }
  }
  return [...byKey.values()].sort((a,b)=>a.periods[0]-b.periods[0]||a.grades[0]-b.grades[0]);
}
export function patchInlineAllocation(draft:EventDraft,date:string, next:InlineAllocation|null, previous?:InlineAllocation) {
  if(Object.keys(draft.slots).some(k=>k.startsWith("c:"))||draft.event.target_class_ids?.length)throw Error("학급별 예외 편성은 상세 편집에서 수정하세요.");
  if(date<draft.event.start_date||date>draft.event.end_date)throw Error("행사 기간 안의 날짜를 선택하세요.");
  const copy=structuredClone(draft);
  for(const g of previous?.grades??[]){
    for(const p of previous!.periods)delete copy.slots["g:"+g]?.[date]?.[p];
  }
  if(!next)return copy;
  if(next.grades.some(g=>!copy.event.target_grades.includes(g)))throw Error("행사 대상 학년을 먼저 상세 편집에서 변경하세요.");
  for(const g of next.grades){
    const periods=(copy.slots["g:"+g]??={})[date]??={};
    for(const p of next.periods){
      if(periods[p]&&periods[p]!=="없음")throw Error("같은 행사에서 학년·교시가 중복됩니다.");
      periods[p]=next.area;
    }
  }
  return copy;
}
/** Moving the whole interval shifts all slots, shortening never discards data silently. */
export function moveInlinePeriod(draft:EventDraft,start:string,end:string,year:number) {
  const old=calendarDates(year,draft.event.start_date,draft.event.end_date);
  const dates=calendarDates(year,start,end);
  if(!old.length||!dates.length)throw Error("행사 기간을 확인하세요.");
  const next=structuredClone(draft);
  next.event.start_date=start;next.event.end_date=end;
  const shift=old.length===dates.length&&start!==draft.event.start_date;
  for(const [scope,slots] of Object.entries(draft.slots)){
    const changed:EventDraft["slots"][string]={};
    for(const [date,periods] of Object.entries(slots)){
      if(!Object.values(periods).some(a=>a!=="없음"))continue;
      const offset=old.indexOf(date);
      if(shift&&offset<0)throw Error("기존 기간 밖 배정은 상세 편집에서 확인하세요.");
      const destination=shift?addDays(start,offset):date;
      if(destination<start||destination>end)throw Error("기간 밖 교시 배정이 있습니다. 상세 편집에서 먼저 확인하세요.");
      changed[destination]={...periods};
    }
    next.slots[scope]=changed;
  }
  return next;
}
/** Keep the existing department text field and its database limit. */
export function eventDepartments(value:string, known:readonly string[]=[]):string[] {
  if(known.includes(value.trim()))return [value.trim()];
  return [...new Set(value.split(",").map(s=>s.trim()).filter(Boolean))];
}
export function parseInlineDepartments(value:string, known:readonly string[], previous="") {
  const result:string[]=[];
  const old=eventDepartments(previous,known);
  for(const token of eventDepartments(value,known)){
    const direct=known.find(d=>d===token)||old.find(d=>d===token);
    const matches=known.filter(d=>d.includes(token));
    const choice=direct||(matches.length===1?matches[0]:undefined);
    if(!choice)throw Error(matches.length?"일치하는 부서가 여러 개입니다. 전체 부서명을 입력하세요.":"학교에 등록된 부서명을 입력하세요.");
    if(!result.includes(choice))result.push(choice);
  }
  const joined=result.join(", ");
  if(joined.length>60)throw Error("담당 부서 전체 이름은 60자 이내로 입력하세요.");
  return joined;
}
export function inlineAllocationCount(plan:AnnualPlan,changes:readonly {id:string;allocations:AnnualPlan["allocations"]}[]) {
  const changed=new Set(changes.map(c=>c.id));
  return plan.allocations.filter(a=>!a.eventId||!changed.has(a.eventId)).length+changes.reduce((n,c)=>n+c.allocations.length,0);
}
