import type { Context } from "./models";
import { orderedCurriculumSubjects } from "./curriculum-group-order";
import {
  evaluateCell,
  getCell,
  matchGroup,
  MIDDLE_2022_GROUPS,
  resolveSubjectArea,
  resolveSubjectGroup,
  resolveSubjectName,
  weekRule,
  isFreeSemester,
  semesterScenarios,
  type CurriculumDocument,
  sportsEntitlementByGrade,
} from "./curriculum-design";
import { buildCurriculumTableModel, curriculumDisplaySections } from "./curriculum-engine";
import { curriculumStandardFor, countsTowardMiddleSubjectLimit, maximumStudentSubjectCount } from "./curriculum-standards";
import type { Workbook, Worksheet } from "exceljs";

export type ExportView = "cohort" | "operating";
export type ExportLayout = "classic" | "modern";
export type CurriculumExportArgs = {
  context: Context;
  view: ExportView;
  cohort: number;
  documents: Record<string, CurriculumDocument>;
  layout: ExportLayout;
};

const xlsxMime =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const semesters = [1, 2] as const;

const GRADE_HEADER_FILL: Record<number, string> = {
  1: "FF4275BD",
  2: "FF32866D",
  3: "FF805DB0",
  4: "FFB86C36",
  5: "FF3C7C9C",
  6: "FF8B5372",
};
const GRADE_SUB_FILL: Record<number, string> = {
  1: "FFE3EDFB",
  2: "FFE0F0E7",
  3: "FFEBE3F6",
  4: "FFF9EBE0",
  5: "FFE2F0F7",
  6: "FFF4E6EE",
};
const GRADE_INK: Record<number, string> = {
  1: "FF254E88",
  2: "FF245C47",
  3: "FF64458C",
  4: "FF7A4218",
  5: "FF21546D",
  6: "FF63354F",
};

type Cell = {
  weekly: number;
  total: number;
  adjustment: number;
  freeAdjustment: number;
  normalWeekly: number;
  adjustedWeekly: number;
  free: boolean;
} | null;

function cellFor(
  args: CurriculumExportArgs,
  subjectId: string,
  grade: number,
  semester: number,
): Cell {
  const { context, view, cohort, documents } = args;
  const year = view === "cohort" ? cohort : (context.year?.year ?? cohort);
  const targetCohort = view === "cohort" ? cohort : year - grade + 1;
  const plan = context.plans.find((p) => p.cohort_year === targetCohort);
  const doc = plan ? documents[plan.id] : undefined;
  const cell = getCell(doc, subjectId, grade, semester);
  if (!doc || !cell || doc.excludedSubjectIds?.includes(subjectId)) return null;
  const result = evaluateCell(doc, cell);
  // Match the published curriculum: direct totals and ordinary adjustments
  // are not free-semester adjustments unless explicitly tagged in the document.
  const freeAdjustment = cell.adjustments
    .filter((item) => /자유학기/.test(item.kind))
    .reduce((sum, item) => sum + item.hours, 0);
  const scenarios = semesterScenarios(doc, cell);
  return {
    weekly: cell.weekly,
    total: result.total,
    adjustment: result.adjustments + result.manual,
    freeAdjustment,
    normalWeekly: scenarios.normalWeekly,
    adjustedWeekly: scenarios.adjustedWeekly,
    free: isFreeSemester(doc, grade, semester),
  };
}

function allSubjects(args: CurriculumExportArgs) {
  const { context, cohort, view, documents } = args;
  const plan =
    view === "cohort"
      ? context.plans.find((row) => row.cohort_year === cohort)
      : undefined;
  const doc = plan ? documents[plan.id] : undefined;
  const excluded = new Set(doc?.excludedSubjectIds ?? []);
  return orderedCurriculumSubjects(context.subjects, context.groups)
    .filter((subject) => !excluded.has(subject.id))
    .map((subject) => {
      const catalogGroup =
        context.groups.find((g) => g.id === subject.group_id)?.name ?? "기타";
      const activeDoc =
        doc ??
        Object.values(documents).find((d) => Boolean(d?.subjectMeta?.[subject.id]));
      const area = resolveSubjectArea(activeDoc, subject.id, catalogGroup, subject.name);
      const group = resolveSubjectGroup(activeDoc, subject.id, catalogGroup, subject.name);
      const displayName = resolveSubjectName(activeDoc, subject.id, subject.name);
      return {
        subject: displayName === subject.name ? subject : { ...subject, name: displayName },
        group,
        area,
      };
    });
}

function nationalForGroup(group: string): number | null {
  const key = matchGroup(group);
  return MIDDLE_2022_GROUPS.find((rule) => rule.key === key)?.hours ?? null;
}

function header(sheet: Worksheet, title: string, columns: number) {
  sheet.mergeCells(1, 1, 1, columns);
  const cell = sheet.getCell(1, 1);
  cell.value = title;
  cell.font = {
    name: "맑은 고딕",
    size: 16,
    bold: true,
    color: { argb: "FF1F4E86" },
  };
  sheet.getRow(1).height = 34;
  sheet.views = [{ state: "frozen", ySplit: 5, xSplit: 3 }];
  sheet.getColumn(1).width = 16;
  sheet.getColumn(2).width = 22;
  sheet.getColumn(3).width = 26;
  for (let col = 4; col <= columns; col++) sheet.getColumn(col).width = 12;
}

