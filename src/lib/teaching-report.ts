import { minimumLevelTotal, rubricSummary } from "./rubric-authoring";
import {
  assessmentMethodPresets,
  describeRubricScoring,
  formatCheckboxLine,
  getRubricScoringMode,
  rubricElementBounds,
  subjectCompetencyPresets,
} from "./rubric-scoring";
import type {TeachingPrintHeaderInput} from "./teaching-document-metadata";
import {dynamicTeachingReportTable,type ReportCellFormat,type ReportTableLayout} from "./teaching-report-table";
import {unitTerm,type LessonTables} from "./dynamic-lesson-bridge";
import { basicScoreLabel } from "./assessment-score-policy";
import type { Context, Row } from "./models";
import type {
  AssessmentItem,
  TeachingDocument,
  TeachingUnit,
} from "./teaching";
import { defaultReportFormat, emptyEvaluationDetail, type ReportFormat } from "./teaching-format";
import { assessmentChoices, linkedLessons } from "./teaching-authoring";
import type { SchoolAssessmentPolicy } from "./school-assessment-policy";

export type ReportMode =
  | "annual"
  | "lesson"
  | "assessment"
  | "both"
  | "annual_lesson"
  | "annual_assessment"
  | "all";
// The caller must explicitly supply the current or historical school format.
export type ReportFormatInput = {kind:"ready";version:number;format:ReportFormat|null}|{kind:"loading"|"error"};
export function effectiveReportFormat(doc:TeachingDocument, input?:ReportFormatInput):ReportFormat {
  return (input?.kind==="ready"?input.format:null) ?? doc.report?.format ?? defaultReportFormat();
}
// Explicit input only: historical callers must never fall back to the latest policy.
export type ReportPolicy = { kind: "ready"; version: number; policy: SchoolAssessmentPolicy | null } | { kind: "loading" | "error" };
export type ReportBlock =
  | { kind: "heading" | "text"; text: string }
  | { kind: "table"; headers: string[]; widths: number[]; rows: string[][]; layout?:ReportTableLayout };
export type ReportSection = {
  title: string;
  orientation: "landscape" | "portrait";
  blocks: ReportBlock[];
};
export type TeachingReport = { title: string; sections: ReportSection[] };
export function minimumRubricPoints(item: AssessmentItem): number | null {
  return minimumLevelTotal(item.rubric);
}
export function unitDay(u: TeachingUnit) {
  return (
    u.day || (u.start ? [u.start, u.end].filter(Boolean).join(" ~ ") : u.period)
  );
}
const shown = (v: string | number | null | undefined) =>
  v === null || v === undefined || v === "" ? "미입력" : String(v);
