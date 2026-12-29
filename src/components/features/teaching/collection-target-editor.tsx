"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { InlineNotice, useMutation } from "@/components/common";
import { saveTeachingCollectionTargets } from "@/app/teaching-actions";
import { collectionKey, type CollectionTarget, type CollectionTargetSnapshot } from "@/lib/teaching-collection-targets";
import type { Context } from "@/lib/models";

export function CollectionTargetEditor({context,term,source,curriculum,onSaved,save=saveTeachingCollectionTargets}:{
  context:Context;term:1|2;source:CollectionTargetSnapshot;curriculum:CollectionTarget[];
  onSaved:(snapshot:CollectionTargetSnapshot)=>void;save?:typeof saveTeachingCollectionTargets;
}){
  const [draft,setDraft]=useState(source.targets);
  const [grade,setGrade]=useState(context.grades[0]??1);
  const [subjectId,setSubject]=useState("");
  const m=useMutation();
  const selected=draft.filter(item=>item.semester===term);
  const merge=(incoming:CollectionTarget[])=>setDraft(old=>[...new Map([...old,...incoming].map(item=>[collectionKey(item),item])).values()]);
  const changed=JSON.stringify(draft)!==JSON.stringify(source.targets);
  const canAdd=!!subjectId&&!selected.some(item=>item.grade===grade&&item.subjectId===subjectId)&&draft.length<600;
  return <div className="form-stack">
    <p className="muted-small">배부 대상과 별개로 {term}학기에 수합할 학년·교과를 선택하세요. 등록된 학교 공유 문서는 목록에 자동으로 포함합니다.</p>
    <div className="dt-toolbar">
      <select aria-label="제출 대상 학년" value={grade} disabled={m.pending} onChange={e=>setGrade(Number(e.target.value))}>
        {context.grades.map(g=><option key={g} value={g}>{g}학년</option>)}
      </select>
      <select aria-label="제출 대상 교과" value={subjectId} disabled={m.pending} onChange={e=>setSubject(e.target.value)}>
        <option value="">교과 선택</option>{context.subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <Button type="button" size="sm" variant="outline" disabled={!canAdd||m.pending} onClick={()=>merge([{semester:term,grade,subjectId}])}>수합 대상 추가</Button>
      <Button type="button" size="sm" variant="outline" disabled={m.pending||!curriculum.length||
        new Set([...draft,...curriculum].map(collectionKey)).size>600} onClick={()=>merge(curriculum)}>교육과정 대상 가져오기</Button>
    </div>
    {selected.length>0?<ul className="submission-collection-list">{selected.map(item=>{
      const name=context.subjects.find(s=>s.id===item.subjectId)?.name??"삭제된 교과";
      return <li key={collectionKey(item)}>{item.grade}학년 {name} <Button type="button" variant="ghost" size="sm"
        disabled={m.pending} aria-label={item.grade+"학년 "+name+" 수합 대상 제거"}
        onClick={()=>setDraft(old=>old.filter(x=>collectionKey(x)!==collectionKey(item)))}>제거</Button></li>;
    })}</ul>:<p className="muted-small">직접 지정한 수합 대상이 없습니다.</p>}
    {draft.some(item=>!context.subjects.some(s=>s.id===item.subjectId))&&<p role="alert">삭제된 교과가 있습니다. 해당 학기에서 목록을 정리한 뒤 저장하세요.</p>}
    <InlineNotice mutation={m}/>
    <Button type="button" size="sm" disabled={!changed||m.pending||!context.year}
      onClick={()=>{if(context.year)m.execute(()=>save(context.workspace.id,context.year!.id,source.version,draft),
        version=>onSaved({version,targets:draft}),"수합 대상을 저장했습니다.");}}>
      {m.pending?"저장 중…":"수합 대상 저장"}
    </Button>
  </div>;
}
