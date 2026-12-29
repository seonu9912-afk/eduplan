import type { AssessmentItem,TeachingDocument } from "./teaching";
type Evaluation=TeachingDocument["evaluations"][number];
export const assessmentTypes=["정기시험","수행평가","기타"] as const;
const tolerance=0.000001;
const rounded=(n:number)=>Number(n.toFixed(6));
const valid=(n:number|null,max:number):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=max;
export function assessmentComposition(evaluation:Pick<Evaluation,"mode"|"items">){
  const weighted=evaluation.mode==="weighted";
  const items=evaluation.items;
  const missing=items.filter(a=>a.ratio===null);
  const invalid=items.filter(a=>a.ratio!==null&&!valid(a.ratio,100));
  const sum=weighted?rounded(items.reduce((n,a)=>n+(valid(a.ratio,100)?a.ratio:0),0)):null;
  const byType=assessmentTypes.map(type=>{
    const selected=items.filter(a=>a.type===type);
    const known=selected.every(a=>valid(a.ratio,100));
    return {type,count:selected.length,ratio:weighted&&known?rounded(selected.reduce((n,a)=>n+(a.ratio??0),0)):null};
  });
  const state:"descriptive"|"empty"|"invalid"|"over"|"incomplete"|"complete"|"under"=!weighted?"descriptive":!items.length?"empty":invalid.length?"invalid":sum!>100+tolerance?"over":missing.length?"incomplete":Math.abs(sum!-100)<=tolerance?"complete":"under";
  const remainder=weighted&&missing.length===1&&!invalid.length&&sum!<=100
    ?{itemId:missing[0].id,ratio:rounded(100-sum!)}:null;
  const missingPoints=weighted?items.filter(a=>a.points===null).length:0;
  const invalidPoints=weighted?items.filter(a=>a.points!==null&&!valid(a.points,10000)).length:0;
  return {weighted,state,sum,byType,missingRatios:weighted?missing.length:0,invalidRatios:weighted?invalid.length:0,missingPoints,invalidPoints,remainder};
}
/** Apply only the single explicitly missing ratio; never redistribute entered values. */
export function fillRemainingAssessmentRatio(evaluation:Evaluation):Evaluation{
  const fill=assessmentComposition(evaluation).remainder;
  if(!fill)return evaluation;
  return {...evaluation,items:evaluation.items.map(item=>item.id===fill.itemId?{...item,ratio:fill.ratio}:item)};
}
export function ratioLabel(item:AssessmentItem):string{
  return valid(item.ratio,100)?rounded(item.ratio)+"%":"미입력";
}

/** Use the existing authored period, not an inferred date from the school calendar. */
export function assessmentPeriodLabel(item: Pick<AssessmentItem,"period"|"start"|"end">): string {
  const period=item.period.trim();
  if(period)return period;
  if(item.start && item.end && item.start!==item.end)return item.start+" ~ "+item.end;
  return item.start || item.end || "미입력";
}
