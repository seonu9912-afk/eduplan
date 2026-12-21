import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { writeFileSync, mkdirSync } from "node:fs";
import {
  emptyTeachingDocument,
  emptyAssessment,
  emptyUnit,
  teachingDocumentSchema,
} from "../../src/lib/teaching";
import {
  defaultReportFormat,
  validFormat,
  emptyEvaluationDetail,
} from "../../src/lib/teaching-format";
import {
  buildTeachingReport,
  minimumRubricPoints,
} from "../../src/lib/teaching-report";
import { submissionReportPolicy, submissionReportFormat, submissionFormatLabel } from "../../src/lib/teaching-submissions";
import { emptySchoolAssessmentPolicy } from "../../src/lib/school-assessment-policy";
import { teachingPrintHtml } from "../../src/lib/teaching-print-html";
import { exportTeachingHwpx } from "../../src/lib/teaching-hwpx";
import type { Context, Row } from "../../src/lib/models";
const context = {
  year: { year: 2026 },
  workspace: { name: "검증중학교" },
  classes: [],
  teaching: {
    classes: [],
    standards: [
      {
        id: "ref",
        code: "[테스트]",
        content: "생각을 <비교> & 표현한다.",
        curriculum_version: "2022 개정",
      },
    ],
  },
} as unknown as Context;
const course = {
  id: "course",
  grade: 1,
  semester: 2,
  subject_name: "국어",
  teacher_name: "테스트 교사",
} as Row<"teaching_courses">;
function fixture() {
  const doc = emptyTeachingDocument(2);
  doc.report = { weekly_hours: 4, format: defaultReportFormat() };
  doc.units = [
    {
      ...emptyUnit(),
      month: "8",
      week: "2",
      day: "31~4",
      title: "긴 단원명 & 토론",
      content: "평가요소\n생각을 비교한다.",
      assessment_method: "자기평가",
      method: "토론",
      alignment: "발표 관찰",
      standard_ids: [],
      lessons: 4,
    },
  ];
  const detail = emptyEvaluationDetail();
  detail.purpose = "자료를 비교하고 표현한다.";
  detail.direction = "과정 중심";
  detail.policy = "학교 평가 방침";
  detail.absence_policy = "별도 기회 제공";
  detail.score_bands = [{ label: "A", description: "90% 이상" }];
  detail.semester_levels = [{ label: "상", description: "내용을 비교한다." }];
  detail.additional = [{ label: "학교별 항목", description: "공유 일정" }];
  doc.evaluations[0].detail = detail;
  doc.evaluations[0].items = [
    {
      ...emptyAssessment(),
      name: "토론 수행평가",
      ratio: 100,
      points: 100,
      detail: {
        lessons: 3,
        unit_content: "토론",
        methods: "토론·토의, 자기평가",
        competencies: "의사소통·협업",
        standard_levels: [
          { label: "[테스트] 상", description: "근거를 논리적으로 제시" },
        ],
      },
      rubric: [
        {
          id: crypto.randomUUID(),
          element: "논리",
          points: 100,
          note: "",
          levels: [
            {
              id: crypto.randomUUID(),
              label: "상",
              description: "충분한 근거\n두 가지 이상",
              points: 100,
            },
            {
              id: crypto.randomUUID(),
              label: "하",
              description: "근거 부족",
              points: 40,
            },
          ],
        },
      ],
    },
  ];
  return doc;
}
describe("school report compatibility and content", () => {
  it("keeps legacy documents valid, accepts all new fields, rejects malformed templates", () => {
    expect(
      teachingDocumentSchema.safeParse(emptyTeachingDocument(2)).success,
    ).toBe(true);
    const doc = fixture();
    expect(teachingDocumentSchema.safeParse(doc).success).toBe(true);
    const f = defaultReportFormat();
    f.lesson_columns[1] = f.lesson_columns[0];
    expect(validFormat(f)).toBe(false);
    doc.report!.format.lesson_columns[0].width = 0;
    expect(teachingDocumentSchema.safeParse(doc).success).toBe(false);
  });
  it("keeps irregular per-element scores paired with their judgments in print and HWPX", async () => {
    const doc = fixture();
    const item = doc.evaluations[0].items[0];
    const patterns = [[40, 35, 25, 10], [30, 20, 15], [20, 17, 14, 10, 5], [10, 5]];
    item.rubric = patterns.map((scores, i) => ({
      id: crypto.randomUUID(), element: `요소${i}`, points: scores[0], note: "",
      levels: scores.map((points, j) => ({
        id: crypto.randomUUID(), label: `단계${j}`, description: `판단${i}-${j}`, points,
      })),
    }));
    expect(minimumRubricPoints(item)).toBe(35);
    const report = buildTeachingReport(context, course, teachingDocumentSchema.parse(doc), "assessment");
    const print = teachingPrintHtml(report);
    const zip = await JSZip.loadAsync(await exportTeachingHwpx(report));
    const xml = await zip.file("Contents/section0.xml")!.async("string");
    const rows = xml.match(/<hp:tr>[\s\S]*?<\/hp:tr>/g) ?? [];
    for (const [i, scores] of patterns.entries()) {
      for (const [j, points] of scores.entries()) {
        const label = `판단${i}-${j}`;
        expect(print).toContain(`>${label}</td><td>${points}</td>`);
        const row = rows.find(row => row.includes(label)) ?? "";
        const values = Array.from(row.matchAll(/<hp:t>([^<]*)<\/hp:t>/g), m => m[1]);
        expect(values.slice(0, 5)).toEqual([`요소${i}`, String(scores[0]), `단계${j}`, label, String(points)]);
      }
    }
  });
  it("computes lowest criterion total only when every level is scored", () => {
    const a = fixture().evaluations[0].items[0];
    expect(minimumRubricPoints(a)).toBe(40);
    a.rubric[0].levels[0].points = null;
    expect(minimumRubricPoints(a)).toBeNull();
    a.rubric = [];
    expect(minimumRubricPoints(a)).toBeNull();
  });
  it("honors school order, headings, hidden columns and optional score-free output", () => {
    const doc = fixture();
    doc.report!.format.lesson_columns.reverse();
    doc.report!.format.lesson_columns.find((c) => c.key === "method")!.enabled =
      false;
    doc.report!.format.sections[0].title = "우리 학교 평가 목적";
    doc.evaluations[0].mode = "descriptive";
    const report = buildTeachingReport(context, course, doc, "both", true),
      json = JSON.stringify(report);
    expect(report.sections.map((s) => s.orientation)).toEqual([
      "landscape",
      "portrait",
    ]);
    expect(json).toContain("우리 학교 평가 목적");
    expect(json).toContain("미저장 초안");
    expect(json).not.toContain("최하점 합계");
    expect(json).not.toContain("100점");
    const table = report.sections[0].blocks.find(
      (b) => b.kind === "table" && b.headers.includes("비고"),
    )!;
    if (table.kind === "table") {
      expect(table.headers[0]).toBe("비고");
      expect(table.headers).not.toContain("수업방법(재구성)");
    }
  });
  it("exports a real multi-section HWPX with editable tables and valid XML/package relationships", async () => {
    const doc = fixture();
    doc.units[0].standard_ids = ["ref"];
    const item = doc.evaluations[0].items[0];
    item.task = "근거를 비교하여 자신의 해석을 제시한다.";
    item.evidence = "발표 및 수정 기록";
    item.stages = [
      {
        id: crypto.randomUUID(),
        title: "프로젝트",
        description: "발표 후 수정",
      },
    ];
    item.rubric[0].stage_id = item.stages[0].id;
    item.rubric[0].evidence = "두 근거의 비교 기록";
    doc.units[0].assessment_links = [
      { assessment_id: item.id, phase: "실시", stage_id: item.stages[0].id },
    ];
    const report = buildTeachingReport(context, course, doc);
    const bytes = await exportTeachingHwpx(report);
    const z = await JSZip.loadAsync(bytes);
    expect(await z.file("mimetype")!.async("string")).toBe(
      "application/hwp+zip",
    );
    expect(new DataView(bytes.buffer).getUint16(8, true)).toBe(0); // First entry is stored, not deflated.
    const parser = new XMLParser({ ignoreAttributes: false });
    for (const name of Object.keys(z.files).filter(
      (n) => n.endsWith(".xml") || n.endsWith(".hpf"),
    )) {
      const xml = await z.file(name)!.async("string");
      expect(XMLValidator.validate(xml), name).toBe(true);
      expect(() => parser.parse(xml)).not.toThrow();
    }
    const lesson = await z.file("Contents/section0.xml")!.async("string"),
      evaluation = await z.file("Contents/section1.xml")!.async("string");
    expect(lesson).toContain('landscape="NARROWLY"');
    expect(evaluation).toContain('landscape="WIDELY"');
    expect(lesson).toContain("&lt;비교&gt; &amp;");
    expect(lesson).toContain("자기평가");
    expect(lesson).toContain("31~4");
    expect(evaluation).toContain("의사소통·협업");
    expect(evaluation).toContain("발표 및 수정 기록");
    expect(evaluation).toContain("두 근거의 비교 기록");
    expect(evaluation).toContain("과제 진행 단계");
    expect(lesson).toContain("토론 수행평가 · 실시 · 프로젝트");
    expect(evaluation).toContain("40점");
    expect(evaluation).toContain("근거를 논리적으로 제시");
    expect(evaluation).not.toContain("undefined");
    const hpf = parser.parse(
      await z.file("Contents/content.hpf")!.async("string"),
    )["opf:package"];
    for (const item of hpf["opf:manifest"]["opf:item"])
      expect(z.file(item["@_href"])).not.toBeNull();
    expect(await z.file("Contents/header.xml")!.async("string")).toContain(
      'secCnt="2"',
    );
    const plain = await z.file("Preview/PrvText.txt")!.async("string");
    expect(plain).toContain("학교별 항목");
    expect(plain).toContain("생각을 <비교> & 표현한다.");
    mkdirSync(".artifacts", { recursive: true });
    writeFileSync(".artifacts/teaching-report-example.hwpx", bytes);
  });
  it("preserves long multi-page tables and every final row", async () => {
    const doc = fixture();
    doc.units = Array.from({ length: 72 }, (_, i) => ({
      ...doc.units[0],
      id: crypto.randomUUID(),
      week: String(i + 1),
      title: `단원 ${i + 1}`,
      content: "긴 학습 내용과 평가 연계 주안점. ".repeat(60),
    }));
    const bytes = await exportTeachingHwpx(
      buildTeachingReport(context, course, doc),
    );
    const zip = await JSZip.loadAsync(bytes);
    const section = await zip.file("Contents/section0.xml")!.async("string");
    expect(section).toContain('rowCnt="73"');
    expect(section).toContain('repeatHeader="1"');
    expect(section).toContain('treatAsChar="1"');
    expect(section).toContain("단원 72");
    expect(section.match(/긴 학습 내용과 평가 연계 주안점/g)).toHaveLength(
      72 * 60,
    );
    writeFileSync(".artifacts/teaching-report-long.hwpx", bytes);
  });
  it("exports each document separately without the other section", () => {
    const doc = fixture();
    expect(
      buildTeachingReport(context, course, doc, "lesson").sections,
    ).toHaveLength(1);
    expect(
      buildTeachingReport(context, course, doc, "assessment").sections[0]
        .orientation,
    ).toBe("portrait");
  });
});

