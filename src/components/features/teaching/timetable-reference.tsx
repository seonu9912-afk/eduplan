"use client";
import { Disclosure } from "@/components/ui/disclosure";
import { availabilityRange,type TeachingAvailability } from "@/lib/teaching-availability";
import type { Context,Row } from "@/lib/models";
export function TimetableReference({context:c,course,availability}:{context:Context;course:Row<"teaching_courses">;availability:TeachingAvailability}){
  const classes=c.classes.filter(cls=>availability.totals.some(t=>t.classId===cls.id));
  if(availability.issue)return <p className="muted-small">{availability.issue} 수업 가능 차시는 확인 필요입니다.</p>;
  const cell=(count:TeachingAvailability["totals"][number]|undefined)=>count?<>{count.available}차시{count.unknownDays>0&&<small>확인 필요 {count.unknownDays}일</small>}</>:"확인 필요";
  return <Disclosure className="panel" label={"확정 시간표 기반 수업 가능 차시 · "+availabilityRange(availability.totals)}>
    <p>학급별 수업 가능 차시입니다. 수업 실시 실적이 아니며 교과별 편성 기준이나 작성한 차시를 변경하지 않습니다. 단축수업은 운영 교시 내 수업을 1차시로 계산합니다.</p>
    {availability.notes.map(note=><p key={note} className="muted-small">{note}</p>)}
    <div className="operations-scroll"><table className="operations-table"><thead><tr><th>주차·기간</th>{classes.map(cls=><th key={cls.id}>{cls.grade}-{cls.class_number}반</th>)}</tr></thead>
    <tbody>{availability.weeks.map(w=><tr key={w.anchor}><th>{w.start}~{w.end}</th>{classes.map(cls=><td key={cls.id}>{cell(w.counts.find(x=>x.classId===cls.id))}</td>)}</tr>)}</tbody>
    <tfoot><tr><th>{course.semester===0?"연간":"학기"} 합계</th>{classes.map(cls=><td key={cls.id}>{cell(availability.totals.find(x=>x.classId===cls.id))}</td>)}</tr></tfoot></table></div>
  </Disclosure>;
}
