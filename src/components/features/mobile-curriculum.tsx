import { Fragment, useState } from "react";
import { ChevronDown } from "lucide-react";
import { curriculumDisplaySections, type CurriculumTableModel } from "@/lib/curriculum-engine";
import { strictPublished, sumPublished, type PublishedRow, type PublishedTerm } from "@/lib/published-curriculum-table";

type Group = { group: string; rows: PublishedRow[] };
type Section = { category: string; groups: Group[] };
type Hours = number | null;
type Comparison = { reference: Hours; difference: Hours };
type OverviewGroup = Comparison & {
  group: string;
  hours: Hours;
  subjects: { id: string; name: string; hours: Hours }[];
};

const amount = (n: Hours) => n === null ? "—" : Number(n.toFixed(2));
const change = (n: Hours) => n !== null && n > 0 ? "+" + amount(n) : amount(n);
const rowHours = (row: PublishedRow) => sumPublished(row.values.map(value => value.actual));

function GroupSummary({ item, compare }: { item: OverviewGroup; compare: boolean }) {
  const [open, setOpen] = useState(false);
  const { subjects, group } = item;
  const expandable = subjects.length > 1;
  const description = !expandable && subjects[0]?.name !== group ? subjects[0]?.name : null;
  return <>
    <tr>
      <th scope="row">
        {expandable
          ? <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
              {group}<ChevronDown size={15} aria-hidden="true" />
            </button>
          : <>{group}{description && <small>{description}</small>}</>}
      </th>
      {compare && <><td>{amount(item.reference)}</td><td>{change(item.difference)}</td></>}
      <td className="oc-mobile-total">{amount(item.hours)}</td>
    </tr>
    {open && expandable && subjects.map(subject =>
      <tr className="oc-subject-breakdown" key={subject.id}>
        <th scope="row" colSpan={compare ? 3 : 1}>{subject.name}</th>
        <td>{amount(subject.hours)}</td>
      </tr>)}
  </>;
}

/** Retain the same reference and variance as the full sheet, including its choice and autonomy rules. */
function CohortOverview({ groups, model, compare, comparison, credits }: {
  groups: Section[];
  model?: CurriculumTableModel;
  compare: boolean;
  comparison: (group: Group) => Comparison;
  credits: boolean;
}) {
  const sections = model
    ? curriculumDisplaySections(model.sections).map(section => ({
        label: section.label,
        hours: section.subtotal.freeTotal,
        items: section.groups.map(g => ({
          group: g.groupName, reference: g.standardHours, difference: g.freeDiff, hours: g.freeTotal,
          subjects: g.rows.map(r => ({ id: r.subject.id, name: r.subject.name, hours: r.freeTotal })),
        })),
      }))
    : groups.map(section => ({
        label: section.category,
        hours: sumPublished(section.groups.flatMap(g => g.rows.map(rowHours))),
        items: section.groups.map(g => ({
          group: g.group, ...comparison(g), hours: sumPublished(g.rows.map(rowHours)),
          subjects: g.rows.map(r => ({ id: r.id, name: r.name, hours: rowHours(r) })),
        })),
      }));
  const columns = compare ? 4 : 2;
  const total = model ? model.grandTotal.freeTotal : sumPublished(sections.map(s => s.hours));
  return <table className="oc-mobile-table oc-overview" aria-label="입학생 교육과정 전체 요약">
    <colgroup><col className="oc-col-name" />{compare && <><col/><col/></>}<col/></colgroup>
    <thead><tr>
      <th scope="col">교과군</th>
      {compare && <><th scope="col">기준</th><th scope="col">증감</th></>}
      <th scope="col">{credits ? "편성 학점" : "편성"}</th>
    </tr></thead>
    {sections.map(section => <tbody key={section.label}>
      {section.items.map((item, i) => <GroupSummary item={item} key={item.group + i} compare={compare} />)}
      {sections.length > 1 && (section.items.length > 1 || section.items[0]?.group !== section.label) &&
        <tr className="oc-mobile-category">
          <th scope="row" colSpan={columns - 1}>{section.label} 소계</th><td>{amount(section.hours)}</td>
        </tr>}
    </tbody>)}
    <tfoot>
      <tr><th scope="row" colSpan={columns - 1}>편성 과목 합계</th><td>{amount(total)}</td></tr>
      {model?.studentTotal && <tr><th scope="row" colSpan={columns - 1}>학생 이수 합계</th><td>{amount(model.studentTotal.freeTotal)}</td></tr>}
    </tfoot>
  </table>;
}

