"use client";
import { SearchField } from "@/components/ui/search-field";
import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import {InlineNotice,useMutation} from "@/components/common";
import {loadNationalReference,importNationalStandard} from "@/app/teaching-actions";
import {nationalSubjects,nationalLanguages,normalized,referenceSubject,defaultCurriculum,hasPrivateGlyph,type NationalReference,type SelectedStandard,type LevelStandard} from "@/lib/national-reference";
import type {Context,Row} from "@/lib/models";
import {matchesStandardQuery} from "@/lib/standard-search";
import {referenceCoverage,referenceSourceLinks} from "@/lib/national-reference-coverage";
import {uniqueReferenceStandard,referenceLevelOptions,appendReferenceLevels,type LevelRow} from "@/lib/reference-level-authoring";
export function NationalReferenceBrowser({context:c,subject,grade,mode,onSelect,selectedStandards=[],levelRows=[],onLevels,editable=true}:{context:Context;subject:string;grade:number;mode:"standards"|"levels"|"areas";onSelect?:(s:Row<"achievement_standards">)=>void;selectedStandards?:SelectedStandard[];levelRows?:LevelRow[];onLevels?:(rows:LevelRow[])=>void;editable?:boolean}){
 const [version,setVersion]=useState(()=>defaultCurriculum(c.schoolType,c.year?.year,grade));
 const [catalog,setCatalog]=useState(()=>referenceSubject(subject));
 const [language,setLanguage]=useState(()=>nationalLanguages.find(v=>normalized(v)===normalized(subject))??"");
 const [query,setQuery]=useState("");
 const [area,setArea]=useState("");
 const key=JSON.stringify([c.schoolType,version,catalog]);
 const [loaded,setLoaded]=useState<{key:string;data:NationalReference|null;error:string}|null>(null);
 const data=loaded?.key===key?loaded.data:null;
 const error=loaded?.key===key?loaded.error:"";
 const loading=!!catalog&&loaded?.key!==key;
 const [notice,setNotice]=useState("");
 const [levelSelection,setLevelSelection]=useState<Record<string,number[]>>({});
 const m=useMutation();
 useEffect(()=>{
   if(!catalog)return;
   let active=true;
   loadNationalReference(c.schoolType,version,catalog).then(r=>{if(active)setLoaded(r.ok?{key,data:r.data,error:""}:{key,data:null,error:r.error});}).catch(()=>{if(active)setLoaded({key,data:null,error:"공통 자료를 불러오지 못했습니다."});});
   return()=>{active=false;};
 },[c.schoolType,version,catalog,key]);
 const filter=(...fields:(string|null|undefined)[])=>matchesStandardQuery(query,fields);
 const matchArea=(a:string)=>!area||area===a;
 const source=data?.source;
 const coverage=data?referenceCoverage(data):null;
 const sourceLinks=referenceSourceLinks(c.schoolType,version,catalog);
 const sameLanguage=(v?:string|null)=>!language||v===language;
 const archived=source?.standards.filter(s=>sameLanguage(s.language)&&matchArea(s.area)&&filter(s.code,s.source_code,s.linked_code,s.standard_text,s.area,s.language,version,catalog))??[];
 const levelResults=archived.filter(r=>!!query||!selectedStandards.length||selectedStandards.some(x=>normalized(x.code)===normalized(r.code)||normalized(x.code)===normalized(r.linked_code??"")||normalized(x.code)===normalized(r.source_code??"")));
 const official=data?.official.filter(s=>matchArea(s.area)&&filter(s.code,s.content,s.area,s.subject,s.grade_band,version))??[];
 const areas=[...new Set([...(mode==="standards"?data?.official.map(s=>s.area)??[]:[]),...(mode==="areas"?source?.areas.map(s=>s.area)??[]:source?.standards.map(s=>s.area)??[])])].sort((a,b)=>a.localeCompare(b,"ko"));
 const areaRows=source?.areas.filter(a=>sameLanguage(a.language)&&matchArea(a.area)&&filter(a.language,a.area,a.source_area,version,catalog,...a.levels.map(l=>l.description)))??[];
 const availableOfficial=new Set(data?.official.map(s=>normalized(s.code))??[]);
 const pages=(p:number[])=>source?p.map(n=>n-source.source.pdf_page_offset).join(", "):p.join(", ");
 const copy=async(text:string)=>{try{await navigator.clipboard.writeText(text);setNotice("복사했습니다.");}catch{setNotice("복사하지 못했습니다. 내용을 직접 선택해 복사하세요.");}};
 const choose=(id:string|null,r?:LevelStandard)=>{
   if(!onSelect||!editable)return;
   if(!id&&!window.confirm("성취수준 자료의 인용문입니다. 교육과정 고시 원문과 대조했는지 확인하세요. 학교별 직접 등록 자료로 연결할까요?"))return;
   m.execute(()=>importNationalStandard(c.workspace.id,id,id?null:source?.source.sha256??null,r?.code??null),onSelect,"성취기준을 연결했습니다.");
 };
 const add=(r:LevelStandard,selectionKey:string)=>{
   if(!onLevels||!editable||!source)return;
   const s=uniqueReferenceStandard(selectedStandards,r,source);
   const current=s?referenceLevelOptions(r,s.id,levelRows,source).filter(g=>g.eligible&&(levelSelection[selectionKey]??[]).includes(g.index)).map(g=>g.index):[];
   const next=appendReferenceLevels(r,source,selectedStandards,levelRows,current);
   if(next===levelRows){setNotice("선택한 수준의 중복·원문 일치 여부 및 50행 한도를 확인하세요.");return;}
   if(!window.confirm("선택한 추출 진술문 "+(next.length-levelRows.length)+"행을 교과 작성란에 추가할까요? 공식 원문 대조 및 교사 검토가 필요하며 기존 내용은 유지됩니다."))return;
   onLevels(next);setLevelSelection(old=>({...old,[selectionKey]:[]}));setNotice("참고 진술문을 추가했습니다. 교과 작성 내용으로 검토·수정할 수 있습니다.");
 };
 return <div className="national-reference-browser">
   <div className="standard-filters"><select aria-label="국가 자료 교육과정" value={version} onChange={e=>{setVersion(e.target.value);setArea("");setLoaded(null);setNotice("");}} disabled={m.pending}><option>2022 개정</option><option>2015 개정</option><option>기타</option></select><select aria-label="국가 자료 교과" value={catalog} onChange={e=>{setCatalog(e.target.value);setLanguage("");setArea("");setLoaded(null);setNotice("");}} disabled={m.pending}><option value="">교과 선택</option>{nationalSubjects.map(s=><option key={s}>{s}</option>)}</select></div>
   {catalog==="생활 외국어"&&<select aria-label="생활 외국어 과목" value={language} onChange={e=>setLanguage(e.target.value)}><option value="">전체 언어</option>{nationalLanguages.map(s=><option key={s}>{s}</option>)}</select>}
   <select aria-label="국가 자료 영역 필터" value={area} onChange={e=>setArea(e.target.value)}><option value="">모든 영역</option>{areas.map(a=><option key={a}>{a}</option>)}</select>
   <SearchField aria-label="공통 자료 검색" value={query} onChange={e=>setQuery(e.target.value)} placeholder="코드·영역·내용 검색"/>
   <p className="muted-small">{c.schoolType} · {version} · {catalog} · 성취수준 자료는 추출본이며 원문 확인이 필요합니다.</p>
   {catalog&&<p className="muted-small"><a href={sourceLinks.official} target="_blank" rel="noopener noreferrer">NCIC 교육과정 고시 원문</a>{" · "}<a href={sourceLinks.levels} target="_blank" rel="noopener noreferrer">{sourceLinks.specific?`${catalog}과 성취수준 원문 게시글`:"NCIC 성취수준 자료실"}</a></p>}
   {coverage&&<div className="info-box"><p>등록 현황 (검색 조건 적용 전): 고시 원문 {coverage.official}개 · 성취수준 인용문 {coverage.quoted}개 · 기준별 진술문 {coverage.levels}행 · 영역별 진술문 {coverage.areas}행</p>{!coverage.official&&<p>공식 고시 원문이 아직 등록되지 않았습니다. 인용문은 고시 원문과 구분하여 확인하세요.</p>}{!coverage.hasLevelSource&&<p>등록된 성취수준 자료가 없습니다. 위의 공식 자료실에서 원문을 확인하세요.</p>}</div>}
   {loading&&<p role="status">공통 자료 불러오는 중…</p>}{error&&<p role="alert">{error}</p>}
   {data&&mode==="standards"&&<>
    {official.length>0&&<Disclosure label={`교육부 고시 원문 · ${official.length}개`} open>
     {Array.from(new Set(official.map(s=>s.area))).map(a=><Disclosure compact key={a} label={a}>{official.filter(s=>s.area===a).map(s=><article key={s.id} className="national-reference-item"><strong>{s.code}</strong><p>{s.content}</p><small>{s.notice} [별책 {s.annex}] · {s.printed_page}쪽</small><Button size="sm" variant="outline" disabled={!editable||m.pending} onClick={()=>choose(s.id)}>선택·연결</Button></article>)}</Disclosure>)}
    </Disclosure>}
    {archived.some(r=>!availableOfficial.has(normalized(r.code)))&&<Disclosure label="성취수준 자료의 성취기준 인용문 · 원문 확인 필요" open={official.length===0}>
     {Array.from(new Set(archived.filter(r=>!availableOfficial.has(normalized(r.code))).map(r=>[r.language,r.area].filter(Boolean).join(" · ")))).map(a=><Disclosure compact key={a} label={a}>{archived.filter(r=>!availableOfficial.has(normalized(r.code))&&[r.language,r.area].filter(Boolean).join(" · ")===a).map(r=><article className="national-reference-item" key={r.code}><strong>{r.source_code??r.code}</strong><p>{r.standard_text}</p><small>{source?.source.title} · {pages(r.pdf_pages)}쪽 · 고시 대조 필요</small><Button size="sm" variant="outline" disabled={!editable||m.pending||hasPrivateGlyph(r.standard_text)||!!r.linked_code&&r.linked_code!==r.code||!!r.source_code&&r.source_code!==r.code} onClick={()=>choose(null,r)}>확인 후 등록·연결</Button></article>)}</Disclosure>)}
    </Disclosure>}
   </>}
   {data&&mode==="levels"&&levelResults.map(r=>{
     const s=source&&uniqueReferenceStandard(selectedStandards,r,source);
     const selectionKey=JSON.stringify([source?.source.sha256,r.language,r.code,s?.id]);
     const options=s&&source?referenceLevelOptions(r,s.id,levelRows,source):[];
     const selected=options.filter(g=>g.eligible&&(levelSelection[selectionKey]??[]).includes(g.index));
     return <Disclosure compact key={r.code} label={`${r.source_code??r.code} · ${r.language??r.area}`}>
       <p>{r.standard_text}</p><small>{source?.source.title} · {pages(r.pdf_pages)}쪽</small>
       {r.groups.map((g,i)=>{const option=options[i];return <div className="national-level-row" key={i}><strong>{g.levels.join("·")}</strong><p>{g.display_description??g.description}</p><small>{source?.source.title} · {pages(g.pdf_pages)}쪽</small>{s&&onLevels&&<label><input type="checkbox" checked={!!option?.eligible&&(levelSelection[selectionKey]??[]).includes(i)} disabled={!editable||!option?.eligible} onChange={e=>setLevelSelection(old=>({...old,[selectionKey]:e.target.checked?[...new Set([...(old[selectionKey]??[]),i])]:(old[selectionKey]??[]).filter(n=>n!==i)}))}/>{option?.overlap?"기존 수준과 겹침":option?.invalid?"원문·수준 표기 확인 필요":"이 진술문 선택"}</label>}</div>;})}
       <div className="teaching-actions"><Button size="sm" variant="outline" onClick={()=>copy(r.groups.map(g=>g.levels.join("·")+" "+(g.display_description??g.description)).join("\n"))}>진술문 복사</Button>{s&&onLevels&&<Button size="sm" disabled={!editable||!selected.length||levelRows.length+selected.length>50} onClick={()=>add(r,selectionKey)}>선택 {selected.length}행 가져오기</Button>}</div>
       {!s&&selectedStandards.length>0&&<small>연결 기준의 개정 교육과정·학교급·코드·본문·교과가 정확히 일치하는 원본 하나를 확인해야 가져올 수 있습니다.</small>}
     </Disclosure>;
   })}
   {data&&mode==="areas"&&areaRows.map((a,i)=><Disclosure compact key={i} label={[a.language,a.area].filter(Boolean).join(" · ")}>
     {a.source_area&&a.source_area!==a.area&&<small>표 원문 영역명: {a.source_area} · 확인 필요</small>}
     {a.levels.map((v,n)=><div className="national-level-row" key={n}><strong>{v.level} {v.category??""}</strong><p>{v.display_description??v.description??""}{!v.description&&" (원문 빈칸)"}</p><small>{pages(v.pdf_pages)}쪽</small></div>)}
     <Button variant="outline" size="sm" onClick={()=>copy(a.levels.map(v=>[v.level,v.category,v.display_description??v.description].filter(Boolean).join(" ")).join("\n"))}>영역 진술문 복사</Button>
   </Disclosure>)}
   {data&&<p className="muted-small">{mode==="standards"?"고시 원문 "+official.length+"개 · 인용문 "+archived.filter(r=>!availableOfficial.has(normalized(r.code))).length+"개":mode==="levels"?"성취기준별 참고 자료 "+levelResults.length+"개":"영역별 참고 자료 "+areaRows.length+"개"}{language&&mode==="standards"?" · 언어 필터는 인용문에 적용됩니다.":""}</p>}
   {data&&!(mode==="standards"?data.official.length||source?.standards.length:mode==="levels"?source?.standards.length:source?.areas.length)&&<p>선택한 교육과정·교과에 해당 종류의 등록 자료가 없습니다. 다른 등록 자료 또는 확인한 원문을 활용하세요.</p>}
   {data&&(mode==="standards"?!!(data.official.length||source?.standards.length)&&!official.length&&!archived.some(r=>!availableOfficial.has(normalized(r.code))):mode==="levels"?!!source?.standards.length&&!levelResults.length:!!source?.areas.length&&!areaRows.length)&&<p>현재 검색 조건에 맞는 자료가 없습니다. 검색어 또는 영역을 변경하세요.</p>}
   {source&&<Disclosure compact label="자료 출처 및 검수 유의사항"><p>{source.source.title}</p><p>고시 원문 대조와 전체 육안 검수는 완료되지 않았습니다. 학기 단위 성취수준과 채점기준은 교사가 재구성하세요.</p>{[...(source.source.validation_notes??[]),...(source.source.validation_issues??[])].map((v,i)=><p key={i}>{v}</p>)}</Disclosure>}
   {notice&&<p role="status">{notice}</p>}<InlineNotice mutation={m}/>
 </div>;
}
