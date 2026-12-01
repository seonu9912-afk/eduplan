import { calculateAcademic, dayTypes, isTeachingDay, type AnnualPlan } from "./academic";
import { hoursRange } from "./academic-rebuild";
import type { ExportData } from "./academic-workbook";
import type { TeachingReport } from "./teaching-report";

export const exportKinds = [
  ["monthly","주요 학사일정","월별 달력 및 주요 교육활동"],
  ["weekly","주별 수업일수·시수 현황","요일별 누적 수업 횟수 및 학년별 시수"],
  ["creative","창의적 체험활동 운영계획표","학기·학년별 활동과 영역별 시수"],
  ["annual","연간 학사력","3월~다음 해 2월 학사일"],
  ["events","행사 편성 목록","행사별 날짜·교시 편성 및 비고"],
  ["hours","시수 확보 현황","교육과정 기준 시수 비교"]
] as const;
export type ExportKind = typeof exportKinds[number][0];
export type SchoolExportOptions = {paper:"A3"|"A4";grade:number;semester:number;selected:readonly ExportKind[]};
export type ExportCell=string|number;
export type SchoolTable={kind:ExportKind;name:string;title:string;headers:string[];widths:number[];rows:ExportCell[][];orientation:"portrait"|"landscape";note:string;weeklyGrades?:number[]};
const weekday=["일","월","화","수","목","금","토"];
const areas=["자율·자치","동아리","스포츠 동아리","진로","봉사","학교자율시간"];
const dateWeekday=(d:string)=>new Date(d+"T12:00:00Z").getUTCDay();
const range=(n:number[])=>n.length?hoursRange(n):"—";
const val=(counts:Record<string,number>,key:string)=>key==="창체"?["자율","자율·자치","동아리","스포츠 동아리","진로","봉사"].reduce((n,k)=>n+(counts[k]??0),0):key==="자율·자치"?(counts["자율"]??0)+(counts["자율·자치"]??0):counts[key]??0;
function periodText(values:number[]){
 const sorted=[...new Set(values)].sort((a,b)=>a-b);const ranges:string[]=[];let start=sorted[0],end=start;
 for(const p of sorted.slice(1)){if(p===end+1)end=p;else{ranges.push(start===end?String(start):start+"~"+end);start=end=p;}}
 if(start!==undefined)ranges.push(start===end?String(start):start+"~"+end);return ranges.join("·")+"교시";
}
export function buildSchoolTables(year:number,plan:AnnualPlan,data:ExportData,options:SchoolExportOptions,schoolName:string,label:string,linkedReport?:ReturnType<typeof calculateAcademic>):SchoolTable[]{
 const report=linkedReport??calculateAcademic(year,plan,data.grades,data.semesters,data.classes,true);
 const grades=data.grades.filter(g=>!options.grade||g===options.grade);
 const terms=[1,2].filter(t=>!options.semester||options.semester===t);
 const selected=new Set(options.selected);
 const tables:SchoolTable[]=[];
 const prefix=year+"학년도 "+schoolName;
 const note=label+" · 배정 점검 "+report.warnings.length+"건"+(report.warnings.length?" · 확인 전 잠정 자료":"");
 const eventsFor=(date:string)=>data.events.filter(e=>e.start_date<=date&&e.end_date>=date&&(!options.grade||!e.target_grades.length||e.target_grades.includes(options.grade)));
 const eventText=(date:string)=>eventsFor(date).map(e=>{
   const slots=plan.allocations.filter(r=>r.eventId===e.id&&r.date===date);
   const periods=slots.flatMap(r=>Object.entries(r.areas).some(([g,a])=>a!=="없음"&&(!options.grade||Number(g)===options.grade))?Array.from({length:r.end-r.start+1},(_,i)=>r.start+i):[]);
   const audience=e.target_grades.length&&e.target_grades.length<data.grades.length?e.target_grades.join("·")+"학년":"";
   return e.title+([audience,periods.length?periodText(periods):""].filter(Boolean).length?" ("+[audience,periods.length?periodText(periods):""].filter(Boolean).join(", ")+")":"");
 }).join("\n");
 const dayText=(d:typeof report.days[number])=>[d.type==="swap"?"→"+weekday[d.weekday]+"요일 수업":d.type==="instructional"?"":d.name||dayTypes[d.type],!d.enabled?"사용 해제":"",eventText(d.date)].filter(Boolean).join("\n");
 if(selected.has("monthly")){
  const months=[...new Set(report.days.filter(d=>!options.semester||d.semester===options.semester).map(d=>d.date.slice(0,7)))];
  for(const month of months){
   const days=report.days.filter(d=>d.date.startsWith(month));
   const offset=(dateWeekday(days[0].date)+6)%7;
   const cells:Array<ExportCell>=Array(offset).fill("");
   for(const d of days)cells.push(Number(d.date.slice(8))+"\n"+dayText(d));
   while(cells.length%7)cells.push("");
   const rows:ExportCell[][]=[];for(let i=0;i<cells.length;i+=7)rows.push(cells.slice(i,i+7));
   tables.push({kind:"monthly",name:month+" 달력",title:prefix+" "+Number(month.slice(5))+"월 주요 학사일정",headers:["월","화","수","목","금","토","일"],widths:[24,24,24,24,24,18,18],rows,orientation:"landscape",note});
  }
 }
 const scopeDaily=(grade:number)=>{const classes=(data.classes??[]).filter(c=>c.grade===grade);return classes.length?classes.map(c=>report.classDetails.filter(r=>r.classId===c.id)):[report.details.filter(r=>r.grade===grade)];};
 if(selected.has("weekly"))for(const term of terms){
   const days=report.days.filter(d=>d.semester===term);
   const groups=new Map<string,typeof days>();
   for(const d of days){const date=new Date(d.date+"T12:00:00Z");date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);const key=date.toISOString().slice(0,10);const group=groups.get(key)??[];group.push(d);groups.set(key,group);}
   const cumulative=Array(7).fill(0) as number[];
   const categories=["교과","창체",...areas,...(linkedReport?["미확인"]:[])];
   const scopeByGrade=new Map(grades.map(g=>[g,scopeDaily(g)]));
   const summarize=(dates:Set<string>,grade:number,key:string)=>range((scopeByGrade.get(grade)??[]).map(rows=>rows.filter(r=>r.semester===term&&dates.has(r.date)).reduce((n,r)=>n+(key==="미확인"?r.unknown:val(r.counts,key)),0)));
   const display=(dates:Set<string>,key:string)=>grades.map(g=>summarize(dates,g,key));
   const rows:ExportCell[][]=[];
   let week=0;
   for(const group of groups.values()){
    const dayCells=Array(7).fill("") as string[];
    for(const d of group){
     const active=isTeachingDay(d);if(active)cumulative[d.weekday]++;
     dayCells[(dateWeekday(d.date)+6)%7]=Number(d.date.slice(5,7))+"/"+Number(d.date.slice(8))+" "+(active?weekday[d.weekday]+cumulative[d.weekday]:d.name||dayTypes[d.type]);
    }
    const dates=new Set(group.map(d=>d.date));
    const activities=group.flatMap(d=>eventsFor(d.date).map(e=>Number(d.date.slice(5,7))+"/"+Number(d.date.slice(8))+" "+e.title));
    const effective=report.assignments.filter(a=>a.semester===term&&dates.has(a.date)&&grades.includes(a.grade));
    const details=[...new Set(effective.map(a=>a.date.slice(5)+" "+a.title+" ("+a.area+(a.source==="recurring"?"·반복":a.source==="timetable"?"·시간표":"")+")"))];
    rows.push([++week,...dayCells,group.filter(isTeachingDay).length,...categories.flatMap(k=>display(dates,k)),[...new Set([...activities,...details])].join("\n")]);
   }
   const allDates=new Set(days.map(d=>d.date));
   rows.push(["학기 합계",...[1,2,3,4,5,6,0].map(w=>cumulative[w]),days.filter(isTeachingDay).length,...categories.flatMap(k=>display(allDates,k)),""]);
   tables.push({kind:"weekly",name:term+"학기 주별 현황",title:prefix+" "+term+"학기 주별 수업일수·시수 현황",headers:["주","월","화","수","목","금","토","일","수업일수",...categories.flatMap(k=>grades.map(g=>k+"\n"+g+"학년")),"주요 행사 및 편성"],widths:[8,13,13,13,13,13,10,10,10,...categories.flatMap(()=>grades.map(()=>8)),38],rows,orientation:"landscape",weeklyGrades:grades,note:note+" · 학급 간 차이는 범위로 표시. 요일 횟수는 실제 적용 요일 기준."});
 }
 if(selected.has("creative"))for(const term of terms)for(const grade of grades){
   const classes=(data.classes??[]).filter(c=>c.grade===grade);
   const scopes=classes.length?classes.map(c=>c.class_number):[undefined];
   const candidates=scopes.map(classNumber=>{
    const assigned=report.assignments.filter(a=>a.semester===term&&a.grade===grade&&a.classNumber===classNumber);
    const groups=new Map<string,{date:string;title:string;department:string;area:string;source:string;periods:number[]}>();
    for(const a of assigned){const area=a.area==="자율"?"자율·자치":a.area;const key=JSON.stringify([a.date,a.source,a.sourceId,a.title,a.department,area]);const g=groups.get(key)??{date:a.date,title:a.title,department:a.department,area,source:a.source,periods:[]};g.periods.push(a.period);groups.set(key,g);}
    const rows:ExportCell[][]=[...groups.values()].sort((a,b)=>a.date.localeCompare(b.date)||Math.min(...a.periods)-Math.min(...b.periods)).map(a=>[a.date.slice(5),weekday[dateWeekday(a.date)],periodText(a.periods),a.title,a.department,a.source==="recurring"?a.area+" (반복)":a.source==="timetable"?a.area+" (시간표)":a.area,...areas.map(k=>a.area===k?new Set(a.periods).size:"")]);
    rows.push(["학기 계","","","","","",...areas.map(k=>assigned.filter(a=>(a.area==="자율"?"자율·자치":a.area)===k).length)]);
    return {classNumber,rows};
   });
   const identical=candidates.every(c=>JSON.stringify(c.rows)===JSON.stringify(candidates[0].rows));
   for(const item of identical?candidates.slice(0,1):candidates){
    const scope=grade+"학년"+(!identical?" "+item.classNumber+"반":"");
    tables.push({kind:"creative",name:term+"학기 "+scope+" 창체",title:prefix+" "+term+"학기 "+scope+" 창의적 체험활동 운영계획",headers:["일자","요일","교시","내용","부서","구분",...areas],widths:[12,8,13,34,16,18,11,10,14,10,10,13],rows:item.rows,orientation:"landscape",note:note+" · 실제 시수에 반영된 교시만 표시. 학교자율시간은 창체 합계와 별도."});
   }
 }
 return tables;
}
export function schoolTablesToHwpx(tables:SchoolTable[],title:string):TeachingReport{
 return {title,sections:tables.map(t=>{
   const grades=t.weeklyGrades;
   if(grades?.length){
     const columns=t.headers.slice(9,-1);const starts=columns.filter((_,i)=>i%grades.length===0).map(h=>h.split("\n")[0]);
     const headers=[...t.headers.slice(0,9),...starts.map(k=>k+"\n("+grades.join("/")+"학년)"),t.headers.at(-1)!];
     const widths=[...t.widths.slice(0,9),...starts.map(()=>13),38];
     const rows=t.rows.map(r=>[...r.slice(0,9).map(String),...starts.map((_,i)=>r.slice(9+i*grades.length,9+(i+1)*grades.length).join("/")),String(r.at(-1)??"")]);
     return {title:t.title,orientation:t.orientation,blocks:[{kind:"table" as const,headers,widths,rows},{kind:"text" as const,text:t.note+" 시수는 "+grades.join("·")+"학년 순서."}]};
   }
   return {title:t.title,orientation:t.orientation,blocks:[{kind:"table" as const,headers:t.headers,widths:t.widths,rows:t.rows.map(r=>r.map(String))},{kind:"text" as const,text:t.note}]};
 })};
}
