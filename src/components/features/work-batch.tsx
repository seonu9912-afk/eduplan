"use client";

import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DynamicTableEditor } from "@/components/ui/dynamic-table";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useToast } from "@/components/ui/work-toast";
import type { AnnualPlan } from "@/lib/academic";
import {
  fixedSheet,
  type DynamicTable,
  type TableRow,
} from "@/lib/dynamic-table";
import { operationNames } from "@/lib/work-operation-items";
import {
  emptyWorkInput,
  normalizeWorkDate,
  reviewWorkBatch,
  WORK_FIELDS,
  WORK_HEADERS,
  WORK_LIMIT,
  type WorkInput,
} from "@/lib/work-batch";
import "./work-batch.css";

function readCellText(value: unknown): string {
  if (Array.isArray(value)) return String(value[0] ?? "");
  return value == null ? "" : String(value);
}

function workInputsToRows(inputs: readonly WorkInput[]): TableRow[] {
  return inputs.map((item) => ({
    id: crypto.randomUUID(),
    cells: {
      date: item.date,
      department: item.department ? [item.department] : [],
      text: item.text,
      time: item.time,
      location: item.location,
      participants: item.participants,
      kind: item.kind ? [item.kind] : [],
    },
  }));
}

function tableToWorkInputs(table: DynamicTable): WorkInput[] {
  return table.rows.map((row) => ({
    date: normalizeWorkDate(readCellText(row.cells.date)),
    department: readCellText(row.cells.department),
    text: readCellText(row.cells.text),
    time: readCellText(row.cells.time),
    location: readCellText(row.cells.location),
    participants: readCellText(row.cells.participants),
    kind: readCellText(row.cells.kind),
  }));
}

function buildWorkBatchTable(
  plan: AnnualPlan,
  rows: TableRow[],
  departmentChoices?: readonly string[],
): DynamicTable {
  const kindChoices = ["업무", "출장", ...operationNames(plan)];
  const mergedDepartments = [
    ...new Set([...(departmentChoices ?? []), ...plan.departments].filter(Boolean)),
  ];
  return fixedSheet(
    [
      { id: "date", name: WORK_HEADERS[0], width: 112 },
      {
        id: "department",
        name: WORK_HEADERS[1],
        type: "select",
        width: 120,
        options: { choices: mergedDepartments, allowCustom: true },
      },
      { id: "text", name: WORK_HEADERS[2], width: 240 },
      { id: "time", name: WORK_HEADERS[3], width: 92 },
      { id: "location", name: WORK_HEADERS[4], width: 112 },
      { id: "participants", name: WORK_HEADERS[5], width: 132 },
      {
        id: "kind",
        name: WORK_HEADERS[6],
        type: "select",
        width: 108,
        options: { choices: kindChoices, allowCustom: true },
      },
    ],
    rows,
  );
}

