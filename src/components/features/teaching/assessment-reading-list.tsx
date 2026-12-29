import { type ComponentProps, useLayoutEffect, useRef } from "react";
import { Empty } from "@/components/common";
import { Disclosure } from "@/components/ui/disclosure";
import { PageToolbar } from "@/components/ui/page-toolbar";
import { StatusText } from "@/components/ui/workspace-content";
import { assessmentComposition, assessmentPeriodLabel, ratioLabel } from "@/lib/assessment-composition";
import type { AssessmentItem, TeachingDocument } from "@/lib/teaching";
import { AssessmentReaderDetail } from "./assessment-reader-detail";

type Composition = ReturnType<typeof assessmentComposition>;
type Props = Omit<ComponentProps<typeof AssessmentReaderDetail>, "item" | "schoolFields" | "weighted"> & {
  value: TeachingDocument["evaluations"][number];
  composition: Composition;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
};

export function AssessmentTotal({ composition }: { composition: Composition }) {
  const { weighted, sum, state, missingRatios } = composition;
  if (!weighted) return <StatusText className="assessment-total">반영비율 없음</StatusText>;
  const warning = state !== "complete" && state !== "empty";
  const hint = state === "invalid" ? "비율 오류" : state === "over" ? "100% 초과" :
    missingRatios ? `미입력 ${missingRatios}개` : state === "under" ? `남은 비율 ${Number((100 - (sum ?? 0)).toFixed(6))}%` : "";
  return <StatusText className="assessment-total" tone={warning ? "warning" : "neutral"}>
    반영비율 합계 <strong>{sum}%</strong>{hint && <span>{hint}</span>}
  </StatusText>;
}

export function AssessmentLabel({ item, weighted }: { item: AssessmentItem; weighted: boolean }) {
  const period = assessmentPeriodLabel(item);
  return <span className="assessment-item-label">
    <span className="assessment-item-name">{item.name.trim() || "새 평가 항목"}</span>
    <span className="assessment-item-info">
      <span>{period === "미입력" ? "시기 미정" : period}</span>
      <span>{item.type}</span>
      {weighted && <span>{item.points === null ? "배점 미정" : item.points + "점 만점"}</span>}
    </span>
    {weighted && <strong className="assessment-item-ratio" data-missing={item.ratio === null || undefined}>
      <span className="sr-only">반영비율 </span>{ratioLabel(item)}
    </strong>}
  </span>;
}

export function AssessmentReadingList({ value, composition, selectedId, onSelect, ...detail }: Props) {
  const { items, semester } = value;
  const { weighted } = composition;
  const selectedArticle = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    // Closing the previous item can move the new heading above the viewport.
    const article = selectedArticle.current;
    if (article && article.getBoundingClientRect().top < 0) {
      article.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [selectedId]);
  return <>
    <PageToolbar className="assessment-toolbar">
      <h2 className="ep-page-toolbar-title">{semester}학기 평가계획 <small>{items.length}개</small></h2>
      {!!items.length && <AssessmentTotal composition={composition} />}
    </PageToolbar>
    {items.length === 0 ? <Empty title="등록된 평가 항목이 없습니다." description={semester + "학기에 등록된 평가가 있으면 여기에 표시됩니다."}/> :
      <div className="assessment-reading-list" role="region" aria-label="평가 항목 목록">
        {items.map(item => {
          const selected = selectedId === item.id;
          return <article ref={selected ? selectedArticle : null} id={"assessment-" + item.id} tabIndex={-1} key={item.id}>
            <Disclosure className="assessment-read-item" compact open={selected}
              onToggle={event => {
                if (event.currentTarget.open !== selected) onSelect(selected ? null : item.id);
              }}
              label={<AssessmentLabel item={item} weighted={weighted} />}>
              {selected && <AssessmentReaderDetail {...detail} item={item} weighted={weighted} schoolFields={value.school_fields}/>}
            </Disclosure>
          </article>;
        })}
      </div>}
  </>;
}