function columnStyle(sheet: Worksheet, row: number, lastColumn: number) {
  const entry = sheet.getRow(row);
  entry.height = 23;
  for (let col = 1; col <= lastColumn; col++) {
    const cell = entry.getCell(col);
    cell.font = { name: "맑은 고딕", size: 10 };
    cell.alignment = {
      vertical: "middle",
      horizontal: col <= 3 ? "center" : "center",
      wrapText: col <= 3,
    };
    cell.border = {
      top: { style: "hair", color: { argb: "FFDCE6F0" } },
      bottom: { style: "hair", color: { argb: "FFDCE6F0" } },
      left: { style: "hair", color: { argb: "FFE2EAF2" } },
      right: { style: "hair", color: { argb: "FFE2EAF2" } },
    };
    if (row % 2 === 0)
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF7FAFE" },
      };
    if (col >= 4) cell.numFmt = "0.##";
  }
}

function exportUnit(args: CurriculumExportArgs) {
  const year = args.context.year?.year ?? args.cohort;
  const units = new Set(
    args.context.plans
      .filter((plan) =>
        args.view === "cohort"
          ? plan.cohort_year === args.cohort
          : args.context.grades.some((g) => plan.cohort_year === year - g + 1),
      )
      .map((p) => p.unit),
  );
  if (units.size > 1)
    throw Error("시수와 학점 편성표는 단위를 구분하여 각각 내보내 주세요.");
  return units.has("credits") ? "학점" : "시간";
}