export function MobileCurriculum({ grades, year, cohort, groups, model, compare, comparison, credits, detail, terms,
  studentTotals, limitedCounts, showLimit, choices }: {
  grades: number[];
  year: number;
  cohort?: number;
  groups: Section[];
  model?: CurriculumTableModel;
  compare: boolean;
  comparison: (group: Group) => Comparison;
  credits: boolean;
  detail: boolean;
  terms: PublishedTerm[];
  studentTotals: Hours[];
  limitedCounts: Hours[];
  showLimit: boolean;
  choices: boolean[];
}) {
  const [grade, setGrade] = useState(cohort ? 0 : grades[0] ?? 1);
  const [weekly, setWeekly] = useState(false);
  const byWeek = weekly && detail;
  const selected = terms.map((term, i) => ({...term, i})).filter(t => t.grade === grade);
  const sections = groups.map(section => ({
    ...section,
    groups: section.groups.map(g => ({
      ...g, rows: g.rows.filter(r => selected.some(t => r.values[t.i].actual !== null)),
    })).filter(g => g.rows.length),
  })).filter(section => section.groups.length);
  const complete = selected.length === 2 && selected.every(t => t.plan);
  const totals = selected.map(t => {
    const values = sections.flatMap(section => section.groups.flatMap(g => g.rows.map(r => r.values[t.i])))
      .filter(v => v.actual !== null);
    return byWeek ? strictPublished(values.map(v => v.weekly)) : sumPublished(values.map(v => v.actual));
  });
  function annual(values: Hours[]) {
    const sum = complete ? strictPublished(values) : null;
    return sum === null ? null : byWeek ? sum / 2 : sum;
  }
  const gradeChoices = cohort ? [0, ...grades] : grades;
  return <div className="official-curriculum-mobile no-print" data-grade={grade}>
    <div className="oc-segment oc-grade-segment" role="group" aria-label="조회 학년" data-arrow-axis="horizontal">
      {gradeChoices.map(g => <button key={g} type="button" data-grade={g} aria-pressed={grade === g}
        onClick={() => setGrade(g)}>{g ? g + "학년" : "전체"}</button>)}
    </div>
    {!grade ? <>
      <CohortOverview groups={groups} model={model} compare={compare} comparison={comparison} credits={credits} />
      <p className="oc-mobile-note">학년을 선택하면 학기별 {credits ? "학점" : "시수"}를 볼 수 있습니다.</p>
    </> : <>
      <div className="oc-mobile-tools">
        <span>{cohort ? (cohort + grade - 1) + "학년도" : (year - grade + 1) + "학년도 입학생"}</span>
        {detail && <div className="oc-segment oc-unit-segment" role="group" aria-label="시수 표시 단위" data-arrow-axis="horizontal">
          <button type="button" aria-pressed={!byWeek} onClick={() => setWeekly(false)}>총 시수</button>
          <button type="button" aria-pressed={byWeek} onClick={() => setWeekly(true)}>주당 시수</button>
        </div>}
      </div>
      {!sections.length ? <p className="school-reader-empty">선택한 학년에 공개된 교육과정이 없습니다.</p> : <>
        <table className="oc-mobile-table" aria-label={grade + "학년 공개 교육과정 편성표"}>
          <colgroup><col className="oc-col-name"/><col/><col/><col/></colgroup>
          <thead><tr>
            <th scope="col">교과목</th>
            {selected.map(t => <th scope="col" key={t.i}>{t.semester}학기{!cohort && <small>{t.plan ? t.plan.version + "차" : "미공개"}</small>}</th>)}
            <th scope="col">{byWeek ? "평균" : "합계"}</th>
          </tr></thead>
          {sections.map(section => <tbody key={section.category}>
            {sections.length > 1 && <tr className="oc-mobile-category"><th scope="rowgroup" colSpan={4}>{section.category}</th></tr>}
            {section.groups.map(g => <Fragment key={g.group}>
              {g.group !== section.category && (g.rows.length > 1 || g.group !== g.rows[0].name) &&
                <tr className="oc-group-label"><th scope="row" colSpan={4}>{g.group}</th></tr>}
              {g.rows.map(r => {
                const values = selected.map(t => byWeek ? r.values[t.i].weekly : r.values[t.i].actual);
                const total = annual(values);
                return <tr key={r.id}>
                  <th scope="row">{r.name}</th>
                  {values.map((v, i) => <td key={i}>{v === 0 ? "" : amount(v)}</td>)}
                  <td className="oc-mobile-total">{total === 0 ? "" : amount(total)}</td>
                </tr>;
              })}
            </Fragment>)}
          </tbody>)}
          <tfoot>
            <tr><th scope="row">{byWeek ? "주당 시수" : "편성 과목 합계"}</th>
              {totals.map((v, i) => <td key={i}>{amount(v)}</td>)}<td>{amount(annual(totals))}</td>
            </tr>
            {selected.some(t => choices[t.i]) && !byWeek && <tr><th scope="row">학생 이수 합계</th>
              {selected.map(t => <td key={t.i}>{amount(studentTotals[t.i])}</td>)}<td>{amount(annual(selected.map(t => studentTotals[t.i])))}</td>
            </tr>}
            {showLimit && <tr><th scope="row">제한 적용 이수 과목 수</th>
              {selected.map(t => <td key={t.i} data-over={(limitedCounts[t.i] ?? 0) > 8}>{limitedCounts[t.i] === null ? "—" : limitedCounts[t.i] + " / 8"}</td>)}<td/>
            </tr>}
          </tfoot>
        </table>
        {!complete && <p className="oc-mobile-note">미공개 학기가 있어 연간 합계는 표시하지 않습니다.</p>}
        <p className="oc-mobile-note">‘—’는 자료 없음, 빈칸은 0입니다.{selected.some(t => choices[t.i]) && !byWeek && " 선택 과목에 따라 이수량이 다르면 학생 이수 합계를 표시하지 않습니다."}</p>
      </>}
    </>}
  </div>;
}
