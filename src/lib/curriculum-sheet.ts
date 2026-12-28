import type { CurriculumDocument } from "./curriculum-design";
import type { Rectangle } from "./dynamic-table-clipboard";
import { remapLayout } from "./curriculum-layout";
import { weekRule, withSubjectExcluded, displayCurriculumHours } from "./curriculum-design";
import { type CurriculumTableModel, type WorksheetColumn, mergedGroupHours } from "./curriculum-engine";
import { CURRICULUM_AREA_META, classifyCurriculumArea } from "./curriculum-standards";
import { type TableRow, type DynamicTable, fixedSheet } from "./dynamic-table";
import { normalizePresentation } from "./dynamic-table-presentation";
import { applyWorksheetEdits } from "./curriculum-worksheet-input";

export const areas = Object.values(CURRICULUM_AREA_META).map(item=>item.label);
export const termId = (col:WorksheetColumn) => [col.grade,col.semester,col.field].join(":");
export const fields = {total:"총시수",weekly:"주당 시수",freeTotal:"자유 총시수",freeWeekly:"자유 주당",freeAdjustment:"자유 조정",year:"연간"};
export const summaryIds = ["standard","normal","delta","free","freeDelta"];
export const identities = ["area","group","subject"];
const percent = (n:number|null) => n==null?"—":(n>0?"+":"")+displayCurriculumHours(n)+"%";

export function curriculumSheet(model:CurriculumTableModel, doc:CurriculumDocument, credits:boolean, collapsed:Set<string>){
  const columns:Parameters<typeof fixedSheet>[0][number][]=[
    {id:"area",name:"영역",width:106,type:"select",options:{choices:areas}},
    {id:"group",name:"교과(군)",width:140},
    {id:"subject",name:"교과목·활동",width:170},
  ];
  if(model.showReference)columns.push(...["기준 시수","편성 시수","20% 증감","편성 시수","20% 증감"].map((name,i)=>({
    id:summaryIds[i],name,width:93,options:{appearance:{merge:false}},
  })));
  columns.push(...model.columns.map(col=>({
    id:termId(col),name:credits?col.semester+"학기 학점":fields[col.field],
    width:col.isFreeColumn?110:93,type:"number",options:{appearance:{merge:false}},
  })));
  const rows:TableRow[]=[];
  for(const section of model.sections)for(const group of section.groups){
    const merged=mergedGroupHours(group);
    const fold=collapsed.has(group.groupId);
    for(const row of fold?group.rows.slice(0,1):group.rows){
      const first=row===group.rows[0];
      const values=fold?merged.columns:row.values;
      rows.push({id:row.subject.id,cells:{
        area:[CURRICULUM_AREA_META[row.area].label],group:row.groupName,subject:fold?group.rows.map(r=>r.subject.name).join(" · "):row.subject.name,
        ...(model.showReference?{
          standard:first?String(merged.standard??"—"):"", normal:displayCurriculumHours(fold?merged.normal:row.normalTotal),
          delta:first?percent(merged.normalPercent):"",free:displayCurriculumHours(fold?merged.free:row.freeTotal),
          freeDelta:first?percent(merged.freePercent):"",
        }:{}),
        ...Object.fromEntries(model.columns.map((col,i)=>[termId(col),values[i]])),
      }});
    }
  }
  rows.push(...doc.sheet?.drafts??[]);
  const rank=new Map(doc.sheet?.order.map((id,index)=>[id,index]));
  rows.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity));
  return normalizePresentation({...fixedSheet(columns,rows),presentation:doc.sheet?.presentation});
}

export const isFilled = (row:TableRow)=>Object.entries(row.cells).some(([key,v])=>
  !summaryIds.includes(key)&&v!=null&&String(v).trim()!=="");

export function draftSubject(row:TableRow){
  const name=String(row.cells.subject??"").trim();
  const area=String(row.cells.area??"");
  const group=String(row.cells.group??"").trim()||(area&&area!=="교과"?area:"");
  if(!group||!name||group.length>60||name.length>60)throw Error("교과군과 과목명을 각각 1~60자로 입력하세요.");
  const label=CURRICULUM_AREA_META[classifyCurriculumArea(group,name)].label;
  if(area&&label!==area)throw Error(name+"의 영역과 교과군을 확인하세요. 현재 기준은 "+label+"입니다.");
  return {name,group};
}

