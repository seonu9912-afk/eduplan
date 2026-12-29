"use client";

import { useId, useState } from "react";
import { Field } from "@/components/common";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { maxRubricLevels, planRubricScores, scoreLevels, spacedRubricScores } from "@/lib/rubric-authoring";
import type { RubricElement } from "@/lib/teaching";

export function RubricScoreDialog({ element, onClose, onApply }: {
  element: RubricElement;
  onClose: () => void;
  onApply: (patch: Pick<RubricElement, "points" | "levels">) => void;
}) {
  const id = useId();
  const [cap, setCap] = useState(String(element.points ?? ""));
  const [input, setInput] = useState(element.levels.map(l => l.points ?? "").join(" / "));
  const [count, setCount] = useState(String(element.levels.length || 4));
  const [interval, setInterval] = useState("");
  const parsedCap = cap.trim() === "" ? null : Number(cap);
  const points = parsedCap !== null && Number.isFinite(parsedCap) ? parsedCap : null;
  let populatedCount = 0;
  element.levels.forEach((level, idx) => {
    if (level.description.trim() !== "" || level.points !== null) populatedCount = idx + 1;
  });
  const baseLevels = element.levels.slice(0, populatedCount);
  const plan = planRubricScores(input, points, baseLevels.length);
  const parsedCount = Number(count);
  const parsedInterval = Number(interval);
  const spaced = spacedRubricScores(
    points,
    Number.isFinite(parsedCount) ? parsedCount : NaN,
    interval.trim() === "" || !Number.isFinite(parsedInterval) ? NaN : parsedInterval,
  );
  const showError = input.trim() !== "" && "error" in plan;

  return (
    <Drawer
      open
      onOpenChange={open => { if (!open) onClose(); }}
      size="sm"
      title={`${element.element || "새 평가 요소"} · 세부 배점`}
      description="이 요소에만 적용합니다. 기존 수준명과 판단 기준은 순서대로 유지합니다."
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>취소</Button>
          <Button type="button" disabled={"error" in plan} onClick={() => {
            if ("scores" in plan) onApply({ points: plan.points, levels: scoreLevels(baseLevels, plan.scores) });
          }}>세부 배점 적용</Button>
        </>
      }
    >
      <div className="form-stack">
        <Field id={id + "-cap"} label="요소 배점" hint="비워 두면 입력한 점수 중 최고점을 배점으로 사용합니다.">
          <input id={id + "-cap"} type="number" min={0} max={10000} step="any"
            value={cap} onChange={e => setCap(e.target.value)} />
        </Field>
        <Field id={id + "-scores"} label="수준별 점수" hint="판단 기준 순서대로 입력하세요. 빗금, 쉼표, 공백 또는 줄바꿈으로 구분할 수 있습니다.">
          <textarea id={id + "-scores"} rows={2} value={input} placeholder="40 / 35 / 25 / 10"
            aria-invalid={showError} aria-describedby={id + "-status"} onChange={e => setInput(e.target.value)} />
        </Field>
        <div id={id + "-status"} role="status">
          {"error" in plan ? <p className={showError ? "notice notice-error" : "muted-small"}>{plan.error}</p> :
            <p>평정수준 {plan.scores.length}개 · 배점 {plan.points}점 · 최하점 {Math.min(...plan.scores)}점
              {Math.max(...plan.scores) < plan.points && " · 최고점이 요소 배점보다 낮습니다."}</p>}
        </div>
        <Disclosure compact label="같은 간격으로 점수 만들기">
          <div className="form-two">
            <Field id={id + "-count"} label="수준 수">
              <input id={id + "-count"} type="number" min={2} max={maxRubricLevels}
                value={count} onChange={e => setCount(e.target.value)} />
            </Field>
            <Field id={id + "-interval"} label="점수 간격">
              <input id={id + "-interval"} type="number" min={0} step="any" placeholder="예) 5"
                value={interval} onChange={e => setInterval(e.target.value)} />
            </Field>
          </div>
          <p className="muted-small" role="status">{"error" in spaced ? spaced.error : spaced.scores.join(" / ")}</p>
          <Button type="button" size="sm" variant="outline" disabled={"error" in spaced}
            onClick={() => { if ("scores" in spaced) setInput(spaced.scores.join(" / ")); }}>
            위 점수 칸에 채우기
          </Button>
        </Disclosure>
      </div>
    </Drawer>
  );
}
