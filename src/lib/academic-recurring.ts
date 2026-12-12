import {annualSchema,isTeachingDay,academicPlanningArea,type AnnualPlan} from "./academic";
import type {AcademicDay} from "./academic";
import type {Context} from "./models";
import type {EventDraft} from "./academic-calendar";

export type RecurringRule=AnnualPlan["recurring"][number];
export const recurringKey=(r:RecurringRule)=>r.id.startsWith("series:")?r.id.split(":").slice(0,2).join(":"):r.id;
export function recurringGroups(rules:RecurringRule[]){
 const map=new Map<string,RecurringRule[]>();
 for(const rule of rules){const key=recurringKey(rule);map.set(key,[...(map.get(key)??[]),rule]);}
 return [...map.entries()].map(([key,rules])=>({key,rules}));
}
export type RecurringInput={name:string;area:RecurringRule["area"];grades:number[];weekdays:{weekday:number;start:number;end:number}[];from:string;to:string;exclude:string[]};
export function buildRecurringRules(input:RecurringInput,days:AcademicDay[],seriesId:string):RecurringRule[]{
 if(!input.name.trim()||!input.grades.length||!input.weekdays.length||input.from>input.to||!days.some(d=>d.date===input.from)||!days.some(d=>d.date===input.to))throw Error("활동명, 기간, 대상 학년 및 요일을 확인해 주세요.");
 const outside=days.filter(d=>d.date<input.from||d.date>input.to).map(d=>d.date);
 if(input.exclude.some(d=>!days.some(day=>day.date===d)))throw Error("제외일은 해당 학년도 안에서 입력해 주세요.");
 const exclude=[...new Set([...outside,...input.exclude])].sort();
 const semesters=[...new Set(days.filter(d=>d.date>=input.from&&d.date<=input.to&&d.semester>0).map(d=>d.semester))];
 if(!semesters.length)throw Error("운영 기간에 해당하는 학기를 확인해 주세요.");
 return annualSchema.shape.recurring.parse(input.grades.flatMap(grade=>semesters.flatMap(semester=>input.weekdays.map(w=>({id:seriesId+":"+grade+":"+semester+":"+w.weekday,name:input.name.trim(),area:academicPlanningArea(input.area),grade,semester,weekday:w.weekday,start:w.start,end:w.end,exclude})))));
}
export function recurringOccurrences(plan:AnnualPlan,days:AcademicDay[],context:Context){
 const drafts:Record<string,{draft:EventDraft;group:string}>={};
 if(!context.year)return drafts;
 for(const {key,rules} of recurringGroups(plan.recurring))for(const day of days){
   if(!isTeachingDay(day))continue;
   const active=rules.filter(r=>r.semester===day.semester&&r.weekday===day.weekday&&!r.exclude.includes(day.date)&&r.area!=="없음");
   if(!active.length)continue;
   const id="recurring:"+key+":"+day.date;
   const event:EventDraft["event"]={id,workspace_id:context.workspace.id,school_id:null,academic_year_id:context.year.id,title:active[0].name,start_date:day.date,end_date:day.date,event_type:"school",target_grades:[...new Set(active.map(r=>r.grade))],department:"",description:"정기 활동",activity_area:academicPlanningArea(active[0].area),version:0,created_by:context.userId,updated_at:"",target_class_ids:[],resources:[]};
   const slots:EventDraft["slots"]={};
   for(const r of active){const periods=(slots["g:"+r.grade]??={})[day.date]??={};for(let p=r.start;p<=r.end;p++)periods[p]=academicPlanningArea(r.area);}
   drafts[id]={draft:{event,slots},group:key};
 }
 return drafts;
}
