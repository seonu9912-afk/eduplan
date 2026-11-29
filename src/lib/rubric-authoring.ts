import type {RubricElement} from "./teaching";
const valid=(n:number|null|undefined):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=10000;
const round=(n:number)=>Number(n.toFixed(6));
const close=(a:number,b:number)=>Math.abs(a-b)<=0.000001;
export function rubricSummary(value:readonly RubricElement[],expected:number|null|undefined,weighted:boolean){
 const total=weighted?round(value.reduce((n,r)=>n+(valid(r.points)?r.points:0),0)):null;
 const missing=weighted?value.filter(r=>r.points===null).length:0;
 const invalid=weighted?value.filter(r=>r.points!==null&&!valid(r.points)).length:0;
 const state:"descriptive"|"empty"|"invalid"|"incomplete"|"unconfigured"|"complete"|"over"|"under"=!weighted?"descriptive":!value.length?"empty":invalid?"invalid":missing?"incomplete":!valid(expected)?"unconfigured":close(total!,expected)?"complete":total!>expected?"over":"under";
 const rows=value.map(r=>{
  const scores=r.levels.map(l=>l.points);
  const complete=weighted&&scores.length>0&&scores.every(valid);
  const max=complete?Math.max(...scores as number[]):null;
  const min=complete?Math.min(...scores as number[]):null;
  return {id:r.id,missingLevels:r.levels.filter(l=>!l.label.trim()||!l.description.trim()).length,missingScores:weighted?scores.filter(x=>x===null).length:0,invalidScores:weighted?scores.filter(x=>x!==null&&(!valid(x)||valid(r.points)&&x>r.points)).length:0,maxMismatch:weighted&&max!==null&&valid(r.points)&&!close(max,r.points),max,min};
 });
 return {total,missing,invalid,state,rows};
}
export function rubricTemplateTargets(value:readonly RubricElement[],sourceId:string,withPoints:boolean,weighted:boolean){
 const source=value.find(r=>r.id===sourceId);
 if(!source||!source.levels.length||source.levels.length>50||source.levels.some(l=>!l.label.trim())||new Set(source.levels.map(l=>l.label.trim())).size!==source.levels.length)return [];
 if(withPoints&&(!weighted||!valid(source.points)||source.levels.some(l=>!valid(l.points)||l.points>source.points!)))return [];
 return value.filter(r=>r.id!==sourceId&&r.levels.length===0&&(!withPoints||valid(r.points)&&close(r.points,source.points!)));
}
/** Copy only structure into completely empty level lists; never copy another
 * element's judgment text, never overwrite existing levels or element scores. */
export function applyRubricLevelTemplate(value:RubricElement[],sourceId:string,targetIds:readonly string[],withPoints:boolean,weighted:boolean,makeId=()=>crypto.randomUUID()):RubricElement[]{
 const source=value.find(r=>r.id===sourceId);
 const eligible=new Set(rubricTemplateTargets(value,sourceId,withPoints,weighted).map(r=>r.id));
 if(!source||!targetIds.some(id=>eligible.has(id)))return value;
 return value.map(r=>eligible.has(r.id)&&targetIds.includes(r.id)?{...r,levels:source.levels.map(l=>({id:makeId(),label:l.label,description:"",points:withPoints?l.points:null}))}:r);
}