describe("assessment written score reports", () => {
  it("outputs the exact weighted breakdown in the shared report and HWPX", async () => {
    const doc = fixture();
    doc.evaluations[0].items = [
      {...emptyAssessment(), type:"정기시험", name:"1차 정기시험", points:100, ratio:35, written_points:72},
      {...emptyAssessment(), type:"정기시험", name:"2차 정기시험", points:100, ratio:35, written_points:72},
      {...emptyAssessment(), type:"수행평가", name:"수행평가", points:100, ratio:30},
    ];
    expect(teachingDocumentSchema.safeParse(doc).success).toBe(true);
    const report = buildTeachingReport(context, course, doc, "assessment");
    const overview = report.sections[0].blocks.find(b=>b.kind==="table"&&b.headers.includes("1차 정기시험"));
    expect(overview?.kind).toBe("table");
    if(overview?.kind!=="table") throw Error("overview missing");
    expect(overview.rows.find(row=>row[0]==="서·논술형 외 배점")).toEqual(["서·논술형 외 배점","28점","28점","—"]);
    expect(overview.rows.find(row=>row[0]==="서·논술형 학기말 반영비율")).toEqual(["서·논술형 학기말 반영비율","25.2%","25.2%","미입력·확인 필요"]);
    const zip=await JSZip.loadAsync(await exportTeachingHwpx(report));
    const xml=await zip.file("Contents/section0.xml")!.async("string");
    expect(XMLValidator.validate(xml)).toBe(true);
    expect(xml).toContain("25.2%");
    expect(xml).toContain("서·논술형 외 배점");
  });
  it("keeps legacy, explicit zero and invalid scores distinct", () => {
    const doc=fixture();
    const item={...emptyAssessment(),type:"정기시험" as const,name:"시험",points:100,ratio:100};
    doc.evaluations[0].items=[item];
    const report=()=>JSON.stringify(buildTeachingReport(context,course,doc,"assessment"));
    expect(report()).not.toContain("서·논술형 외 배점");
    doc.evaluations[0].items=[{...item,written_points:0}];
    expect(report()).toContain("0점 / 0%");
    doc.evaluations[0].items=[{...item,written_points:120}];
    expect(report()).toContain("미입력·확인 필요");
    expect(report()).not.toContain("-20점");
    doc.evaluations[0].mode="descriptive";
    expect(report()).not.toContain("서·논술형 배점");
  });
});

