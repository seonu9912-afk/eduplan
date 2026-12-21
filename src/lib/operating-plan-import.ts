import JSZip from "jszip";
import { personalDraft, dynamicDraftPayloadSchema } from "./dynamic-teaching-draft";
import { emptyAssessment, emptyRubric, teachingDocumentSchema, emptyTeachingDocument, type AssessmentItem } from "./teaching";
import { defaultReportFormat, emptyEvaluationDetail } from "./teaching-format";
import { minimumLevelTotal } from "./rubric-authoring";
import { weekLinks } from "./operating-plan";

// Import only the paired lesson / assessment sections of this school form.
// Read plain text, never render the source XML or fetch embedded objects.
const children=(e:Element,name:string)=>Array.from(e.children).filter(c=>c.localName===name);
const descendants=(e:Element,name:string)=>Array.from(e.getElementsByTagNameNS("*",name));
const plain=(p:Element)=>descendants(p,"t").map(t=>t.textContent).join("").trim();
const compact=(s:string)=>s.replace(/\s/g,"");
const numeric=(s:string="")=>{
  const value=s.replace(/[()%점시간차시\s]/g,"");
  return /^\d+(\.\d+)?$/.test(value)?Number(value):null;
};
const id=()=>crypto.randomUUID();
const unsupported=()=>new Error("이 파일의 표 구성을 확인해 주세요. 학년별 주차표와 평가 세부계획이 이어진 HWPX 양식만 지원합니다.");
function rows(t:Element){
  return children(t,"tr").map(r=>children(r,"tc").map(cell=>{
    const addr=children(cell,"cellAddr")[0],span=children(cell,"cellSpan")[0];
    return {col:Number(addr?.getAttribute("colAddr")),span:Number(span?.getAttribute("rowSpan")??1),
      text:descendants(cell,"p").map(plain).filter(Boolean).join("\n")};
  }));
}
type Grid=ReturnType<typeof rows>;
const values=(table:Grid)=>table.map(r=>r.map(c=>c.text));

export function schoolWeekDates(year:number,month:number,text:string){
  const m=text.match(/^\s*(\d{1,2})\s*(?:[~～\-–]\s*(\d{1,2}))?\s*$/);
  if(!m||month<1||month>12)return null;
  const first=Number(m[1]),last=Number(m[2]??m[1]);
  const date=(mon:number,day:number)=>{
    const d=new Date(Date.UTC(year+Number(month<3),mon-1,day));
    return d.getUTCDate()===day?d.toISOString().slice(0,10):"";
  };
  const start=date(month,first),end=date(month+Number(last<first),last);
  return start&&end?{start,end}:null;
}