function createClassic(book: Workbook, args: CurriculumExportArgs) {
  // Preserve the established A:Z middle-school layout. Extend other school
  // levels with all their terms instead of silently dropping grades 4–6.
  if (args.context.grades.length !== 3 || exportUnit(args) === "학점") {
    const sheet = createModern(book, args);
    sheet.name = "원본형 편성표";
    return sheet;
  }
  const grades = args.context.grades;
  const { context, view, cohort } = args;
  const year = view === "cohort" ? cohort : (context.year?.year ?? cohort);
  const s = book.addWorksheet("원본형 편성표");
  const title =
    year +
    "학년도 " +
    (view === "cohort" ? "신입생 3개년" : "당해연도 3개년") +
    " 교육과정 편성표";
  header(s, title, 26);
  s.getCell("A2").value = context.workspace.name;
  s.getCell("A3").value = "구분";
  s.getCell("D3").value = "기준\n시수";
  s.getCell("E3").value = "학기제";
  s.getCell("G3").value = "자유학기제";
  s.mergeCells("A3:C5");
  s.mergeCells("D3:D5");
  s.mergeCells("E3:F3");
  s.mergeCells("G3:H3");
  s.mergeCells("I3:R3");
  s.mergeCells("S3:V3");
  s.mergeCells("W3:Z3");
  [1, 2, 3].forEach((grade) => {
    const col = grade === 1 ? 9 : grade === 2 ? 19 : 23;
    s.getCell(3, col).value =
      grade + "학년 (" + (view === "cohort" ? year + grade - 1 : year) + "년 적용)";
  });
  for (const [col, label] of [
    [5, "편성\n시수"],
    [6, "20%\n증감"],
    [7, "편성\n시수"],
    [8, "20%\n증감"],
  ] as const) {
    s.getCell(4, col).value = label;
    s.mergeCells(4, col, 5, col);
  }
  for (const [col, value] of [
    [9, "1학기"],
    [10, "주당"],
    [11, "2학기"],
    [12, "주당"],
    [13, "자유학기 1학기"],
    [14, "조정"],
    [15, "주당"],
    [16, "자유학기 2학기"],
    [17, "조정"],
    [18, "주당"],
    [19, "1학기"],
    [20, "주당"],
    [21, "2학기"],
    [22, "주당"],
    [23, "1학기"],
    [24, "주당"],
    [25, "2학기"],
    [26, "주당"],
  ] as const) {
    s.getCell(5, col).value = value;
  }
  for (let r = 3; r <= 5; r++) {
    s.getRow(r).height = 27;
    for (let col = 1; col <= 26; col++) {
      const cell = s.getCell(r, col);
      const gradeForCol =
        col >= 9 && col <= 18 ? 1 : col >= 19 && col <= 22 ? 2 : col >= 23 ? 3 : 0;
      const isGradeTop = r === 3 && gradeForCol > 0;
      cell.font = {
        name: "맑은 고딕",
        bold: true,
        size: 10,
        color: {
          argb: isGradeTop
            ? "FFFFFFFF"
            : gradeForCol > 0
              ? GRADE_INK[gradeForCol]
              : "FF25466F",
        },
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
          argb: isGradeTop
            ? GRADE_HEADER_FILL[gradeForCol]
            : gradeForCol > 0
              ? GRADE_SUB_FILL[gradeForCol]
              : r === 3
                ? "FFDDEAF8"
                : "FFEEF4FC",
        },
      };
      cell.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };
    }
  }

  let row = 6;
  const rows = allSubjects(args);

  // Pre-compute group totals so F (학기제 증감) and H (자유학기제 증감) are populated accurately
  const rowMetrics = rows.map(({ subject, group, area }) => {
    const terms = [...grades].flatMap((grade) =>
      [...semesters].map((sem) => cellFor(args, subject.id, grade, sem)),
    );
    const total = terms.reduce((sum, x) => sum + (x?.total ?? 0), 0);
    const normal =
      total - terms.reduce((sum, term) => sum + (term?.freeAdjustment ?? 0), 0);
    const category =
      area === "creative"
        ? "창의적 체험활동"
        : area === "free"
          ? "자유학기 활동"
          : area === "autonomy"
            ? "학교자율시간"
            : "교과(군)";
    return { subject, group, category, area, terms, total, normal };
  });

  // Track contiguous runs for clean Excel vertical merges (category, group, D, F, H)
  const categoryRuns: { start: number; end: number; category: string; normalSum: number; freeSum: number }[] = [];
  const groupRuns: {
    start: number;
    end: number;
    group: string;
    area: string;
    normalSum: number;
    freeSum: number;
  }[] = [];

  let lastGroup = "";
  let lastCategory = "";
  for (const item of rowMetrics) {
    const { subject, group, category, area, terms, total, normal } = item;
    const categoryChanged = category !== lastCategory;
    if (categoryChanged) {
      s.getCell(row, 1).value = category;
      categoryRuns.push({ start: row, end: row, category, normalSum: normal, freeSum: total });
      lastCategory = category;
    } else if (categoryRuns.length) {
      const catRun = categoryRuns[categoryRuns.length - 1];
      catRun.end = row;
      catRun.normalSum += normal;
      catRun.freeSum += total;
    }

    if (group !== lastGroup || categoryChanged) {
      s.getCell(row, 2).value = group;
      groupRuns.push({
        start: row,
        end: row,
        group,
        area,
        normalSum: normal,
        freeSum: total,
      });
      lastGroup = group;
    } else if (groupRuns.length) {
      const run = groupRuns[groupRuns.length - 1];
      run.end = row;
      run.normalSum += normal;
      run.freeSum += total;
    }

    s.getCell(row, 3).value = subject.name;
    // The classic A:Z form has separate free-semester columns for grade 1 only.
    s.getCell(row, 5).value = normal;
    s.getCell(row, 7).value = total;
    const place = [9, 11, 19, 21, 23, 25];
    terms.forEach((cellItem, index) => {
      if (!cellItem) return;
      const hasSeparateFreeColumns = index < 2;
      s.getCell(row, place[index]).value = hasSeparateFreeColumns
        ? cellItem.total - cellItem.freeAdjustment
        : cellItem.total;
      s.getCell(row, place[index] + 1).value = hasSeparateFreeColumns
        ? cellItem.normalWeekly
        : cellItem.adjustedWeekly;
      if (hasSeparateFreeColumns && cellItem.free) {
        const freeCol = 13 + index * 3;
        s.getCell(row, freeCol).value = cellItem.total;
        s.getCell(row, freeCol + 1).value = cellItem.freeAdjustment;
        s.getCell(row, freeCol + 2).value = cellItem.adjustedWeekly;
      }
    });
    columnStyle(s, row, 26);
    row++;
  }

  // Fill D (기준시수), F (학기제 증감), H (자유학기제 증감) and merge contiguous group cells
  for (const run of categoryRuns) {
    if (run.end > run.start) s.mergeCells(run.start, 1, run.end, 1);
    if (run.category === "창의적 체험활동" && context.schoolType === "중학교") {
      const creativeNational = nationalForGroup("창의적 체험활동");
      if (creativeNational !== null) {
        s.getCell(run.start, 4).value = creativeNational;
        s.getCell(run.start, 6).value = run.normalSum - creativeNational;
        s.getCell(run.start, 8).value = run.freeSum - creativeNational;
        s.getCell(run.start, 6).numFmt = "+0.##;-0.##;0";
        s.getCell(run.start, 8).numFmt = "+0.##;-0.##;0";
        if (run.end > run.start) {
          s.mergeCells(run.start, 4, run.end, 4);
          s.mergeCells(run.start, 6, run.end, 6);
          s.mergeCells(run.start, 8, run.end, 8);
        }
      }
    }
  }
  for (const run of groupRuns) {
    if (run.end > run.start) {
      s.mergeCells(run.start, 2, run.end, 2);
    }
    if (run.area === "creative") continue;
    const matchedKey = run.area === "subject" ? matchGroup(run.group) : null;
    const national =
      context.schoolType === "중학교" && matchedKey && matchedKey !== "창체"
        ? (MIDDLE_2022_GROUPS.find((rule) => rule.key === matchedKey)?.hours ?? null)
        : null;
    if (national !== null) {
      s.getCell(run.start, 4).value = national;
      s.getCell(run.start, 6).value = run.normalSum - national;
      s.getCell(run.start, 8).value = run.freeSum - national;
      s.getCell(run.start, 6).numFmt = "+0.##;-0.##;0";
      s.getCell(run.start, 8).numFmt = "+0.##;-0.##;0";
    } else if (run.area === "subject" && context.schoolType === "중학교") {
      s.getCell(run.start, 4).value = "미확인";
    }
    if (run.end > run.start) {
      s.mergeCells(run.start, 4, run.end, 4);
      s.mergeCells(run.start, 6, run.end, 6);
      s.mergeCells(run.start, 8, run.end, 8);
    }
  }

  const lastRow = row;
  const standardProfile = curriculumStandardFor(context.schoolType, cohort, false);
  const grandNormal = rowMetrics.reduce((sum, item) => sum + item.normal, 0);
  const grandFree = rowMetrics.reduce((sum, item) => sum + item.total, 0);
  s.getCell(row, 1).value = "3개년 시수 총계";
  s.mergeCells(row, 1, row, 3);
  if (context.schoolType === "중학교" && standardProfile) {
    s.getCell(row, 4).value = standardProfile.grandTotal;
    s.getCell(row, 6).value = grandNormal - standardProfile.grandTotal;
    s.getCell(row, 8).value = grandFree - standardProfile.grandTotal;
    s.getCell(row, 6).numFmt = "+0.##;-0.##;0";
    s.getCell(row, 8).numFmt = "+0.##;-0.##;0";
  }
  s.getCell(row, 5).value = grandNormal;
  s.getCell(row, 7).value = grandFree;
  const placeCols = [9, 11, 19, 21, 23, 25];
  for (const [index, col] of placeCols.entries()) {
    s.getCell(row, col).value = rowMetrics.reduce((sum, item) => {
      const term = item.terms[index];
      return sum + (term?.total ?? 0) - (index < 2 ? (term?.freeAdjustment ?? 0) : 0);
    }, 0);
  }
  for (let col = 1; col <= 26; col++) {
    s.getCell(row, col).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFDFECFC" },
    };
    s.getCell(row, col).font = {
      bold: true,
      name: "맑은 고딕",
      color: { argb: "FF25466F" },
    };
    s.getCell(row, col).alignment = { horizontal: "center", vertical: "middle" };
  }
  s.getRow(row).height = 26;

  // Per-semester subject count row (Curriculum 3.0 Spec V-3-아) right below totals
  const countRow = row + 1;
  s.getCell(countRow, 1).value = "학기당 교과 과목 수";
  s.mergeCells(countRow, 1, countRow, 3);
  s.getCell(countRow, 4).value = "창체·자유학기 제외";
  s.mergeCells(countRow, 4, countRow, 8);
  for (const [index, col] of placeCols.entries()) {
    const subjectCount = rowMetrics.filter(
      (item) =>
        (item.area === "subject" || item.area === "autonomy") &&
        (item.terms[index]?.total ?? 0) > 0,
    ).length;
    s.getCell(countRow, col).value = subjectCount;
  }
  for (let col = 1; col <= 26; col++) {
    s.getCell(countRow, col).font = {
      name: "맑은 고딕",
      size: 10,
      bold: col <= 3,
      color: { argb: "FF4A627A" },
    };
    s.getCell(countRow, col).alignment = {
      horizontal: "center",
      vertical: "middle",
    };
  }
  s.getRow(countRow).height = 23;

  if (standardProfile) {
    s.getCell(countRow+1,1).value="제한 적용 이수 교과목 수 (8개 이내)";
    s.mergeCells(countRow+1,1,countRow+1,8);
    for (const [index,col] of placeCols.entries()) {
      const grade=grades[Math.floor(index/2)],semester=index%2+1;
      const plan=context.plans.find(p=>p.cohort_year===(view==="cohort"?cohort:(context.year?.year??cohort)-grade+1));
      const doc=plan?args.documents[plan.id]:undefined;
      if(!doc)continue;
      const active=rowMetrics.filter(r=>(r.area==="subject"||r.area==="autonomy")&&(r.terms[index]?.total??0)>0);
      const count=maximumStudentSubjectCount(active.filter(r=>countsTowardMiddleSubjectLimit(r.group,r.subject.name,doc.cohortYear>=2025?"2022":"2015")).map(r=>r.subject.id),active.map(r=>r.subject.id),(doc.choiceSets??[]).filter(s=>s.grade===grade&&s.semester===semester));
      s.getCell(countRow+1,col).value=count??"확인 필요";
    }
  }
  const noteRow=countRow+(standardProfile?2:1);
  s.getCell(noteRow, 1).value =
    "※ 선택과목·학교스포츠클럽 등의 중복 집계 여부는 원본 편성 구조와 대조해야 합니다. 전체 학년 자유학기 동적 열은 ‘통합 편성표 (3.0)’ 및 ‘자유학기 상세’ 시트에서 확인하세요.";
  s.mergeCells(noteRow, 1, noteRow, 16);
  s.autoFilter = {
    from: { row: 5, column: 3 },
    to: { row: lastRow - 1, column: 26 },
  };
  return s;
}