it("prints minimum and undecided written scores without claiming exact values",()=>{
  const doc=fixture();
  const item={...emptyAssessment(),type:"정기시험" as const,name:"시험",points:100,ratio:40,written_points:40,written_points_mode:"minimum" as const};
  doc.evaluations[0].items=[item];
  const render=()=>JSON.stringify(buildTeachingReport(context,course,doc,"assessment"));
  expect(render()).toContain("40점 이상");
  expect(render()).toContain("60점 이하");
  expect(render()).toContain("16% 이상");
  expect(render()).toContain("24% 이하");
  doc.evaluations[0].items=[{...item,written_points:null,written_points_mode:"undecided"}];
  expect(render()).toContain("미정");
  expect(render()).not.toContain("60점 이하");
});

describe("school policy in current assessment reports",()=>{
  it("combines distinct narratives, deduplicates identical text for display, preserves the source and exports HWPX",async()=>{
    const doc=fixture();
    const original=JSON.stringify(doc);
    const policy={...emptySchoolAssessmentPolicy(),purpose:"공통 목적",policy:"학교 평가 방침",absence_policy:"공통 결시 처리",ai_policy:"공통 AI 유의사항"};
    const report=buildTeachingReport(context,course,doc,"assessment",false,{kind:"ready",version:2,policy});
    const texts=report.sections[0].blocks.flatMap(b=>b.kind==="table"?[]:[b.text]);
    expect(texts).toContain("공통 목적");
    expect(texts).toContain("자료를 비교하고 표현한다.");
    expect(texts.filter(t=>t==="학교 평가 방침")).toHaveLength(1);
    expect(texts).toContain("공통 AI 유의사항");
    expect(texts).toContain("학교 공통 평가 방침 v2");
    expect(JSON.stringify(doc)).toBe(original);
    const zip=await JSZip.loadAsync(await exportTeachingHwpx(report));
    const xml=await zip.file("Contents/section0.xml")!.async("string");
    expect(XMLValidator.validate(xml)).toBe(true);
    expect(xml).toContain("공통 AI 유의사항");
  });
  it("does not inject policy into lesson-only, legacy or historical callers and flags unavailable policy",()=>{
    const doc=fixture();
    const input={kind:"ready" as const,version:1,policy:{...emptySchoolAssessmentPolicy(),purpose:"고유 공통 문구"}};
    expect(JSON.stringify(buildTeachingReport(context,course,doc,"lesson",false,input))).not.toContain("고유 공통 문구");
    expect(JSON.stringify(buildTeachingReport(context,course,doc,"assessment"))).not.toContain("고유 공통 문구");
    expect(JSON.stringify(buildTeachingReport(context,course,doc,"assessment",false,{kind:"error"}))).toContain("공통 평가 방침 확인 불가");
    expect(JSON.stringify(buildTeachingReport(context,course,doc,"assessment",false,{kind:"ready",version:0,policy:null}))).not.toContain("확인 불가");
  });
});