function task(grid:Grid,title:string,overview:string[][],n:number,warnings:string[]):AssessmentItem{
  const data=values(grid),name=overview[3][n+1];
  const item=emptyAssessment();
  if(!name||!title)throw unsupported();
  const details:NonNullable<AssessmentItem["detail"]>={lessons:numeric(data[0][5]),methods:data[1]?.[1]??"",unit_content:overview[8]?.[n+1]??"",competencies:"",standard_levels:[]};
  const notes:string[]=[];
  if(compact(name)!==compact(title)){
    warnings.push("구성표 ‘"+name+"’ · 세부표 ‘"+title+"’");
    notes.push("원문 세부표 제목 · "+title);
  }
  item.name=name;item.method=overview[5]?.[n+1]??"";
  item.period=overview[6]?.[n+1]||data[0][1];
  item.ratio=numeric(overview[2][n]);item.points=numeric(overview[4][n+1]);
  if(item.ratio!==numeric(data[0][3])||compact(item.period)!==compact(data[0][1])){
    const note="세부표 시기 "+data[0][1]+" · 비율 "+data[0][3];
    notes.push(note);warnings.push(name+" · "+note+" 확인");
  }
  item.detail=details;item.stages=[];
  const header=data.findIndex(r=>compact(r[0])==="단계"&&compact(r[1])==="배점");
  if(header<0)throw unsupported();
  const refs:string[]=[];
  let current="";
  for(const r of data.slice(2,header)){
    const key=compact(r[0]);
    if(key==="성취기준"){current=r.at(-1)??"";refs.push(current);continue;}
    if(key==="교과역량"){details.competencies=r.at(-1)??"";continue;}
    if(r.length>=2){
      const code=current.match(/\[[^\]]+\]/)?.[0]??"";
      details.standard_levels.push({label:[code,r.at(-2)].filter(Boolean).join(" "),description:r.at(-1)??""});
    }
  }
  item.element=refs.join("\n");
  const overviewRef=overview[7]?.[n+1];
  if(overviewRef)notes.push("구성표 성취기준 · "+overviewRef);
  for(let k=header+1;k<data.length;k+=2){
    const parts=data[k];
    if(compact(parts[0])==="총점"){
      const total=numeric(parts[1]),low=numeric(parts[2]?.match(/\(\s*([\d.]+)\s*\)/)?.[1]);
      const sum=item.rubric.reduce((a,r)=>a+(r.points??0),0);
      if(total===null||total!==sum||total!==item.points){
        const message="세부표 총점 "+(total===null?"공란":total+"점")+" · 요소 합계 "+sum+"점";
        warnings.push(name+" · "+message);notes.push(message);
      }
      if(low!==null&&low!==minimumLevelTotal(item.rubric)){
        warnings.push(name+" · 최하점 합계 확인");notes.push(parts[2]);
      }
      break;
    }
    const scores=data[k+1];
    if(!scores?.length||parts.length<scores.length+2||scores.some(s=>s.trim()&&numeric(s)===null))throw unsupported();
    const meta=parts.slice(0,-scores.length);
    const newStage=grid[k][0].col===0;
    if(newStage)item.stages.push({id:id(),title:meta.length>=4?meta[2]:meta[0]+"단계",description:""});
    const criterion=emptyRubric();
    criterion.stage_id=item.stages.at(-1)?.id;
    criterion.element=meta.at(-1)??"";
    criterion.points=numeric(meta[newStage?1:0]);
    criterion.levels=scores.map((s,i)=>({id:id(),points:numeric(s),label:(i+1)+"수준",description:parts[meta.length+i]}));
    item.rubric.push(criterion);
  }
  item.notes=notes.join("\n");
  return item;
}

