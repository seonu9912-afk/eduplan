import type {LevelRow} from "./reference-level-authoring";
export type LevelScope={kind:"semester"}|{kind:"standard";id:string};
export const levelPresets={five:["A","B","C","D","E"],three:["A","B","C"]} as const;
export function narrativeLevelKeys(label:string){
 return label.normalize("NFKC").trim().split(/[·･⋅,／/]+/).map(s=>s.trim().replace(/\s+/g," ").toUpperCase()).filter(Boolean);
}
const scopeKey=(r:LevelRow)=>r.standard_id??"";
export function inspectLevelRows(rows:readonly LevelRow[],standardIds?:readonly string[]){
 const known=standardIds===undefined?undefined:new Set(standardIds);
 const keyCounts=new Map<string,number>();
 const keys=(r:LevelRow)=>narrativeLevelKeys(r.label).map(key=>JSON.stringify([known?scopeKey(r):"",key]));
 for(const row of rows)for(const k of keys(row))keyCounts.set(k,(keyCounts.get(k)??0)+1);
 return rows.map((row,index)=>{
  const missingLabel=!narrativeLevelKeys(row.label).length;
  const missingDescription=!row.description.trim();
  const unresolved=!!known&&(!row.standard_id||!known.has(row.standard_id));
  const overlap=keys(row).some(k=>(keyCounts.get(k)??0)>1);
  return {index,missingLabel,missingDescription,unresolved,overlap,complete:!missingLabel&&!missingDescription&&!unresolved&&!overlap};
 });
}
/** Preserve all original rows and group labels. A group overlapping even one
 * existing label is not split or appended; no descriptions or points inferred. */
export function planLevelTemplate(rows:readonly LevelRow[],labels:readonly string[],scope:LevelScope,standardIds:readonly string[]=[],maxRows=scope.kind==="standard"?50:30){
 const scopeValid=scope.kind==="semester"||standardIds.includes(scope.id);
 const existing=new Set(rows.filter(r=>scope.kind==="semester"||r.standard_id===scope.id).flatMap(r=>narrativeLevelKeys(r.label)));
 const seen=new Set<string>();
 const candidates=labels.map(raw=>{
  const label=raw.trim(),keys=narrativeLevelKeys(label);
  const invalid=!keys.length||label.length>160||new Set(keys).size!==keys.length||/[\uE000-\uF8FF\uFFFD]/.test(label);
  const overlap=keys.some(k=>existing.has(k)||seen.has(k));
  if(!invalid&&!overlap)keys.forEach(k=>seen.add(k));
  return {label,invalid,overlap,eligible:scopeValid&&!invalid&&!overlap};
 });
 const additions=candidates.filter(c=>c.eligible).map(c=>({label:c.label,description:"",...(scope.kind==="standard"?{standard_id:scope.id,origin:{kind:"teacher" as const}}:{})}));
 return {scopeValid,candidates,additions,exceeds:rows.length+additions.length>maxRows};
}
export function appendLevelTemplate<T extends LevelRow>(rows:T[],labels:readonly string[],scope:LevelScope,standardIds:readonly string[]=[]):LevelRow[]{
 const plan=planLevelTemplate(rows,labels,scope,standardIds);
 return plan.exceeds||!plan.additions.length?rows:[...rows,...plan.additions];
}