export function WorkBatch({
  plan,
  start,
  end,
  date,
  userId,
  departmentChoices,
  onApply,
  onRegister,
  disabled,
  onDraftChange,
  defaultDepartment,
}: {
  defaultDepartment?: string;
  departmentChoices?: readonly string[];
  plan: AnnualPlan;
  start: string;
  end: string;
  date: string;
  userId?: string;
  onRegister?: (rows: AnnualPlan["business"]) => void;
  onApply?: (rows: AnnualPlan["business"]) => void;
  disabled: boolean;
  onDraftChange?: (dirty: boolean) => void;
}) {
  const toast = useToast();
  const mergedDepartments = useMemo(
    () =>
      [...new Set([...plan.departments, ...(departmentChoices ?? [])].filter(Boolean))].slice(
        0,
        20,
      ),
    [departmentChoices, plan.departments],
  );
  const effectivePlan = useMemo(
    () => ({ ...plan, departments: mergedDepartments }),
    [plan, mergedDepartments],
  );
  const [table, setTable] = useState<DynamicTable>(() =>
    buildWorkBatchTable(
      plan,
      workInputsToRows(Array.from({ length: 8 }, emptyWorkInput)),
      mergedDepartments,
    ),
  );
  const [dept, setDept] = useState(defaultDepartment ?? mergedDepartments[0] ?? "");
  const [day, setDay] = useState(date);
  const [busy, setBusy] = useState(false);
  const [ack, setAck] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLElement>(null);

  const inputs = useMemo(() => tableToWorkInputs(table), [table]);
  const review = useMemo(
    () => reviewWorkBatch(inputs, effectivePlan, start, end, dept, day),
    [inputs, effectivePlan, start, end, dept, day],
  );
  const hasInput = useMemo(
    () => inputs.some((row) => Object.values(row).some((v) => v.trim())),
    [inputs],
  );

  function updateTable(next: DynamicTable) {
    if (next.rows.length > WORK_LIMIT) {
      toast.error(`최대 ${WORK_LIMIT}행까지 입력할 수 있습니다.`, {
        key: "work-batch-limit",
      });
      next = { ...next, rows: next.rows.slice(0, WORK_LIMIT) };
    }
    // Strip accidental header row paste on row 0 and normalize pasted dates cleanly
    let rows = next.rows;
    if (
      rows.length > 1 &&
      WORK_FIELDS.every(
        (field, idx) =>
          readCellText(rows[0].cells[field]).trim() === WORK_HEADERS[idx],
      )
    ) {
      rows = rows.slice(1);
    }
    const normalized: DynamicTable = {
      ...next,
      rows: rows.map((row) => {
        const rawDate = readCellText(row.cells.date);
        const normDate = rawDate ? normalizeWorkDate(rawDate) : rawDate;
        if (normDate === rawDate) return row;
        return { ...row, cells: { ...row.cells, date: normDate } };
      }),
    };
    setTable(normalized);
    setAck(false);
    const dirty = tableToWorkInputs(normalized).some((r) =>
      Object.values(r).some((v) => v.trim()),
    );
    onDraftChange?.(dirty);
  }

  function focusErrorRow(rowNumber: number) {
    const idx = Math.max(0, rowNumber - 1);
    const cell = rootRef.current?.querySelector<HTMLElement>(
      `td[data-dt-row="${idx}"][data-dt-column="0"]`,
    );
    if (cell) {
      cell.scrollIntoView({ behavior: "smooth", block: "nearest" });
      cell.focus();
    }
  }

  async function upload(file?: File) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".xlsx") || file.size > 2 * 1024 * 1024) {
      toast.warning("2MB 이하 .xlsx 파일을 선택해 주세요.");
      return;
    }
    if (
      hasInput &&
      !(await confirmDialog({
        title: "현재 입력을 엑셀 내용으로 교체할까요?",
        description: "작성 중인 내용은 새 파일 내용으로 바뀝니다.",
        confirmLabel: "교체",
        tone: "destructive",
      }))
    ) {
      return;
    }
    setBusy(true);
    try {
      const { readWorkExcel } = await import("@/lib/work-batch");
      const loaded = await readWorkExcel(await file.arrayBuffer());
      const padded = [
        ...loaded,
        ...Array.from({ length: Math.max(0, 8 - loaded.length) }, emptyWorkInput),
      ];
      updateTable(buildWorkBatchTable(plan, workInputsToRows(padded), mergedDepartments));
      toast.success(`${loaded.length}행을 불러왔습니다.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "파일을 읽지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  const extraToolbar = (
    <>
      <label className="dt-toolbar-date" title="기본 날짜">
        <span className="sr-only">기본 날짜</span>
        <input
          type="date"
          aria-label="기본 날짜"
          min={start}
          max={end}
          value={day}
          onChange={(e) => {
            setAck(false);
            setDay(e.target.value);
          }}
        />
      </label>
      <select
        aria-label="기본 부서"
        value={dept}
        onChange={(e) => {
          setAck(false);
          setDept(e.target.value);
        }}
      >
        <option value="">기본 부서 선택</option>
        {mergedDepartments.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={async () => {
          if (
            !hasInput ||
            (await confirmDialog({
              title: "입력 내용을 비울까요?",
              description: "현재 입력한 행 내용이 모두 지워집니다.",
              confirmLabel: "비우기",
              tone: "destructive",
            }))
          ) {
            updateTable(
              buildWorkBatchTable(
                plan,
                workInputsToRows(Array.from({ length: 8 }, emptyWorkInput)),
                mergedDepartments,
              ),
            );
          }
        }}
      >
        입력 비우기
      </Button>
      <Button
        variant="outline"
        size="sm"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const { workExcelTemplate } = await import("@/lib/work-batch");
            const { downloadBlob } = await import("@/lib/academic-files");
            downloadBlob(
              await workExcelTemplate(),
              "업무계획_입력양식.xlsx",
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            );
          } catch {
            toast.error("양식을 만들지 못했습니다.");
          } finally {
            setBusy(false);
          }
        }}
      >
        엑셀 양식
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={busy || disabled}
        onClick={() => picker.current?.click()}
      >
        엑셀 업로드
      </Button>
      <input
        ref={picker}
        type="file"
        accept=".xlsx"
        className="sr-only"
        aria-label="업무계획 엑셀 선택"
        onChange={(e) => {
          void upload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <span className="work-batch-total">
        등록 가능 {review.items.length}건 · 최대 {WORK_LIMIT}행
      </span>
      <Button
        size="sm"
        disabled={
          disabled ||
          busy ||
          !review.items.length ||
          !!review.errors.length ||
          (!!review.duplicates.length && !ack)
        }
        onClick={() => {
          if (onRegister) {
            onRegister(review.items);
            return;
          }
          const count = review.items.length;
          updateTable(
            buildWorkBatchTable(
              plan,
              workInputsToRows(Array.from({ length: 8 }, emptyWorkInput)),
              mergedDepartments,
            ),
          );
          onApply?.(
            review.items.map((r) => ({ ...r, id: crypto.randomUUID() })),
          );
          toast.success(`${count}건을 초안에 추가했습니다. 상단 '업무계획 저장' → '확정·공개'로 반영하세요.`);
        }}
      >
        {review.items.length}건 {onRegister ? "일정 등록" : "초안에 추가"}
      </Button>
    </>
  );

  return (
    <section
      ref={rootRef}
      className="panel work-batch no-print"
      aria-label="업무계획 일괄 입력"
    >
      <header className="work-batch-heading">
        <div>
          <h2>여러 일정 한 번에 입력</h2>
          <p>
            빈 날짜·부서는 기본값으로 채웁니다. 엑셀 범위를 복사해 바로 붙여넣을 수 있으며 학사일정은 별도로 관리합니다.
          </p>
        </div>
      </header>

      <DynamicTableEditor
        mode={disabled || busy ? "read" : "write"}
        frameless
        allowRows={!disabled && !busy}
        allowArchive={false}
        allowFormatting={false}
        userId={userId}
        extraToolbar={extraToolbar}
        historyKey={`work-batch-${start}`}
        table={table}
        onChange={updateTable}
      />

      {review.errors.length > 0 && (
        <details className="ep-staffing-review" open>
          <summary>입력 확인 필요 {review.errors.length}건</summary>
          <ul>
            {review.errors.slice(0, 20).map((e, i) => (
              <li key={i} className="ep-staffing-review-row">
                <span>
                  {e.row ? `${e.row}행 · ` : ""}
                  {e.message}
                </span>
                {e.row > 0 && (
                  <button
                    type="button"
                    className="ep-link-btn"
                    onClick={() => focusErrorRow(e.row)}
                  >
                    행 이동
                  </button>
                )}
              </li>
            ))}
            {review.errors.length > 20 && (
              <li>외 {review.errors.length - 20}건</li>
            )}
          </ul>
          <span className="sr-only" role="alert">
            {review.errors[0].row ? `${review.errors[0].row}행 · ` : ""}
            {review.errors[0].message}
          </span>
        </details>
      )}

      {review.duplicates.length > 0 && (
        <label className="work-batch-duplicate">
          <input
            type="checkbox"
            checked={ack}
            onChange={(e) => setAck(e.target.checked)}
          />
          동일 일정 {review.duplicates.length}건({review.duplicates.join(", ")}행)을 제외하고 추가합니다.
        </label>
      )}
    </section>
  );
}