it("renders historical HWPX from the pinned policy independently of the current draft", async()=>{
  const doc=fixture();
  const oldPolicy={...emptySchoolAssessmentPolicy(),policy:"제출 당시 원문"};
  const latest={...oldPolicy,policy:"현재 변경된 원문"};
  const pinned=submissionReportPolicy({scope:"assessment_2",assessment_policy_version:1,assessment_policy_snapshot:oldPolicy});
  const historical=buildTeachingReport(context,course,doc,"assessment",false,pinned);
  const draft=buildTeachingReport(context,course,doc,"assessment",false,{kind:"ready",version:2,policy:latest});
  expect(JSON.stringify(historical)).toContain("제출 당시 원문");
  expect(JSON.stringify(historical)).not.toContain("현재 변경된 원문");
  expect(JSON.stringify(draft)).toContain("현재 변경된 원문");
  const zip=await JSZip.loadAsync(await exportTeachingHwpx(historical));
  const xml=await zip.file("Contents/section0.xml")!.async("string");
  expect(XMLValidator.validate(xml)).toBe(true);
  expect(xml).toContain("제출 당시 원문");
  expect(xml).not.toContain("현재 변경된 원문");
});

describe("school common format in current document outputs",()=>{
  it("uses explicit school titles, orientations, order, widths and visibility without changing course content or format",async()=>{
    const doc=fixture();
    const original=JSON.stringify(doc);
    const f=defaultReportFormat();
    f.name="학교 공통 검증 양식";
    f.lesson_title="공통 수업 계획";
    f.assessment_title="공통 평가 계획";
    f.lesson_orientation="portrait";f.assessment_orientation="landscape";
    f.footer="공통 끝 안내문";
    f.lesson_columns=f.lesson_columns.map(c=>({...c,enabled:c.key==="title"||c.key==="day",label:c.key==="title"?"단원·주제":c.label,width:c.key==="title"?80:20})).reverse();
    f.sections=f.sections.map(s=>({...s,enabled:s.key==="purpose",title:s.key==="purpose"?"공통 목적 항목":s.title}));
    const report=buildTeachingReport(context,course,doc,"both",false,undefined,{kind:"ready",version:1,format:f});
    expect(report.sections.map(s=>s.orientation)).toEqual(["portrait","landscape"]);
    expect(report.sections[0].title).toContain("공통 수업 계획");
    expect(report.sections[1].title).toContain("공통 평가 계획");
    expect(report.sections[0].blocks.find(b=>b.kind==="table"&&b.headers.includes("단원·주제"))).toMatchObject({headers:["단원·주제","일"],widths:[80,20]});
    expect(JSON.stringify(report)).toContain("공통 목적 항목");
    expect(JSON.stringify(report)).not.toContain("학교 평가 방침");
    expect(JSON.stringify(report)).not.toContain("토론 수행평가");
    expect(JSON.stringify(report)).toContain("공통 끝 안내문");
    expect(JSON.stringify(doc)).toBe(original);
    const zip=await JSZip.loadAsync(await exportTeachingHwpx(report));
    const lesson=await zip.file("Contents/section0.xml")!.async("string");
    const assessment=await zip.file("Contents/section1.xml")!.async("string");
    expect(XMLValidator.validate(lesson)).toBe(true);
    expect(XMLValidator.validate(assessment)).toBe(true);
    expect(lesson).toContain("단원·주제");
    expect(lesson).toContain('landscape="WIDELY"');
    expect(assessment).toContain('landscape="NARROWLY"');
    expect(assessment).toContain("공통 목적 항목");
    expect(assessment).not.toContain("토론 수행평가");
  });
  it("uses existing course format for explicit disabled or legacy state and suppresses unverified output",()=>{
    const doc=fixture();doc.report!.format.lesson_title="교과 원본 양식";
    const original=buildTeachingReport(context,course,doc);
    expect(buildTeachingReport(context,course,doc,"both",false,undefined,{kind:"ready",version:0,format:null})).toEqual(original);
    expect(buildTeachingReport(context,course,doc,"both",false,undefined,{kind:"ready",version:2,format:null})).toEqual(original);
    for(const kind of ["loading","error"] as const){
      const blocked=buildTeachingReport(context,course,doc,"both",false,undefined,{kind});
      expect(JSON.stringify(blocked)).toContain("학교 공통 양식 확인 불가");
      expect(JSON.stringify(blocked)).not.toContain("교과 원본 양식");
      expect(JSON.stringify(blocked)).not.toContain("토론 수행평가");
    }
  });
});