// Reports use only the authored document; never infer missing written scores.
function supportsWrittenBreakdown(item: AssessmentItem) {
  return item.type === "정기시험" || item.type === "수행평가";
}
function writtenScore(item: AssessmentItem, selected = false): number | null {
  if (!supportsWrittenBreakdown(item) || (selected && item.type !== "정기시험")
    || item.written_points_mode === "undecided" || item.points == null || item.points <= 0 || item.written_points == null
    || item.written_points < 0 || item.written_points > item.points) return null;
  return selected ? item.points - item.written_points : item.written_points;
}
function responseBreakdownText(item:AssessmentItem,weighted=false):string {
  return breakdownText({...item,written_points:item.response_points,written_points_mode:item.response_points_mode},false,weighted);
}
function breakdownText(item: AssessmentItem, selected = false, weighted = false): string {
  if (!supportsWrittenBreakdown(item) || (selected && item.type !== "정기시험")) return "—";
  if (item.written_points_mode === "undecided") return "미정";
  const score = writtenScore(item, selected);
  if (score === null || (weighted && item.ratio === null)) return "미입력·확인 필요";
  const value = weighted ? item.ratio! * score / item.points! : score;
  return String(Number(value.toFixed(6))) + (weighted ? "%" : "점") + (item.written_points_mode === "minimum" ? selected ? " 이하" : " 이상" : "");
}
export function buildTeachingReport(
  c: Context,
  course: Pick<Row<"teaching_courses">, "id" | "grade" | "semester" | "subject_name" | "teacher_name" | "plan_scope">,
  doc: TeachingDocument,
  mode: ReportMode = "both",
  dirty = false,
  policyInput?: ReportPolicy,
  formatInput?: ReportFormatInput,
  lessonTables?: LessonTables,
  headerInput?: TeachingPrintHeaderInput,
): TeachingReport {
  const format = effectiveReportFormat(doc,formatInput);
  const term = course.semester ? `${course.semester}학기` : "연간";
  const prefix = `${c.year!.year}학년도 ${course.grade}학년 ${term} ${course.subject_name}과`;
  if (formatInput && formatInput.kind !== "ready") return {title:prefix+" 출력 보류",sections:[{title:prefix+" 출력 보류",orientation:"portrait",blocks:[{kind:"text",text:"학교 공통 양식 확인 불가 · 양식을 다시 불러온 뒤 출력하세요."}]}]};
  if(headerInput&&headerInput.kind!=="ready")return {title:prefix+" 출력 보류",sections:[{title:prefix+" 출력 보류",orientation:"portrait",
    blocks:[{kind:"text",text:"문서 기본 정보를 확인하지 못했습니다. 기본 정보를 다시 불러온 뒤 출력하세요."}]}]};
  const standardById = new Map(c.teaching?.standards.map((s) => [s.id, s]));
  const standards = (ids: string[]) =>
    ids
      .map((id) => {
        const s = standardById.get(id);
        return s
          ? `${s.code} ${s.content} (${s.curriculum_version})`
          : "성취기준 연결 확인 필요";
      })
      .join("\n\n");
  const tasks = new Map(
    assessmentChoices(doc).map(({ item }) => [item.id, item]),
  );
  const stageTitle = (a: AssessmentItem, id?: string | null) =>
    a.stages?.find((s) => s.id === id)?.title || "";
  const classes = c.classes
    .filter((cl) =>
      c.teaching?.classes.some(
        (l) => l.course_id === course.id && l.class_id === cl.id,
      ),
    )
    .map((cl) => `${cl.grade}-${cl.class_number}`)
    .join(", ");
  const table = (
    headers: string[],
    rows: string[][],
    widths?: number[],
  ): ReportBlock => ({
    kind: "table",
    headers,
    rows: rows.length ? rows : [headers.map(() => "미입력")],
    widths: widths ?? headers.map(() => 1),
  });
  const heading = (text: string): ReportBlock => ({ kind: "heading", text });
  const text = (value: string): ReportBlock => ({
    kind: "text",
    text: shown(value),
  });
  const common = (): ReportBlock[] => [
    headerInput?.kind==="ready"?table(
      headerInput.fields.map(field=>field.label),
      [headerInput.fields.map(field=>field.value?(field.id==="hours"?field.value+"시간":field.value):"미입력")],
      headerInput.fields.map(field=>field.width),
    ):table(
      ["학교명", "과목", "학년·학기", "주당 시수", "지도교사"],
      [
        [
          c.workspace.name,
          course.subject_name,
          `${course.grade}학년 ${term}`,
          shown(doc.report?.weekly_hours),
          course.teacher_name,
        ],
      ],
    ),
    ...(headerInput?.kind==="ready"&&doc.report?.weekly_hours!=null&&!headerInput.fields.some(field=>/주당\s*시수/.test(field.label))
      ? [text("주당 시수 "+doc.report.weekly_hours+"시간")] : []),
    ...(course.plan_scope==="grade"?[text("적용 범위: 학년 공통")]:classes ? [text(`학급: ${classes}`)] : []),
    ...(dirty ? [text("미저장 초안 · 현재 화면의 입력 내용")] : []),
  ];
  const schoolPolicy = policyInput?.kind === "ready" ? policyInput.policy : null;
  const narrative = (key: "purpose" | "direction" | "policy" | "absence_policy", subject: string): ReportBlock[] => {
    const shared = schoolPolicy?.[key];
    if (!shared?.trim()) return [text(subject)];
    return [
      heading("학교 공통"), text(shared),
      ...(subject.trim() && subject.trim() !== shared.trim() ? [heading("교과별 추가"), text(subject)] : []),
    ];
  };
  const finish = (blocks: ReportBlock[]) =>
    format.footer ? [...blocks, text(format.footer)] : blocks;
  const includeAnnual =
    mode === "annual" ||
    mode === "annual_lesson" ||
    mode === "annual_assessment" ||
    mode === "all";
  const includeLesson =
    mode === "lesson" ||
    mode === "both" ||
    mode === "annual_lesson" ||
    mode === "all";
  const includeAssessment =
    mode === "assessment" ||
    mode === "both" ||
    mode === "annual_assessment" ||
    mode === "all";
  const sections: ReportSection[] = [];
  if (includeAnnual) {
    const annualBlocks: ReportBlock[] = [...common()];
    const ordered = [...doc.evaluations].sort((a, b) => a.semester - b.semester);
    for (const ev of ordered) {
      const weighted = ev.mode === "weighted";
      const ratioSum = Number(
        ev.items.reduce((sum, item) => sum + (item.ratio ?? 0), 0).toFixed(2),
      );
      annualBlocks.push(
        heading(
          `${ev.semester}학기 평가계획${weighted ? ` (반영 비율 합계 ${ratioSum}%)` : " (비점수 평가)"}`,
        ),
      );
      const rows = ev.items.map((item) => [
        shown(item.name),
        item.type === "정기시험" ? "지필평가(정기시험)" : item.type,
        shown(item.period || [item.start, item.end].filter(Boolean).join(" ~ ")),
        weighted ? `${shown(item.ratio)}%` : "—",
        weighted ? `${shown(item.points)}점` : "—",
        shown(standards(item.standard_ids)),
        shown(item.detail?.unit_content || item.element),
      ]);
      if (weighted && rows.length) {
        rows.push(["합계", "", "", `${ratioSum}%`, "", "", ""]);
      }
      annualBlocks.push(
        table(
          ["평가과제명", "평가 종류", "평가 시기", "반영 비율", "만점", "관련 성취기준", "평가 내용"],
          rows,
          [16, 12, 11, 8, 8, 23, 22],
        ),
      );
    }
    sections.push({
      title: `${c.year!.year}학년도 ${course.grade}학년 ${course.subject_name}과 연간 평가계획`,
      orientation: "landscape",
      blocks: finish(annualBlocks),
    });
  }
  if (includeLesson) {
    const cols = format.lesson_columns.filter((col) => col.enabled);
    const cell = (u: TeachingUnit, key: (typeof cols)[number]["key"]) => {
      if (key === "standards") return shown(standards(u.standard_ids));
      if (key === "day") return shown(unitDay(u));
      if (key === "alignment")
        return shown(
          [
            u.alignment,
            ...(u.assessment_links ?? []).map((l) => {
              const a = tasks.get(l.assessment_id);
              return [
                a?.name || "평가 연결 확인 필요",
                l.phase,
                a && stageTitle(a, l.stage_id),
              ]
                .filter(Boolean)
                .join(" · ");
            }),
          ]
            .filter(Boolean)
            .join("\n"),
        );
      if (key === "month")
        return shown(
          u.month || (u.start ? String(Number(u.start.slice(5, 7))) : ""),
        );
      return shown(u[key]);
    };
    const blocks: ReportBlock[] = [];
    const crossCurricular=new Map(doc.units.map(unit=>[unit.id,(unit.cross_curricular??[]).map(topic=>topic.topic_name).filter(Boolean)]));
    const dynamicRowIds = new Set(lessonTables?.flatMap(p=>p.table.rows.map(r=>r.id)) ?? []);
    for (const plan of lessonTables ?? []) {
      const known=plan.references??[...standardById.values()].map(s=>({id:s.id,label:s.code+" "+s.content}));
      // During editing use current names. For a lesson-only submission the
      // pinned references supply the title even without a companion assessment.
      const references=[...tasks.values()].map(item=>({id:item.id,label:"★ "+(item.name||"이름 없음")}))
        .concat(known.filter(ref=>!tasks.has(ref.id)));
      blocks.push(heading(plan.semester+"학기"),dynamicTeachingReportTable(plan.table,references,crossCurricular));
    }
    const remaining = doc.units.filter(u=>!dynamicRowIds.has(u.id) &&
      !lessonTables?.some(p=>p.semester===unitTerm(u,course.semester,c.semesters)));
    if (!blocks.length || remaining.length) blocks.push(table(
      cols.map(col=>col.label), remaining.map(u=>cols.map(col=>cell(u,col.key))), cols.map(col=>col.width)));
    sections.push({
      title: `${prefix} ${format.lesson_title}`,
      orientation: format.lesson_orientation,
      blocks: finish([
        ...common(),
        heading("교수학습-평가 방법"),
        ...blocks,
      ]),
    });
  }
  if (includeAssessment)
    for (const ev of doc.evaluations) {
      const d = ev.detail ?? emptyEvaluationDetail();
      const weighted = ev.mode === "weighted";
      const blocks: ReportBlock[] = common();
      if (policyInput?.kind === "ready" && policyInput.version > 0) blocks.push(text("학교 공통 평가 방침 v" + policyInput.version));
      else if (policyInput && policyInput.kind !== "ready") blocks.push(text("학교 공통 평가 방침 확인 불가 · 출력 전 다시 확인하세요."));
      for (const section of format.sections.filter((s) => s.enabled)) {
        if (section.key === "additional" && !d.additional.length && !ev.notes)
          continue;
        blocks.push(heading(section.title));
        switch (section.key) {
          case "purpose":
            blocks.push(
              heading("평가의 목적"),
              ...narrative("purpose", d.purpose),
              heading("평가의 기본 방향"),
              ...narrative("direction", d.direction),
            );
            break;
          case "policy":
            blocks.push(
              ...narrative("policy", d.policy),
              heading("미응시자·학적변동자 처리"),
              ...narrative("absence_policy", d.absence_policy),
              ...(schoolPolicy?.ai_policy.trim() ? [heading("학교 공통 · 인공지능 활용 관련 유의사항"), text(schoolPolicy.ai_policy)] : []),
            );
            break;
          case "criteria":
            blocks.push(
              weighted
                ? table(
                    ["성취도", "기준 성취율"],
                    d.score_bands.map((r) => [r.label, r.description]),
                    [1, 4],
                  )
                : text("점수·비율 없는 평가로 운영합니다."),
            );
            break;
          case "semester_levels":
            blocks.push(
              table(
                ["수준", "학기 단위 성취수준"],
                d.semester_levels.map((r) => [r.label, r.description]),
                [1, 9],
              ),
            );
            break;
          case "overview": {
            // Split wide summaries into groups so every assessment remains readable.
            for (let i = 0; i < Math.max(1, ev.items.length); i += 4) {
              const items = ev.items.slice(i, i + 4);
              const row = (
                label: string,
                get: (a: AssessmentItem) => string,
              ) => [label, ...items.map(get)];
              blocks.push(
                table(
                  ["구분", ...items.map((a) => shown(a.name))],
                  [
                    row("평가 종류", (a) => a.type),
                    ...(weighted
                      ? [
                          row("반영비율", (a) => `${shown(a.ratio)}%`),
                          row("영역 만점", (a) => `${shown(a.points)}점`),
                          ...(items.some(a => a.type === "정기시험" && (a.written_points !== undefined || a.written_points_mode !== undefined)) ? [
                            row("서·논술형 외 배점", a => breakdownText(a, true)),
                            row("서·논술형 외 학기말 반영비율", a => breakdownText(a, true, true)),
                          ] : []),
                          ...(items.some(a=>supportsWrittenBreakdown(a)&&(a.response_points!==undefined||a.response_points_mode!==undefined))?[row("서답형 전체 배점",a=>responseBreakdownText(a)),row("서답형 전체 학기말 반영비율",a=>responseBreakdownText(a,true))]:[]),
                          ...(items.some(a => supportsWrittenBreakdown(a) && (a.written_points !== undefined || a.written_points_mode !== undefined)) ? [
                            row("서·논술형 배점", a => breakdownText(a)),
                            row("서·논술형 학기말 반영비율", a => breakdownText(a, false, true)),
                          ] : []),
                        ]
                      : []),
                    row("평가 방법", (a) => a.method),
                    row(
                      "평가 시기·횟수",
                      (a) =>
                        `${a.period || [a.start, a.end].filter(Boolean).join(" ~ ")} / ${shown(a.count)}회`,
                    ),
                    row("성취기준", (a) => standards(a.standard_ids)),
                    row(
                      "평가 단원·내용",
                      (a) => a.detail?.unit_content || a.element,
                    ),
                  ],
                ),
              );
            }
            break;
          }
          case "details":
            for (const a of ev.items) {
              blocks.push(heading(`${a.name || "평가명 미입력"} · ${a.type}`));
              blocks.push(
                table(
                  ["항목", "내용"],
                  [
                    [
                      "평가 시기",
                      a.period || [a.start, a.end].filter(Boolean).join(" ~ "),
                    ],
                    ...(weighted
                      ? [
                          [
                            "반영비율 / 영역 배점",
                            `${shown(a.ratio)}% / ${shown(a.points)}점`,
                          ],
                          ...(a.type === "정기시험" && (a.written_points !== undefined || a.written_points_mode !== undefined) ? [
                            ["서·논술형 외 배점 / 학기말 반영비율", breakdownText(a, true) + " / " + breakdownText(a, true, true)],
                          ] : []),
                          ...(supportsWrittenBreakdown(a)&&(a.response_points!==undefined||a.response_points_mode!==undefined)?[["서답형 전체 배점 / 학기말 반영비율",responseBreakdownText(a)+" / "+responseBreakdownText(a,true)]]:[]),
                          ...(supportsWrittenBreakdown(a) && (a.written_points !== undefined || a.written_points_mode !== undefined) ? [
                            ["서·논술형 배점 / 학기말 반영비율", breakdownText(a) + " / " + breakdownText(a, false, true)],
                          ] : []),
                        ]
                      : []),
                    [
                      "차시 / 횟수",
                      `${shown(a.detail?.lessons)}차시 / ${shown(a.count)}회`,
                    ],
                    [
                      "평가 유형",
                      a.detail?.methods || a.method
                        ? formatCheckboxLine(
                            a.detail?.methods || a.method,
                            assessmentMethodPresets,
                          )
                        : "미입력",
                    ],
                    ["성취기준", standards(a.standard_ids)],
                    [
                      "교과 역량",
                      a.detail?.competencies
                        ? formatCheckboxLine(
                            a.detail.competencies,
                            subjectCompetencyPresets,
                          )
                        : "미입력",
                    ],
                    ["평가 단원·내용", a.detail?.unit_content || a.element],
                    ["평가 요소", a.element],
                    ["평가 방법", a.method],
                    ["학생이 수행할 과제", shown(a.task)],
                    ["확인할 결과물·활동 기록", shown(a.evidence)],
                    ...(ev.school_fields??[]).map(field=>[field.name,shown(a.school_values?.[field.id])]),
                  ],
                  [2, 8],
                ),
              );
              if (a.stages?.length)
                blocks.push(
                  heading("과제 진행 단계"),
                  table(
                    ["순서", "진행 단계", "활동 내용"],
                    a.stages.map((s, i) => [
                      String(i + 1),
                      s.title,
                      s.description,
                    ]),
                    [1, 2, 7],
                  ),
                );
              const connected = linkedLessons(doc.units, a.id);
              if (connected.length)
                blocks.push(
                  heading("수업과 평가의 연결"),
                  table(
                    ["수업 시기", "수업 내용", "역할", "진행 단계"],
                    connected.map(({ unit, link }) => [
                      unitDay(unit),
                      unit.title,
                      link.phase,
                      stageTitle(a, link.stage_id),
                    ]),
                    [2, 4, 1, 3],
                  ),
                );
              blocks.push(
                table(
                  ["기준·수준", "성취기준별 성취수준"],
                  (a.detail?.standard_levels ?? []).map((r) => [
                    [r.standard_id ? standards([r.standard_id]) : "", r.label]
                      .filter(Boolean)
                      .join("\n"),
                    r.description,
                  ]),
                  [2, 8],
                ),
              );
              const hasMultiMode = a.rubric.some(
                (r) => getRubricScoringMode(r) !== "levels",
              );
              const levelCount = Math.max(
                0,
                ...a.rubric.map((r) =>
                  getRubricScoringMode(r) === "levels" ? r.levels.length : 0,
                ),
              );
              const slotCount = Math.max(1, levelCount);
              // Render HWPX-style horizontal rubric (criteria row + score row directly
              // underneath, stage cell vertical merge, and multi-mode scoring spans)
              // whenever live tables or multi-mode scoring are present.
              if ((lessonTables?.length || hasMultiMode) && a.rubric.length > 0 && levelCount <= 6) {
                const slots = Array.from({ length: slotCount }, (_, j) => j);
                const prefixCount = weighted ? 3 : 2; // 단계, (배점), 평가요소
                const rubricHeaders = [
                  "단계",
                  ...(weighted ? ["배점"] : []),
                  "평가요소",
                  ...slots.map((j) => `수준 ${j + 1}`),
                ];
                const rubricWidths = [
                  10,
                  ...(weighted ? [7] : []),
                  17,
                  ...slots.map(() => (weighted ? 66 : 73) / slotCount),
                ];
                const rows: string[][] = [];
                const cells: ReportCellFormat[][] = [];
                const elementRowStarts: { start: number; count: number; stage: string }[] = [];

                for (const r of a.rubric) {
                  const scoringMode = getRubricScoringMode(r);
                  const stageName = stageTitle(a, r.stage_id);
                  const elementLabel = [
                    r.element,
                    standards(r.standard_ids ?? []),
                    r.evidence,
                    r.note,
                  ]
                    .filter(Boolean)
                    .join("\n");
                  const start = rows.length;

                  if (scoringMode === "levels") {
                    const hasScoreRow = weighted;
                    const criteriaRow = [
                      stageName,
                      ...(weighted ? [shown(r.points)] : []),
                      elementLabel || "미입력",
                      ...slots.map((j) => {
                        const level = r.levels[j];
                        if (!level) return "";
                        return [level.label, level.description || "판단 기준 미입력"]
                          .filter(Boolean)
                          .join("\n");
                      }),
                    ];
                    const criteriaFormats: ReportCellFormat[] = [
                      { style: { h: "center", v: "middle", bold: true } },
                      ...(weighted
                        ? [{ span: hasScoreRow ? 2 : 1, style: { h: "center" as const, v: "middle" as const, bold: true } }]
                        : []),
                      { span: hasScoreRow ? 2 : 1, style: { v: "middle" as const } },
                      ...slots.map(() => ({ style: { v: "top" as const } })),
                    ];
                    rows.push(criteriaRow);
                    cells.push(criteriaFormats);

                    if (hasScoreRow) {
                      const scoreRow = [
                        "",
                        "",
                        "",
                        ...slots.map((j) => {
                          const level = r.levels[j];
                          return level
                            ? level.points !== null
                              ? String(level.points)
                              : "미입력"
                            : "";
                        }),
                      ];
                      const scoreFormats: ReportCellFormat[] = [
                        { covered: true },
                        { covered: true },
                        { covered: true },
                        ...slots.map(() => ({
                          style: { h: "center" as const, v: "middle" as const, bold: true },
                        })),
                      ];
                      rows.push(scoreRow);
                      cells.push(scoreFormats);
                    }
                    elementRowStarts.push({
                      start,
                      count: hasScoreRow ? 2 : 1,
                      stage: stageName,
                    });
                  } else {
                    const bounds = rubricElementBounds(r, weighted);
                    const summaryText = describeRubricScoring(r, weighted);
                    const boundsText =
                      weighted && (bounds.max !== null || bounds.min !== null)
                        ? `배점 범위: 최고 ${bounds.max ?? "—"}점 / 최저 ${bounds.min ?? "—"}점`
                        : "";
                    const detailText = [summaryText, boundsText].filter(Boolean).join("\n");
                    const row = [
                      stageName,
                      ...(weighted ? [shown(r.points)] : []),
                      elementLabel || "미입력",
                      detailText || "미입력",
                      ...Array.from({ length: slotCount - 1 }, () => ""),
                    ];
                    const formats: ReportCellFormat[] = [
                      { style: { h: "center", v: "middle", bold: true } },
                      ...(weighted
                        ? [{ style: { h: "center" as const, v: "middle" as const, bold: true } }]
                        : []),
                      { style: { v: "middle" as const } },
                      { colSpan: slotCount, style: { v: "top" as const } },
                      ...Array.from({ length: slotCount - 1 }, () => ({ covered: true })),
                    ];
                    rows.push(row);
                    cells.push(formats);
                    elementRowStarts.push({ start, count: 1, stage: stageName });
                  }
                }

                // Merge consecutive identical non-empty stage cells vertically
                let idx = 0;
                while (idx < elementRowStarts.length) {
                  const first = elementRowStarts[idx];
                  let spanRows = first.count;
                  let next = idx + 1;
                  if (first.stage) {
                    while (
                      next < elementRowStarts.length &&
                      elementRowStarts[next].stage === first.stage
                    ) {
                      spanRows += elementRowStarts[next].count;
                      next++;
                    }
                  }
                  if (spanRows > 1) {
                    cells[first.start][0] = {
                      ...cells[first.start][0],
                      span: spanRows,
                    };
                    for (let r = first.start + 1; r < first.start + spanRows; r++) {
                      cells[r][0] = { covered: true };
                      rows[r][0] = "";
                    }
                  }
                  idx = next;
                }

                // Add HWPX-style summary footer row for weighted assessments
                if (weighted) {
                  const summary = rubricSummary(a.rubric, a.points, true);
                  const minSum = minimumRubricPoints(a);
                  const footerRow = [
                    "총점",
                    summary.total !== null ? String(summary.total) : "미입력",
                    `※ 평가과제별 평가요소 최하점 합계: ( ${minSum !== null ? `${minSum}점` : "확인 필요"} )`,
                    ...Array.from({ length: slotCount }, () => ""),
                  ];
                  const footerFormats: ReportCellFormat[] = [
                    { style: { h: "center", v: "middle", bold: true } },
                    { style: { h: "center", v: "middle", bold: true } },
                    { colSpan: slotCount + 1, style: { h: "center", v: "middle", bold: true } },
                    ...Array.from({ length: slotCount }, () => ({ covered: true })),
                  ];
                  rows.push(footerRow);
                  cells.push(footerFormats);
                }

                blocks.push({
                  kind: "table",
                  headers: rubricHeaders,
                  widths: rubricWidths,
                  rows,
                  layout: {
                    groups: [
                      { start: 0, span: 1, label: "단계" },
                      ...(weighted ? [{ start: 1, span: 1, label: "배점" }] : []),
                      { start: prefixCount - 1, span: 1, label: "평가요소" },
                      { start: prefixCount, span: slotCount, label: "평가 기준 및 배점" },
                    ],
                    cells,
                  },
                });
              } else {
                blocks.push(
                  table(
                    weighted
                      ? [
                          "진행 단계·채점 요소",
                          "배점",
                          "평정수준",
                          "판단 기준",
                          "점수",
                          "성취기준·증거·비고",
                        ]
                      : [
                          "진행 단계·채점 요소",
                          "평정수준",
                          "판단 기준",
                          "성취기준·증거·비고",
                        ],
                    a.rubric.flatMap((r) => {
                      const scoringMode = getRubricScoringMode(r);
                      const rowsForElement =
                        scoringMode !== "levels"
                          ? [
                              {
                                label:
                                  scoringMode === "deduction"
                                    ? "감점형"
                                    : scoringMode === "cumulative"
                                      ? "누적형"
                                      : "자유 입력형",
                                description: describeRubricScoring(r, weighted),
                                points: rubricElementBounds(r, weighted).min,
                              },
                            ]
                          : r.levels.length
                            ? r.levels
                            : [
                                {
                                  label: "미입력",
                                  description: "미입력",
                                  points: null,
                                },
                              ];
                      return rowsForElement.map((l) =>
                        weighted
                          ? [
                              [stageTitle(a, r.stage_id), r.element]
                                .filter(Boolean)
                                .join("\n"),
                              shown(r.points),
                              l.label,
                              l.description,
                              shown(l.points),
                              [
                                standards(r.standard_ids ?? []),
                                r.evidence,
                                r.note,
                              ]
                                .filter(Boolean)
                                .join("\n"),
                            ]
                          : [
                              [stageTitle(a, r.stage_id), r.element]
                                .filter(Boolean)
                                .join("\n"),
                              l.label,
                              l.description,
                              [
                                standards(r.standard_ids ?? []),
                                r.evidence,
                                r.note,
                              ]
                                .filter(Boolean)
                                .join("\n"),
                            ],
                      );
                    }),
                    weighted ? [17, 6, 9, 38, 6, 24] : [18, 12, 45, 25],
                  ),
                );
                if (weighted)
                  blocks.push(
                    text(
                      `평가과제별 평가요소 최하점 합계: ${shown(minimumRubricPoints(a))}${minimumRubricPoints(a) === null ? " (평정수준 점수 확인 필요)" : "점"}`,
                    ),
                  );
              }
              if(a.score_policy){
                const p=a.score_policy;
                if(weighted)blocks.push(text("별도 기본점수: "+basicScoreLabel(p)),...(p.basic_note?[text("기본점수 산정 기준: "+p.basic_note)]:[]));
                if(p.absence_note)blocks.push(heading("미응시 처리 기준"),text(p.absence_note));
                if(p.non_submission_note)blocks.push(heading("미제출 처리 기준"),text(p.non_submission_note));
              }
              if (a.notes) blocks.push(heading("평가 유의사항"), text(a.notes));
            }
            break;
          case "additional":
            if (ev.notes) blocks.push(text(ev.notes));
            for (const row of d.additional)
              blocks.push(
                heading(row.label || "추가 항목"),
                text(row.description),
              );
            break;
        }
      }
      sections.push({
        title: `${c.year!.year}학년도 ${course.grade}학년 ${ev.semester}학기 ${course.subject_name}과 ${format.assessment_title}`,
        orientation: format.assessment_orientation,
        blocks: finish(blocks),
      });
    }
  return {
    title:
      mode === "annual"
        ? `${c.year!.year}학년도 ${course.grade}학년 ${course.subject_name}과 연간 평가계획`
        : `${prefix} 교수학습 및 평가 운영 계획`,
    sections,
  };
}