function parseGrade(lesson:Element,assessment:Element){
  const tables=descendants(lesson,"tbl").map(rows);
  const heading=tables[0]?.[0]?.[0]?.text??"";
  const match=heading.match(/(\d{4})학년도\s*(\d)학년\s*([12])학기/);
  const meta=tables.find(t=>t[0]?.[0]?.text==="학교명")?.[1];
  const weekly=tables.find(t=>t[0]?.[0]?.text==="월"&&t[0]?.[1]?.text==="주");
  if(!match||!meta||!weekly||weekly.length<3||weekly.length>502)throw unsupported();
  const year=Number(match[1]),grade=Number(match[2]),semester=Number(match[3]),subject=meta[1].text;
  const doc=emptyTeachingDocument(semester);
  doc.report={weekly_hours:numeric(meta[4]?.text),format:defaultReportFormat()};
  const ev=doc.evaluations[0],detail=emptyEvaluationDetail();
  ev.detail=detail;
  const warnings:string[]=[];
  let section:"purpose"|"direction"|"policy"|null=null;
  let prev="",overview:string[][]|null=null;
  for(const p of children(assessment,"p")){
    const table=descendants(p,"tbl")[0];
    if(!table){
      const text=plain(p);
      if(!text)continue;
      prev=text;
      if(/^1\.\s*평가의\s*목적/.test(text)){section="purpose";continue;}
      if(/^2\.\s*평가의\s*기본\s*방향/.test(text)){section="direction";continue;}
      if(section)detail[section]+=(detail[section]?"\n":"")+text;
      continue;
    }
    const grid=rows(table),data=values(grid),key=compact(data[0]?.[0]??"");
    if(key==="Ⅱ"){section="policy";continue;}
    if(key==="Ⅲ"){section=null;continue;}
    if(section==="policy"){detail.absence_policy=data.flat().join("\n");continue;}
    if(key==="기준성취율")detail.score_bands=data.slice(1).map(r=>({label:r[1],description:r[0]}));
    else if(key.includes("성취수준"))detail.semester_levels=data.slice(1).map(r=>({label:r[0],description:r[1]}));
    else if(data[3]?.[0]==="영역")overview=data;
    else if(key==="평가시기"&&overview)ev.items.push(task(grid,prev,overview,ev.items.length,warnings));
  }
  if(!overview||!ev.items.length||ev.items.length!==overview[3].length-1)throw unsupported();
  const draft=personalDraft(id),table=draft.table;
  table.columns=table.columns.map((c,i)=>i<5||i>8?c:{...c,options:{appearance:{group:"수업-평가 계획",wrap:true,merge:true,print:true,style:{v:"top"}}}});
  table.rows=weekly.slice(2).map(()=>({id:id(),cells:{}}));
  table.presentation={merges:[],styles:[]};
  for(const [i,row] of weekly.slice(2).entries()){
    for(const {col,span,text} of row){
      if(col<0||col>=10||!Number.isInteger(span)||span<1||i+span>table.rows.length)throw unsupported();
      const columnId=table.columns[col].id;
      const group=table.rows.slice(i,i+span);
      if(span>1)table.presentation.merges.push({columnId,rowIds:group.map(r=>r.id)});
      for(const target of group)target.cells[columnId]=text;
    }
  }
  const candidates:{row:string;marker:string;name:string;task:string}[]=[];
  for(const {cells,id:row} of table.rows){
    const raw=(key:string)=>String(cells["base:"+key]??"");
    const m=Number(raw("month")),w=Number(raw("week")),day=raw("day");
    const dates=schoolWeekDates(year,m,day);
    if(!dates)throw Error(grade+"학년 "+m+"월 "+w+"주의 날짜 ‘"+day+"’를 확인해 주세요.");
    const ids:string[]=[];
    const method=raw("assessment_method").replace(/★\s*수행평가\s*연계\s*\(([^)]+)\)/g,(full,title:string)=>{
      const matches=ev.items.filter(a=>compact(a.name)===compact(title));
      if(matches.length!==1){
        const options=ev.items.filter(a=>compact(a.notes).includes("원문세부표제목·"+compact(title))&&compact(a.name).startsWith(compact(title)+"("));
        if(options.length===1)candidates.push({row,marker:full,name:options[0].name,task:options[0].id});
        else warnings.push(m+"월 "+w+"주 · "+full+" 연결 확인");
        return full;
      }
      ids.push(matches[0].id);return "";
    }).trim();
    Object.assign(cells,{"base:month":m,"base:week":w,"base:day":dates,"base:standards":{note:raw("standards"),ids:[]},
      "base:assessment_method":method,"base:alignment":{note:raw("alignment"),ids:[...new Set(ids)]},"base:note":{note:raw("note"),ids:[]}});
  }
  const parsed=dynamicDraftPayloadSchema.safeParse(draft);
  const plan=teachingDocumentSchema.safeParse(doc);
  if(!parsed.success||!plan.success)throw Error(grade+"학년의 셀 길이·점수·병합 범위를 확인해 주세요.");
  const links=weekLinks(table).reduce((n,w)=>n+w.ids.length,0);
  return {year,grade,semester,subject,document:plan.data,draft:parsed.data,warnings,links,candidates};
}

export type ImportedPlan=ReturnType<typeof parseGrade>;
export async function readOperatingPlans(file:File):Promise<ImportedPlan[]>{
  if(file.size>12*1024*1024||!file.name.toLowerCase().endsWith(".hwpx"))throw Error("12MB 이하의 HWPX 파일을 선택하세요.");
  const archive=await JSZip.loadAsync(await file.arrayBuffer());
  const names=Object.keys(archive.files).filter(n=>/^Contents\/section\d+\.xml$/.test(n)).sort((a,b)=>a.localeCompare(b,"en",{numeric:true}));
  if(!names.length||names.length%2||names.length>12)throw unsupported();
  const result:ImportedPlan[]=[];
  let remaining=12*1024*1024;
  async function section(name:string){
    const entry=archive.file(name);
    if(!entry)throw unsupported();
    // JSZip provides this per-entry stream, but its types only declare archive streams.
    const stream=(entry as typeof entry & {internalStream(type:"uint8array"):JSZip.JSZipStreamHelper<Uint8Array>}).internalStream("uint8array");
    const xml=await new Promise<string>((resolve,reject)=>{
      const decoder=new TextDecoder();
      let source="";
      stream.on("data",chunk=>{
        remaining-=chunk.length;
        if(remaining<0){stream.pause();reject(unsupported());return;}
        source+=decoder.decode(chunk,{stream:true});
      }).on("error",reject).on("end",()=>resolve(source+decoder.decode())).resume();
    });
    if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw unsupported();
    const doc=new DOMParser().parseFromString(xml,"application/xml");
    if(doc.getElementsByTagName("parsererror").length)throw unsupported();
    return doc.documentElement;
  }
  for(let i=0;i<names.length;i+=2)result.push(parseGrade(await section(names[i]),await section(names[i+1])));
  return result;
}