describe("submitted teaching format",()=>{
  it("pins actual school, course and default layouts and distinguishes legacy records",()=>{
    const format=defaultReportFormat();
    expect(submissionReportFormat({})).toBeUndefined();
    expect(submissionReportFormat({teaching_format_version:1,teaching_format_source:"school",teaching_format_snapshot:format})).toEqual({kind:"ready",version:1,format});
    expect(submissionReportFormat({teaching_format_version:3,teaching_format_source:"course",teaching_format_snapshot:format})).toEqual({kind:"ready",version:3,format});
    expect(submissionReportFormat({teaching_format_version:0,teaching_format_source:"default",teaching_format_snapshot:format})).toEqual({kind:"ready",version:0,format});
    expect(submissionFormatLabel({teaching_format_version:3,teaching_format_source:"course",teaching_format_snapshot:format})).toContain("해제 v3");
    expect(submissionReportFormat({teaching_format_version:2,teaching_format_source:"school"})).toEqual({kind:"error"});
    expect(submissionReportFormat({teaching_format_version:0,teaching_format_source:"school",teaching_format_snapshot:format})).toEqual({kind:"error"});
  });
  it("renders historical HWPX with the pinned format, not the latest school format or course original",async()=>{
    const doc=fixture();
    const old={...defaultReportFormat(),lesson_title:"제출 당시 교수학습계획",assessment_title:"제출 당시 평가계획",assessment_orientation:"landscape" as const};
    const latest={...old,assessment_title:"현재 학교 평가계획",assessment_orientation:"portrait" as const};
    const historical=buildTeachingReport(context,course,doc,"assessment",false,undefined,submissionReportFormat({teaching_format_version:1,teaching_format_source:"school",teaching_format_snapshot:old}));
    const current=buildTeachingReport(context,course,doc,"assessment",false,undefined,{kind:"ready",version:2,format:latest});
    expect(historical.sections[0].title).toContain(old.assessment_title);
    expect(historical.sections[0].orientation).toBe("landscape");
    expect(current.sections[0].title).toContain(latest.assessment_title);
    expect(JSON.stringify(historical)).not.toContain(latest.assessment_title);
    const zip=await JSZip.loadAsync(await exportTeachingHwpx(historical));
    const xml=await zip.file("Contents/section0.xml")!.async("string");
    expect(XMLValidator.validate(xml)).toBe(true);
    expect(xml).toContain(old.assessment_title);
    expect(xml).not.toContain(latest.assessment_title);
  });
});

