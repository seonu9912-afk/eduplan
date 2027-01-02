"use client";
import {useMemo,useRef,useState} from "react";
import {Download,Printer} from "lucide-react";
import {Button} from "@/components/ui/button";
import {SearchField} from "@/components/ui/search-field";
import {ToolbarIconButton} from "@/components/ui/page-toolbar";
import {ReaderViewSegment} from "../reader-controls";
import {toast} from "@/lib/toast-store";
import {conditionMarks} from "@/lib/lab/marks";
import {WeeklyGrid,Tags,Markers} from "./weekly-grid";
import {Drawer} from "@/components/ui/drawer";
import {groups,type Semester,type Model} from "@/lib/lab/planner.js";
import {reviewModes,reviewTables,reviewSheet,type ReviewMode,type ReviewTable} from "@/lib/lab/review";
import type {Edit} from "./planner";

type Props={s:Semester;m:Model;edit:Edit;blocked:boolean;incomplete:boolean;apply:()=>void;go:(page:number)=>void};
export function PlannerReview({s,m,edit,blocked,incomplete,apply,go}:Props){
 const [mode,view]=useState<ReviewMode>("teacher"),[query,search]=useState(""),[detail,show]=useState<Model["units"][number]>();
 const [target,select]=useState<{name:string;slot?:number}>();
 const container=useRef<HTMLDivElement>(null);
 const tables=useMemo(()=>reviewTables(s,m,mode),[s,m,mode]);
 const results=tables.filter(t=>t.title.includes(query.trim()));
 const units=new Map(m.units.map(u=>[u.id,u]));
 const approved=m.warnings.filter(w=>s.ok[JSON.stringify(w)]).length;
 function locate(name:string,id?:string){
  const u=m.units.find(x=>x.id===id);
  const teacher=m.teachers.includes(name)?name:u?.ts[0];
  const group=groups.includes(name)?name:u?.gs.length?groups[u.gs[0]]:undefined;
  const next=groups.includes(name)?"group":teacher?"teacher":"group";
  const label=next==="teacher"?teacher:group;
  if(!label)return;
  view(next);search("");select({name:label,slot:id?s.plan[id]:undefined});
  requestAnimationFrame(()=>{
   const root=container.current;
   const section=Array.from(root?.querySelectorAll("section")??[]).find(e=>e.dataset.name===label);
   (section?.querySelector("[data-located]")??section)?.scrollIntoView({block:"center",inline:"nearest"});
  });
 }
 async function send(list:ReviewTable[],kind:"xlsx"|"print"){
  try{
   const {output}=await import("./lab-output");
   await output(list.map(t=>reviewSheet(s,t)),{row:0,col:0,end:0,right:0,address:"A1"},
    {scope:"sheet",includeHead:true,email:false,rights:false,widthOnly:false,landscape:true,fit:true,repeat:true,paper:"A4",margin:10},kind);
  }catch(e){toast.error(e instanceof Error?e.message:"내보내기에 실패했습니다.");}
 }
 function tools(list:ReviewTable[],label:string){
  return <><ToolbarIconButton aria-label={label+" 엑셀 다운로드"} disabled={!list.length} onClick={()=>send(list,"xlsx")}><Download/></ToolbarIconButton>
   <ToolbarIconButton aria-label={label+" 인쇄"} disabled={!list.length} onClick={()=>send(list,"print")}><Printer/></ToolbarIconButton></>;
 }
 return <div className="lab-review">
  <Drawer title="연결된 수업" open={!!detail} onOpenChange={v=>{if(!v)show(undefined);}} trackFormChanges={false} className="lab-drawer">
   {detail?.raw.map(k=><p key={k}>{m.options[k]}</p>)}
  </Drawer>
  <aside aria-label="편성 점검">
   <h2>편성 점검</h2>
   <dl>{[["배정 완료",(m.units.length-m.pending.length)+" / "+m.units.length],["미배치",m.pending.length],["학급 시수 차이",m.gaps.length],["조건 위반",m.warnings.length],["승인 완료",approved]].map(([k,v])=>
    <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
   <Button disabled={blocked} onClick={apply}>기본 시간표 적용</Button>
   <div className="lab-findings">
    {!blocked&&<p className="text-primary">{approved?"승인 포함 · 점검 완료":"모든 편성 조건을 충족했습니다."}</p>}
    {!m.units.length&&<Button variant="ghost" onClick={()=>go(1)}>수업 배당 입력</Button>}
    {incomplete&&<Button variant="ghost" onClick={()=>go(2)}>미완성 수업 구성 확인</Button>}
    {m.gaps.map(([g,n])=><button key={g} onClick={()=>locate(g)}>{g} · 기준 대비 {n>0?"+":""}{n}시수</button>)}
    {m.pending.length>0&&<Button size="sm" variant="outline" onClick={()=>go(3)}>미배치 수업 편성</Button>}
    {m.pending.map(u=><button key={u.id} onClick={()=>u.unlinked?go(2):locate(u.ts[0],u.id)}>{u.unlinked?"분반 연결 필요":"미배치"} · {u.title} {m.desc(u)}</button>)}
    {m.warnings.map((w,index)=>{
     const key=JSON.stringify(w);
     return <div key={key+index}>
      <div className="flex items-start gap-2"><button className="grow" onClick={()=>locate(w[0],w[2])}><strong>{w[0]}</strong></button>
      <Button size="sm" variant={s.ok[key]?"secondary":"default"} onClick={()=>edit(d=>{d.ok[key]=!d.ok[key];})}>{s.ok[key]?"승인 취소":"승인"}</Button></div>
      <button onClick={()=>locate(w[0],w[2])}>{w[1]}</button>{s.ok[key]&&<p className="text-emerald-600">✓ 승인 완료</p>}</div>;
    })}
   </div>
  </aside>
  <div className="lab-review-main">
   <div className="lab-review-bar">
    <ReaderViewSegment variant="page" label="시간표 조회 기준" value={mode} options={(Object.keys(reviewModes) as ReviewMode[]).map(value=>({value,label:reviewModes[value]}))}
     onChange={v=>{view(v);search("");select(undefined);container.current?.scrollTo(0,0);}}/>
    <SearchField compact aria-label="시간표 검색" placeholder={mode==="teacher"?"교사명 또는 과목":"시간표 검색"} value={query} onValueChange={search}/>
    {tools(results,query?"검색 결과":"전체")}
   </div>
   <div className="lab-review-scroll" ref={container}>
    <div className="lab-grades">
     {!results.length&&<p>표시할 시간표가 없습니다.</p>}
     {results.map(t=><section key={mode+t.name} data-name={t.name} className={target?.name===t.name?"lab-located":""}>
      <div className="flex items-center"><h2 className="mr-auto">{t.title}</h2>{tools([t],t.name)}</div>
      <WeeklyGrid title={t.title} s={s}>{(p,active)=>active.map(i=>{
       const k=i*20+p,c=t.cells.get(k);
       return <td key={k} data-status={c?.text==="수업없음"?"–":undefined} data-located={target?.name===t.name&&target.slot===k||undefined}
        >
        {mode==="teacher"&&!c?.ids.length&&<Markers marks={conditionMarks(s.ban[t.name]?.[k])}/>}
        {c?.ids.map(id=><Tags teacher={mode==="teacher"?t.name:undefined} key={id} s={s} m={m} u={units.get(id)!} show={show}/>)}{c?.text}</td>;
      })}</WeeklyGrid>
     </section>)}
    </div>
   </div>
  </div>
 </div>;
}