type Edit=Parameters<typeof applyWorksheetEdits>[3][number];
export function hourEdits(row:TableRow, previous:TableRow|undefined, columns:WorksheetColumn[],subjectId=row.id,doc?:CurriculumDocument,written?:Set<string>){
  const omit=new Set<string>();
  const supplied=(id:string)=>written?written.has(id):row.cells[id]!==previous?.cells[id];
  for(const col of columns){
    if(col.field!=="total"&&col.field!=="freeTotal")continue;
    const totalId=termId(col),weeklyId=termId({...col,field:col.field==="total"?"weekly":"freeWeekly"});
    if(!supplied(totalId)||!supplied(weeklyId))continue;
    const total=row.cells[totalId],weekly=row.cells[weeklyId];
    if(weekly==null){omit.add(weeklyId);continue;}
    if(total==null){omit.add(totalId);continue;}
    if(typeof total!=="number"||typeof weekly!=="number")throw Error("시수는 숫자로 입력하세요.");
    const weeks=doc?weekRule(doc,col.grade,col.semester).count:16;
    // A rounded weekly display must never overwrite the exact semester total.
    const basis=doc?.inputBasis?.[[subjectId,col.grade,col.semester].join("|")];
    if(total/weeks===weekly&&Number.isInteger(weekly*weeks)&&basis!=="total"&&
      (basis==="weekly"||Number.isInteger(weekly)))omit.add(totalId);
    else if(Math.round(weekly*weeks)===total||Number(displayCurriculumHours(total/weeks))===weekly)omit.add(weeklyId);
    else throw Error((row.cells.subject||"새 과목")+" "+col.grade+"학년 "+col.semester+"학기 총시수와 주당 시수가 맞지 않습니다. "+weeks+"주 기준으로 확인하세요.");
  }
  const edits:Edit[]=[];
  for(const column of columns){
    const id=termId(column);
    const value=row.cells[id];
    // An explicit single-cell write also selects the input basis, even at equal values.
    const explicit=written?.has(id)&&value!=null&&(column.field==="total"||column.field==="weekly");
    if(omit.has(id)||(!explicit&&value===previous?.cells[id])||(!previous&&value==null))continue;
    if(value!=null&&typeof value!=="number"||column.field.toLowerCase().includes("weekly")&&Number(value)>100)
      throw Error("주당 시수는 0~100 범위로 입력하세요.");
    edits.push({subjectId,column,value:Number(value??0)});
  }
  return edits;
}

export function changeCurriculumSheet(doc:CurriculumDocument, before:DynamicTable, next:DynamicTable,
  columns:WorksheetColumn[],planId:string,mode:Parameters<typeof applyWorksheetEdits>[2],written?:Rectangle|Map<string,Set<string>>){
  const rect=written instanceof Map?undefined:written;
  const supplied=rect?new Set(next.columns.slice(rect.left,rect.right+1).map(c=>c.id)):undefined;
  const current=new Set(doc.cells.map(c=>c.subjectId));
  const old=new Map(before.rows.map(r=>[r.id,r]));
  const pending=new Map(doc.sheet?.drafts.map(row=>[row.id,row]));
  const edits:Edit[]=[];
  const drafts:TableRow[]=[];
  for(const [i,row] of next.rows.entries()){
    if(!current.has(row.id)){
      const cells={...pending.get(row.id)?.cells};
      for(const col of next.columns)if(!summaryIds.includes(col.id)){
        if(row.cells[col.id]===undefined)delete cells[col.id];
        else cells[col.id]=row.cells[col.id];
      }
      drafts.push({id:row.id,cells});
      continue;
    }
    const prev=old.get(row.id);
    if(!prev||identities.some(id=>String(prev.cells[id])!==String(row.cells[id])))
      throw Error("등록된 과목 연결은 덮어쓸 수 없습니다. 새 행에 입력하세요.");
    edits.push(...hourEdits(row,prev,columns,row.id,doc,written instanceof Map?written.get(row.id):rect&&i>=rect.top&&i<=rect.bottom?supplied:undefined));
  }
  const changed=applyWorksheetEdits(doc,planId,mode,edits);
  if(!changed)throw Error("붙여넣기 범위와 시수를 확인하세요. 변경사항은 적용되지 않았습니다.");
  return {...changed,sheet:{...doc.sheet,order:next.rows.map(r=>r.id),drafts,presentation:next.presentation}};
}

export function removeSubjects(doc:CurriculumDocument,rows:TableRow[]){
  const ids=new Set(rows.map(r=>r.id));
  if(doc.choiceSets?.some(set=>set.subjectIds.some(id=>ids.has(id))))
    throw Error("선택과목군 연결을 먼저 확인하고 해제하세요.");
  const registered=new Set(doc.cells.map(c=>c.subjectId));
  let next:CurriculumDocument={...doc,
    cells:doc.cells.map(cell=>ids.has(cell.subjectId)?{...cell,weekly:0,manual:0,adjustments:[]}:cell),
    inputBasis:Object.fromEntries(Object.entries(doc.inputBasis??{}).filter(([id])=>!ids.has(id.split("|")[0]))),
    autonomyGroupKeys:Object.fromEntries(Object.entries(doc.autonomyGroupKeys??{}).filter(([id])=>!ids.has(id))),
    sheet:{layout:remapLayout(doc.sheet?.layout,id=>ids.has(id)?null:id),order:doc.sheet?.order.filter(id=>!ids.has(id))??[],drafts:doc.sheet?.drafts.filter(row=>!ids.has(row.id))??[],
      presentation:doc.sheet?.presentation&&{
        merges:doc.sheet.presentation.merges.filter(m=>!m.rowIds.some(id=>ids.has(id))),
        styles:doc.sheet.presentation.styles.filter(s=>!ids.has(s.rowId))}},
  };
  for(const id of ids)if(registered.has(id))next=withSubjectExcluded(next,id,true);
  return next;
}