function createModern(book: Workbook, args: CurriculumExportArgs) {
  const grades = args.context.grades;
  const duration = grades.length + "개년";
  const unit = exportUnit(args);
  const credits = unit === "학점";
  const { context, view, cohort } = args;
  const year = view === "cohort" ? cohort : (context.year?.year ?? cohort);
  const title =
    year +
    "학년도 " +
    (view === "cohort" ? "신입생 " + duration : "당해연도") +
    " 교육과정 편성표";
  const guide = book.addWorksheet("내보내기 안내");
  guide.addRows([
    ["EduPlan 교육과정 편성 자료", title],
    ["기준", context.workspace.name],
    [
      "표시",
      view === "cohort"
        ? "입학년도 기준 " + duration
        : "운영 학년도 기준 1~" + grades.length + "학년",
    ],
    [
      "주의",
      "선택과목 병렬 개설·학교스포츠클럽 포함관계에 따라 단순 과목 합계와 학생 이수 시수가 다를 수 있습니다.",
    ],
    [
      "보존",
      "출력은 확인용이며 기존 학사일정, 시간표, 확정본에 영향을 주지 않습니다.",
    ],
    [
      "자료",
      "현재 화면의 편성값을 출력합니다. 저장·확정 여부는 화면에서 확인하세요.",
    ],
    ["단위", unit],
  ]);
  guide.getColumn(1).width = 18;
  guide.getColumn(2).width = 104;
  guide.getRow(1).font = { bold: true, size: 15 };
  const sheet = book.addWorksheet("학기별 시수");
  const columns = ["교과군", "교과목"];
  for (const grade of grades)
    for (const sem of semesters) {
      const label = grade + "학년 " + sem + "학기";
      if (credits) columns.push(label + " 학점");
      else
        columns.push(
          label + " 주당",
          label + " 기준주수",
          label + " 조정",
          label + " 최종",
        );
    }
  columns.push(
    (view === "cohort" ? duration : "운영 학년도") + " 합계 (" + unit + ")",
    "비고",
  );
  sheet.addRow(columns);
  sheet.getRow(1).height = 36;
  sheet.views = [{ state: "frozen", ySplit: 1, xSplit: 2 }];
  sheet.getColumn(1).width = 23;
  sheet.getColumn(2).width = 29;
  for (let col = 3; col < columns.length; col++) sheet.getColumn(col).width = 15;
  sheet.getColumn(columns.length).width = 36;
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" }, name: "맑은 고딕" };
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF285D99" },
    };
    cell.alignment = {
      wrapText: true,
      vertical: "middle",
      horizontal: "center",
    };
  });
  let row = 2;
  for (const { subject, group } of allSubjects(args)) {
    const values: (string | number)[] = [group, subject.name];
    let total = 0;
    for (const grade of grades)
      for (const sem of semesters) {
        const current = cellFor(args, subject.id, grade, sem);
        if (!current) {
          values.push(...(credits ? [""] : ["", "", "", ""]));
          continue;
        }
        const cohortYear = view === "cohort" ? cohort : year - grade + 1;
        const plan = context.plans.find((p) => p.cohort_year === cohortYear);
        const doc = plan ? args.documents[plan.id] : undefined;
        const rule = doc ? weekRule(doc, grade, sem) : undefined;
        if (credits) values.push(current.total);
        else
          values.push(
            current.weekly,
            rule?.count ?? 16,
            current.adjustment,
            current.total,
          );
        total += current.total;
      }
    values.push(total, "");
    sheet.addRow(values);
    columnStyle(sheet, row, columns.length);
    row++;
  }
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: row - 1, column: columns.length },
  };
  return sheet;
}

