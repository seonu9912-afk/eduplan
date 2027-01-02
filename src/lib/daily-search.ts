export const dailyGoals = {
  preserve: { label:"교과 시수 유지형", explanation:"기존 담당 교사가 수업하는 양방향 교환을 우선해요. 바뀌는 교시가 늘 수 있어요." },
  minimal: { label:"변경 최소화형", explanation:"바뀌는 교시와 교원을 줄여요. 교환보다 보결이 많아질 수 있어요." },
  balanced: { label:"교원 부담 분산형", explanation:"특정 교원의 하루 수업 및 보결 집중을 줄여요. 기존 복무나 과거 보결 이력은 알 수 없어요." },
  sameDay: { label:"당일 해결형", explanation:"다른 날짜의 변경을 줄여요. 해당 날짜의 보결이 많아질 수 있어요." },
} as const;
export type DailyGoal = keyof typeof dailyGoals;
export type BatchMetrics = { dates:string[]; changes:number; teachers:number; classes:number; peakCover:number; peakDay:number; crossDate:number; plannedSubjectDifference:number };

export function rankDaily(goal:DailyGoal,m:BatchMetrics,coverCount:number,solved:number,from:string,to:string){
    const costs = goal==="preserve" ? [coverCount,m.changes,m.crossDate] :
      goal==="minimal" ? [m.changes,m.teachers,m.dates.length,coverCount] :
      goal==="balanced" ? [m.peakCover,m.peakDay,m.teachers,coverCount] :
      [m.crossDate,m.dates.filter(date=>date<from||date>to).length,m.changes,coverCount];
    return [-solved,...costs];
  }
export function less(a:number[],b:number[]) {
    for(let i=0;i<a.length;i++) if(a[i]!==b[i]) return a[i]<b[i];
    return false;
  }

// Both the published calendar and the local lab verify the final placement atomically.
export function rotationCandidates<T>(source:T,pool:T[],teacher:(l:T)=>unknown,allowed:(from:T,to:T)=>boolean,validate:(second:T,third:T)=>void){
 const candidates:{target:T;third:T}[]=[];
 let examined=0;
 for(const target of pool){
  if(!allowed(source,target))continue;
  for(const third of pool){
   if(target===third||new Set([teacher(source),teacher(target),teacher(third)]).size<2||
      !allowed(target,third)||!allowed(third,source))continue;
   if(++examined>96||candidates.length===8)return {candidates,limited:true};
   try{validate(target,third);candidates.push({target,third});}catch{continue;}
  }
 }
 return {candidates,limited:false};
}
export function compactDailySubject(subject:string){
  const normalized=subject.replace(/[\s·ㆍ]/g,"");
  if(["자율자치활동","자율활동"].includes(normalized))return "자율";
  if(normalized==="동아리활동")return "동아리";
  if(["학교스포츠클럽","학교스포츠클럽활동","스포츠클럽활동","스포츠클럽"].includes(normalized))return "스포츠";
  if(normalized==="진로활동")return "진로";
  return subject;
}