it("renders independent response and essay values without inferring choice-type scores",async()=>{
 const doc=fixture();
 doc.evaluations[0].items=[{...emptyAssessment(),type:"정기시험",name:"시험",points:100,ratio:40,response_points:60,written_points:40}];
 const report=buildTeachingReport(context,course,doc,"assessment");
 const overview=report.sections[0].blocks.find(b=>b.kind==="table"&&b.headers.includes("시험"));
 if(overview?.kind!=="table")throw Error("overview missing");
 expect(overview.rows.find(r=>r[0]==="서답형 전체 학기말 반영비율")).toEqual(["서답형 전체 학기말 반영비율","24%"]);
 expect(overview.rows.find(r=>r[0]==="서·논술형 학기말 반영비율")).toEqual(["서·논술형 학기말 반영비율","16%"]);
 expect(JSON.stringify(report)).not.toContain("선택형 배점");
 const zip=await JSZip.loadAsync(await exportTeachingHwpx(report));
 const xml=await zip.file("Contents/section0.xml")!.async("string");
 expect(XMLValidator.validate(xml)).toBe(true);
 expect(xml).toContain("서답형 전체 배점");
});

it("includes school-authored field labels and values in the saved order",()=>{
  const doc=fixture();
  const id1=crypto.randomUUID(),id2=crypto.randomUUID();
  doc.evaluations[0].school_fields=[{id:id2,name:"학교 피드백 계획"},{id:id1,name:"학교 유의사항"}];
  doc.evaluations[0].items[0].school_values={[id1]:"주의사항 표시",[id2]:"피드백 내용 예시"};
  const report=JSON.stringify(buildTeachingReport(context,course,doc,"assessment"));
  expect(report).toContain('["학교 피드백 계획","피드백 내용 예시"],["학교 유의사항","주의사항 표시"]');
});

it("retains weekly hours alongside a custom header with separate curriculum hours", async()=>{
  const report=buildTeachingReport(context,course,fixture(),"both",false,undefined,undefined,[],{
    kind:"ready",fields:[{id:"hours",label:"편성 시수",width:100,value:"68"}],
  });
  const html=teachingPrintHtml(report);
  const zip=await JSZip.loadAsync(await exportTeachingHwpx(report));
  for(const body of [html,await zip.file("Contents/section0.xml")!.async("string")]){
    expect(body).toContain("편성 시수");
    expect(body).toContain("68시간");
    expect(body).toContain("주당 시수 4시간");
  }
});