/**
 * Curriculum 3.0 Unified Sheet: exact parity with the on-screen 4-area table
 * (buildCurriculumTableModel) — dynamic free-semester columns for all grades,
 * grade color headers, merged group/standard/variance cells, area subtotals,
 * grand total, student 1-person total, and per-semester subject counts.
 */
function addUnifiedV3Sheet(book: Workbook, args: CurriculumExportArgs) {
  if (exportUnit(args) === "학점") return;
  const { context, view, cohort, documents } = args;
  const currentYear = context.year?.year ?? cohort;
  const plans =
    view === "cohort"
      ? context.plans.filter((p) => p.cohort_year === cohort)
      : context.grades
          .map((grade) =>
            context.plans.find((p) => p.cohort_year === currentYear - grade + 1),
          )
          .filter((p): p is NonNullable<typeof p> => !!p);
  const model = buildCurriculumTableModel({
    context,
    view,
    cohort,
    currentYear,
    displayGrades: context.grades,
    plans,
    documents,
    credits: false,
    paired: true,
    viewMode: "weekly",
  });
  if (!model.allRows.length) return;

  const s = book.addWorksheet("통합 편성표 (3.0)");
  const { columns, sections, showReference, grandTotal, studentTotal, subjectCounts } =
    model;
  const leftCols = 3; // 영역, 교과(군), 교과목·활동
  const refCols = showReference ? 5 : 0; // 기준, 학기제 편성/증감, 자유학기제 편성/증감
  const tailCols = showReference ? 0 : 1; // 합계
  const totalColCount = leftCols + refCols + columns.length + tailCols;
  const yearLabel = view === "cohort" ? cohort : currentYear;
  const title = `${yearLabel}학년도 ${view === "cohort" ? `신입생 ${context.grades.length}개년` : "당해연도"} 통합 교육과정 편성표 (3.0)`;

  s.mergeCells(1, 1, 1, totalColCount);
  const titleCell = s.getCell(1, 1);
  titleCell.value = title;
  titleCell.font = {
    name: "맑은 고딕",
    size: 15,
    bold: true,
    color: { argb: "FF1F4E86" },
  };
  s.getRow(1).height = 32;
  s.getCell(2, 1).value = context.workspace.name;
  s.views = [{ state: "frozen", ySplit: 5, xSplit: 3 }];

  s.getColumn(1).width = 11;
  s.getColumn(2).width = 20;
  s.getColumn(3).width = 24;
  for (let cIdx = 4; cIdx <= totalColCount; cIdx++) {
    s.getColumn(cIdx).width = 11;
  }

  // 3-tier header (rows 3..5)
  s.getCell(3, 1).value = "영역";
  s.getCell(3, 2).value = "교과(군)";
  s.getCell(3, 3).value = "교과목·활동";
  s.mergeCells(3, 1, 5, 1);
  s.mergeCells(3, 2, 5, 2);
  s.mergeCells(3, 3, 5, 3);

  if (showReference) {
    s.getCell(3, 4).value = "기준\n시수";
    s.mergeCells(3, 4, 5, 4);
    s.getCell(3, 5).value = "학기제";
    s.mergeCells(3, 5, 3, 6);
    s.getCell(3, 7).value = "자유학기제";
    s.mergeCells(3, 7, 3, 8);
    s.getCell(4, 5).value = "편성\n시수";
    s.getCell(4, 6).value = "20%\n증감";
    s.getCell(4, 7).value = "편성\n시수";
    s.getCell(4, 8).value = "20%\n증감";
    for (let cIdx = 5; cIdx <= 8; cIdx++) s.mergeCells(4, cIdx, 5, cIdx);
  }

  const dataStartCol = leftCols + refCols + 1;
  // Grade spans (row 3) & Term spans (row 4) & Field labels (row 5)
  let colCursor = dataStartCol;
  for (const grade of context.grades) {
    const gradeCols = columns.filter((col) => col.grade === grade);
    if (!gradeCols.length) continue;
    const gradeStart = colCursor;
    const gradeEnd = colCursor + gradeCols.length - 1;
    s.getCell(3, gradeStart).value = `${grade}학년 (${view === "cohort" ? cohort + grade - 1 : currentYear}년)`;
    if (gradeEnd > gradeStart) s.mergeCells(3, gradeStart, 3, gradeEnd);

    for (const sem of semesters) {
      for (const isFree of [false, true]) {
        const subCols = gradeCols.filter(
          (col) => col.semester === sem && col.isFreeColumn === isFree,
        );
        if (!subCols.length) continue;
        const subStart = colCursor;
        const subEnd = colCursor + subCols.length - 1;
        s.getCell(4, subStart).value = isFree ? `자유학기 ${sem}학기` : `${sem}학기`;
        if (subEnd > subStart) s.mergeCells(4, subStart, 4, subEnd);
        for (const sc of subCols) {
          s.getCell(5, colCursor).value =
            sc.field === "weekly" || sc.field === "freeWeekly"
              ? "주당"
              : sc.field === "freeAdjustment"
                ? "조정"
                : "총시수";
          colCursor++;
        }
      }
    }
  }
  if (!showReference) {
    s.getCell(3, totalColCount).value =
      view === "cohort" ? `${context.grades.length}개년 합계` : "연간 합계";
    s.mergeCells(3, totalColCount, 5, totalColCount);
  }

  // Style header rows 3..5 with Curriculum 3.0 grade colors
  for (let r = 3; r <= 5; r++) {
    s.getRow(r).height = 24;
    for (let cIdx = 1; cIdx <= totalColCount; cIdx++) {
      const cell = s.getCell(r, cIdx);
      const dataIdx = cIdx - dataStartCol;
      const colMeta = dataIdx >= 0 && dataIdx < columns.length ? columns[dataIdx] : null;
      const isGradeTop = r === 3 && !!colMeta;
      cell.font = {
        name: "맑은 고딕",
        bold: true,
        size: 10,
        color: {
          argb: isGradeTop
            ? "FFFFFFFF"
            : colMeta
              ? (GRADE_INK[colMeta.grade] ?? "FF25466F")
              : "FF25466F",
        },
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
          argb: isGradeTop
            ? (GRADE_HEADER_FILL[colMeta.grade] ?? "FF4275BD")
            : colMeta
              ? (GRADE_SUB_FILL[colMeta.grade] ?? "FFEEF4FC")
              : "FFEAF1FA",
        },
      };
      cell.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };
      cell.border = {
        top: { style: "thin", color: { argb: "FFBFCEE2" } },
        bottom: { style: "thin", color: { argb: "FFBFCEE2" } },
        left: { style: "thin", color: { argb: "FFD4DFEC" } },
        right: { style: "thin", color: { argb: "FFD4DFEC" } },
      };
    }
  }

  // Body sections + area subtotals
  let rowNum = 6;
  for (const section of curriculumDisplaySections(sections)) {
    const areaStart = rowNum;
    for (const group of section.groups) {
      const groupStart = rowNum;
      for (const rowModel of group.rows) {
        if (rowNum === areaStart) s.getCell(rowNum, 1).value = section.shortLabel;
        if (rowNum === groupStart) s.getCell(rowNum, 2).value = group.groupName;
        s.getCell(rowNum, 3).value = rowModel.subject.name;
        if (showReference) {
          if (section.area === "creative") {
            if (rowNum === areaStart) {
              if (section.subtotal.standardHours !== null)
                s.getCell(rowNum, 4).value = section.subtotal.standardHours;
              if (section.subtotal.normalDiff !== null) {
                s.getCell(rowNum, 6).value = section.subtotal.normalDiff;
                s.getCell(rowNum, 6).numFmt = "+0.##;-0.##;0";
              }
              if (section.subtotal.freeDiff !== null) {
                s.getCell(rowNum, 8).value = section.subtotal.freeDiff;
                s.getCell(rowNum, 8).numFmt = "+0.##;-0.##;0";
              }
            }
          } else if (rowNum === groupStart) {
            if (group.standardHours !== null) {
              s.getCell(rowNum, 4).value = group.standardHours;
            } else if (section.area === "subject" && group.standardKey === null) {
              s.getCell(rowNum, 4).value = "미확인";
            }
            if (group.normalDiff !== null) {
              s.getCell(rowNum, 6).value = group.normalDiff;
              s.getCell(rowNum, 6).numFmt = "+0.##;-0.##;0";
            }
            if (group.freeDiff !== null) {
              s.getCell(rowNum, 8).value = group.freeDiff;
              s.getCell(rowNum, 8).numFmt = "+0.##;-0.##;0";
            }
          }
          s.getCell(rowNum, 5).value = rowModel.normalTotal;
          s.getCell(rowNum, 7).value = rowModel.freeTotal;
        }
        columns.forEach((colMeta, ci) => {
          const val = rowModel.values[ci];
          const target = s.getCell(rowNum, dataStartCol + ci);
          if (val !== null) {
            target.value = val;
            if (colMeta.field === "freeAdjustment") {
              target.numFmt = "+0.##;-0.##;0";
            }
          }
        });
        if (!showReference) {
          s.getCell(rowNum, totalColCount).value = rowModel.freeTotal;
        }
        columnStyle(s, rowNum, totalColCount);
        rowNum++;
      }
      const groupEnd = rowNum - 1;
      if (groupEnd > groupStart) {
        s.mergeCells(groupStart, 2, groupEnd, 2);
        if (showReference && section.area !== "creative") {
          s.mergeCells(groupStart, 4, groupEnd, 4);
          s.mergeCells(groupStart, 6, groupEnd, 6);
          s.mergeCells(groupStart, 8, groupEnd, 8);
        }
      }
    }
    const areaEnd = rowNum - 1;
    if (areaEnd > areaStart) {
      s.mergeCells(areaStart, 1, areaEnd, 1);
      if (showReference && section.area === "creative") {
        s.mergeCells(areaStart, 4, areaEnd, 4);
        s.mergeCells(areaStart, 6, areaEnd, 6);
        s.mergeCells(areaStart, 8, areaEnd, 8);
      }
    }

    const autonomy=sections.find(s=>s.area==="autonomy");
    if(section.area==="subject"&&autonomy){
      s.getCell(rowNum,1).value="학교자율시간 교과 시수 합계";
      s.mergeCells(rowNum,1,rowNum,3);
      if(showReference){s.getCell(rowNum,5).value=autonomy.subtotal.normalTotal;s.getCell(rowNum,7).value=autonomy.subtotal.freeTotal;}
      else s.getCell(rowNum,totalColCount).value=autonomy.subtotal.freeTotal;
      autonomy.subtotal.columnTotals.forEach((v,i)=>s.getCell(rowNum,dataStartCol+i).value=v);
      columnStyle(s,rowNum,totalColCount);rowNum++;
    }
    if(section.area==="subject"&&columns.some(c=>c.isFreeColumn)){
      s.getCell(rowNum,1).value="자유학기 교과 시수 합계";s.mergeCells(rowNum,1,rowNum,3);
      columns.forEach((c,i)=>{if(c.isFreeColumn)s.getCell(rowNum,dataStartCol+i).value=section.subtotal.columnTotals[i];});
      columnStyle(s,rowNum,totalColCount);rowNum++;
    }
    // Area subtotal row
    s.getCell(rowNum, 1).value = section.subtotal.label;
    s.mergeCells(rowNum, 1, rowNum, 3);
    if (showReference) {
      if (section.subtotal.standardHours !== null)
        s.getCell(rowNum, 4).value = section.subtotal.standardHours;
      s.getCell(rowNum, 5).value = section.subtotal.normalTotal;
      if (section.subtotal.normalDiff !== null) {
        s.getCell(rowNum, 6).value = section.subtotal.normalDiff;
        s.getCell(rowNum, 6).numFmt = "+0.##;-0.##;0";
      }
      s.getCell(rowNum, 7).value = section.subtotal.freeTotal;
      if (section.subtotal.freeDiff !== null) {
        s.getCell(rowNum, 8).value = section.subtotal.freeDiff;
        s.getCell(rowNum, 8).numFmt = "+0.##;-0.##;0";
      }
    }
    section.subtotal.columnTotals.forEach((v, ci) => {
      s.getCell(rowNum, dataStartCol + ci).value = v;
    });
    if (!showReference) s.getCell(rowNum, totalColCount).value = section.subtotal.freeTotal;
    for (let cIdx = 1; cIdx <= totalColCount; cIdx++) {
      const cell = s.getCell(rowNum, cIdx);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0F4F8" } };
      cell.font = { name: "맑은 고딕", size: 10, bold: true, color: { argb: "FF25466F" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
    }
    s.getRow(rowNum).height = 24;
    rowNum++;
  }

  // Grand total row
  s.getCell(rowNum, 1).value = grandTotal.label;
  s.mergeCells(rowNum, 1, rowNum, 3);
  if (showReference) {
    if (grandTotal.standardHours !== null)
      s.getCell(rowNum, 4).value = grandTotal.standardHours;
    s.getCell(rowNum, 5).value = grandTotal.normalTotal;
    if (grandTotal.normalDiff !== null) {
      s.getCell(rowNum, 6).value = grandTotal.normalDiff;
      s.getCell(rowNum, 6).numFmt = "+0.##;-0.##;0";
    }
    s.getCell(rowNum, 7).value = grandTotal.freeTotal;
    if (grandTotal.freeDiff !== null) {
      s.getCell(rowNum, 8).value = grandTotal.freeDiff;
      s.getCell(rowNum, 8).numFmt = "+0.##;-0.##;0";
    }
  }
  grandTotal.columnTotals.forEach((v, ci) => {
    s.getCell(rowNum, dataStartCol + ci).value = v;
  });
  if (!showReference) s.getCell(rowNum, totalColCount).value = grandTotal.freeTotal;
  for (let cIdx = 1; cIdx <= totalColCount; cIdx++) {
    const cell = s.getCell(rowNum, cIdx);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDFECFC" } };
    cell.font = { name: "맑은 고딕", size: 10, bold: true, color: { argb: "FF1F4E86" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
  }
  s.getRow(rowNum).height = 26;
  rowNum++;

  // Student 1-person completion total row (if choiceSets exist)
  if (studentTotal) {
    s.getCell(rowNum, 1).value = "학생 1인 이수 합계";
    s.mergeCells(rowNum, 1, rowNum, 3);
    if (showReference) {
      if (grandTotal.standardHours !== null)
        s.getCell(rowNum, 4).value = grandTotal.standardHours;
      s.getCell(rowNum, 5).value = studentTotal.normalTotal ?? "확인 필요";
      if (studentTotal.normalDiff !== null) s.getCell(rowNum, 6).value = studentTotal.normalDiff;
      s.getCell(rowNum, 7).value = studentTotal.freeTotal ?? "확인 필요";
      if (studentTotal.freeDiff !== null) s.getCell(rowNum, 8).value = studentTotal.freeDiff;
    }
    studentTotal.columnTotals.forEach((v, ci) => {
      if (v !== null) s.getCell(rowNum, dataStartCol + ci).value = v;
    });
    if (!showReference)
      s.getCell(rowNum, totalColCount).value = studentTotal.freeTotal ?? "확인 필요";
    for (let cIdx = 1; cIdx <= totalColCount; cIdx++) {
      const cell = s.getCell(rowNum, cIdx);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F7FB" } };
      cell.font = { name: "맑은 고딕", size: 10, bold: true, color: { argb: "FF25466F" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
    }
    s.getRow(rowNum).height = 24;
    rowNum++;
  }

  // Per-semester subject count row
  s.getCell(rowNum, 1).value = "학기당 교과 과목 수";
  s.mergeCells(rowNum, 1, rowNum, 3);
  if (showReference) {
    s.getCell(rowNum, 4).value = "창체·자유학기 제외";
    s.mergeCells(rowNum, 4, rowNum, 8);
  }
  subjectCounts.columns.forEach((entry, ci) => {
    if (!entry) return;
    s.getCell(rowNum, dataStartCol + ci).value =
      entry.student !== null && entry.student !== entry.offered
        ? `${entry.student}/${entry.offered}`
        : entry.offered;
  });
  for (let cIdx = 1; cIdx <= totalColCount; cIdx++) {
    const cell = s.getCell(rowNum, cIdx);
    cell.font = { name: "맑은 고딕", size: 10, bold: cIdx <= 3, color: { argb: "FF4A627A" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
  }
  s.getRow(rowNum).height = 23;
  if (args.context.schoolType==="중학교") {
    rowNum++;
    s.getCell(rowNum,1).value="제한 적용 이수 교과목 수 (8개 이내)";
    s.mergeCells(rowNum,1,rowNum,3);
    if (showReference) s.mergeCells(rowNum,4,rowNum,8);
    subjectCounts.columns.forEach((entry,ci)=>{
      if (entry?.limited == null) return;
      const cell=s.getCell(rowNum,dataStartCol+ci);
      cell.value=entry.limited;
      if (entry.limited>8) cell.font={color:{argb:"FFB42318"},bold:true};
    });
    s.getRow(rowNum).height=23;
  }
}

/** Preserve the A:Z import-compatible school grid and add explicit scenario detail
 * for every selected free semester, including grades beyond first year. */
function addFreeSemesterDetail(book: Workbook, args: CurriculumExportArgs) {
  if (exportUnit(args) === "학점") return;
  const rows = allSubjects(args);
  const terms = args.context.grades
    .flatMap((grade) => semesters.map((semester) => ({ grade, semester })))
    .filter(({ grade, semester }) =>
      rows.some((row) => cellFor(args, row.subject.id, grade, semester)?.free),
    );
  if (!terms.length) return;
  const sheet = book.addWorksheet("자유학기 상세");
  sheet.addRow([
    "교과군",
    "교과목",
    "학년",
    "학기",
    "학기제 총시수",
    "학기제 주당",
    "조정 시수",
    "자유학기 총시수",
    "자유학기 주당",
  ]);
  sheet.getRow(1).font = {
    name: "맑은 고딕",
    bold: true,
    color: { argb: "FFFFFFFF" },
  };
  sheet.getRow(1).eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF4275BD" },
    };
    cell.alignment = {
      horizontal: "center",
      vertical: "middle",
      wrapText: true,
    };
  });
  sheet.getRow(1).height = 30;
  sheet.views = [{ state: "frozen", xSplit: 2, ySplit: 1 }];
  sheet.getColumn(1).width = 23;
  sheet.getColumn(2).width = 28;
  for (let col = 3; col <= 9; col++) sheet.getColumn(col).width = 15;
  for (const term of terms)
    for (const { subject, group } of rows) {
      const value = cellFor(args, subject.id, term.grade, term.semester);
      if (!value) continue;
      const row = sheet.addRow([
        group,
        subject.name,
        term.grade,
        term.semester,
        value.total - value.freeAdjustment,
        value.normalWeekly,
        value.freeAdjustment,
        value.total,
        value.adjustedWeekly,
      ]);
      columnStyle(sheet, row.number, 9);
    }
}

export async function exportCurriculumWorkbook(
  args: CurriculumExportArgs,
): Promise<Uint8Array> {
  const { Workbook: ExcelWorkbook } = await import("exceljs");
  const book: Workbook = new ExcelWorkbook();
  book.creator = "EduPlan Workspace";
  if (args.layout === "classic") createClassic(book, args);
  else createModern(book, args);
  addUnifiedV3Sheet(book, args);
  addFreeSemesterDetail(book, args);
  if(args.context.schoolType==="중학교"&&exportUnit(args)!=="학점") {
    const sheet=book.addWorksheet("학교스포츠클럽 검토");
    sheet.addRow(["입학년도","학년","창체 스포츠클럽","체육 대체 1학기","체육 대체 2학기","인정 시수","검토"]);
    const year=args.context.year?.year??args.cohort;
    for(const grade of args.context.grades){
      const cohort=args.view==="cohort"?args.cohort:year-grade+1;
      const plan=args.context.plans.find(p=>p.cohort_year===cohort);
      const doc=plan?args.documents[plan.id]:undefined;
      const g=doc?sportsEntitlementByGrade(args.context,doc).find(r=>r.grade===grade):undefined;
      if(g)sheet.addRow([cohort,grade,g.clubHours,...g.substitution,g.hours,g.validSubstitution?"대체 기준 범위 내":"대체 시수 검토"]);
    }
    sheet.addRow(["※ 체육 대체 시수는 이미 편성한 교과 시수이며 전체 시수에 다시 더하지 않습니다."]);
    for(let i=1;i<=7;i++)sheet.getColumn(i).width=i===7?24:18;
  }
  const buffer = await book.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export async function downloadCurriculumWorkbook(
  args: CurriculumExportArgs,
): Promise<void> {
  const { downloadBlob } = await import("./academic-files");
  const bytes = await exportCurriculumWorkbook(args);
  const year =
    args.view === "cohort" ? args.cohort : (args.context.year?.year ?? args.cohort);
  const label =
    args.view === "cohort"
      ? "신입생" + args.context.grades.length + "개년"
      : "당해연도";
  const suffix = args.layout === "classic" ? "원본형" : "현대화";
  downloadBlob(
    Uint8Array.from(bytes).buffer as ArrayBuffer,
    year + "학년도_" + label + "_교육과정_" + suffix + ".xlsx",
    xlsxMime,
  );
}
