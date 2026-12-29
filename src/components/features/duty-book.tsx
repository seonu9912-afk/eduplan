"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { DynamicTableEditor } from "@/components/ui/dynamic-table";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { Drawer } from "@/components/ui/drawer";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { dynamicDraftTableSchema } from "@/lib/dynamic-teaching-draft";
import { normalizePresentation } from "@/lib/dynamic-table-presentation";
import type { Context } from "@/lib/models";
import type { StaffAppointment, TeacherDirectory } from "@/lib/staffing";
import {
  type DynamicTable,
  fixedSheet,
  defaultColumnRegistry,
} from "@/lib/dynamic-table";
import { planningDomains } from "@/lib/planning-completion";
import {
  aggregateDutyAssignments,
  buildPeopleChoiceMap,
  classifyDutyPeople,
  computeDepartmentVerticalMerges,
  computeStaffStatusPlan,
  departmentIdFor,
  DUTY_EMPLOYMENT_OPTIONS,
  DUTY_RECHECK_PREFIX,
  DUTY_UNASSIGNED_STATUS_OPTIONS,
  suggestDepartmentHeads,
  type DutyHeadSuggestion,
  type DutyNewPersonPlan,
  type DutyStatusChoice,
  type DutyStatusPlan,
} from "@/lib/duty-confirmation";
import type {
  manageDuties,
  previousStaff,
  saveStaff,
} from "@/app/operations-actions";
import { toast } from "@/lib/toast-store";

function seoulTodayClient(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(
    new Date(),
  );
}

const snapshot = z.object({
  revision: z.number().int(),
  startsOn: z.string().nullable(),
  scheduled: z.string().nullable(),
  identities: z.record(z.string(), z.uuid()),
  positions: z.array(
    z.object({
      sheet: dynamicDraftTableSchema.optional(),
      id: z.uuid(),
      department: z.string(),
      title: z.string(),
      people: z.array(z.uuid()),
      permissions: z.array(z.string()),
    }),
  ),
});

const domainLabels = new Map(
  Object.entries(planningDomains).map(([id, label]) => [label as string, id]),
);

const core = ["department", "people", "subject", "roles", "title", "permissions"];
const persistedCore = new Set(["department", "people", "subject", "roles", "title", "permissions"]);
const registry = new Map(
  [...defaultColumnRegistry].filter(([, type]) => type.editor !== "reference"),
);

function findDutyRoleColumnId(columns: readonly DynamicTable["columns"][number][]): string {
  const existing = columns.find(
    (c) => c.id === "dutyRole" || c.name.trim() === "직책" || c.name.trim() === "업무분장",
  );
  return existing?.id ?? "dutyRole";
}

function resolveRowDepartment(table: DynamicTable, rowId: string): string {
  const row = table.rows.find((r) => r.id === rowId);
  const own = String(row?.cells.department ?? "").trim();
  if (own) return own;
  const merge = (table.presentation?.merges ?? []).find(
    (m) => m.columnId === "department" && m.rowIds.includes(rowId),
  );
  if (!merge) return "";
  const ownerRow = table.rows.find((r) => r.id === merge.rowIds[0]);
  return String(ownerRow?.cells.department ?? "").trim();
}

// Store presentation, user-defined columns, and pending custom (unregistered) names in draft sheet.
function layout(table: DynamicTable, peopleMap: ReadonlyMap<string, string>) {
  let hasPendingPeople = false;
  const rows = table.rows.map((r) => {
    const extraCells = Object.fromEntries(
      Object.entries(r.cells).filter(
        ([id]) => !persistedCore.has(id) && !id.startsWith("__"),
      ),
    );
    const rawPeople = Array.isArray(r.cells.people)
      ? r.cells.people.filter(
          (name): name is string =>
            typeof name === "string" && !peopleMap.has(name),
        )
      : [];
    if (rawPeople.length) {
      hasPendingPeople = true;
      extraCells.__pendingPeople = rawPeople;
    }
    return { id: r.id, cells: extraCells };
  });
  const baseRetired = table.retiredColumns.filter((c) => c.id !== "__pendingPeople");
  const retiredColumns = hasPendingPeople
    ? [
        ...baseRetired,
        {
          id: "__pendingPeople",
          name: "미등록 담당자",
          type: "select" as const,
          width: 120,
          typeVersion: 1,
          options: {
            multiple: true,
            allowCustom: true,
            appearance: { print: false },
          },
        },
      ]
    : baseRetired;
  return normalizePresentation({
    ...table,
    retiredRows: [],
    retiredColumns,
    columns: table.columns.map((c) =>
      persistedCore.has(c.id)
        ? { ...c, options: { appearance: c.options.appearance } }
        : c,
    ),
    rows,
  });
}

function buildSheet(
  data: z.infer<typeof snapshot>,
  people: Map<string, string>,
  includePermissions = true,
) {
  const names = new Map(Array.from(people, ([name, id]) => [id, name]));
  const extra = data.positions[0]?.sheet;
  const existingCustomRoleCol = extra?.columns.find(
    (c) => c.id !== "dutyRole" && (c.name.trim() === "직책" || c.name.trim() === "업무분장"),
  );
  const defaultColumns = [
    {
      id: "department",
      name: "부서",
      width: 130,
      options: {
        allowCustom: true,
        choices: [
          ...new Set(data.positions.map((p) => p.department).filter(Boolean)),
        ],
      },
    },
    ...(existingCustomRoleCol
      ? []
      : [
          {
            id: "dutyRole",
            name: "업무분장",
            width: 100,
            options: {
              allowCustom: true,
              choices: ["부장", "기획", "계원"],
            },
          },
        ]),
    {
      id: "people",
      name: "성명",
      type: "select",
      width: 170,
      options: { multiple: true, allowCustom: true, choices: [...people.keys()] },
    },
    { id: "subject", name: "교과", width: 110 },
    { id: "roles", name: "담임", width: 140 },
    { id: "title", name: "담당 업무", width: 220 },
    ...(includePermissions
      ? [
          {
            id: "permissions",
            name: "업무 권한",
            type: "select",
            width: 160,
            options: { multiple: true, choices: [...domainLabels.keys()] },
          },
        ]
      : []),
  ];

  const initialRows = data.positions.length
    ? data.positions.map(({ id, department, title, people: ids, permissions }) => ({
        id,
        cells: {
          department,
          ...(departmentIdFor(department) ? { __deptId: departmentIdFor(department) } : {}),
          title,
          people: ids.map((key) => names.get(key) ?? "재확인 필요 " + key),
          ...(includePermissions
            ? {
                permissions: permissions.map(
                  (key) => planningDomains[key as keyof typeof planningDomains],
                ),
              }
            : {}),
        },
      }))
    : [{ id: crypto.randomUUID(), cells: {} }];

  const base = fixedSheet(defaultColumns, initialRows);
  const autoDeptMerges = computeDepartmentVerticalMerges(
    data.positions.map((p) => ({ id: p.id, department: p.department })),
  );

  if (!extra) {
    return normalizePresentation({
      ...base,
      presentation: { merges: autoDeptMerges, styles: [] },
    });
  }

  const columns: DynamicTable["columns"] = [];
  for (const column of extra.columns) {
    if (!includePermissions && column.id === "permissions") continue;
    const original = base.columns.find((c) => c.id === column.id);
    columns.push(
      original
        ? {
            ...original,
            options: { ...original.options, appearance: column.options.appearance },
          }
        : column,
    );
  }
  // Insert any newly introduced default columns (e.g. dutyRole, subject) at their canonical positions
  const canonicalOrder = base.columns.map((c) => c.id);
  for (const c of base.columns) {
    if (columns.some((col) => col.id === c.id)) continue;
    const idx = canonicalOrder.indexOf(c.id);
    const prevId = idx > 0 ? canonicalOrder[idx - 1] : null;
    const insertAt = prevId ? columns.findIndex((col) => col.id === prevId) + 1 : 0;
    columns.splice(insertAt > 0 ? insertAt : columns.length, 0, c);
  }

  const values = new Map(extra.rows.map((r) => [r.id, r.cells]));
  const existingMerges = extra.presentation?.merges ?? [];
  const hasSavedDeptMerges = existingMerges.some((m) => m.columnId === "department");
  const presentation = {
    merges: hasSavedDeptMerges ? existingMerges : [...existingMerges, ...autoDeptMerges],
    styles: extra.presentation?.styles ?? [],
  };

  return normalizePresentation({
    ...base,
    columns,
    presentation,
    retiredColumns: extra.retiredColumns.filter((c) => c.id !== "__pendingPeople"),
    rows: base.rows.map((r) => {
      const savedExtra = values.get(r.id) ?? {};
      const pendingPeople = Array.isArray(savedExtra.__pendingPeople)
        ? savedExtra.__pendingPeople.filter(
            (item): item is string => typeof item === "string" && !!item.trim(),
          )
        : [];
      const mergedExtra = Object.fromEntries(
        Object.entries(savedExtra).filter(([key]) => key !== "__pendingPeople"),
      );
      const basePeople = Array.isArray(r.cells.people)
        ? (r.cells.people as string[])
        : [];
      const mergedPeople = pendingPeople.length
        ? [...new Set([...basePeople, ...pendingPeople])]
        : basePeople;
      return {
        ...r,
        cells: { ...mergedExtra, ...r.cells, people: mergedPeople },
      };
    }),
  });
}

function selectionsStrict(value: unknown, choices: Map<string, string>) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw Error("선택값을 확인하세요.");
  return value.map((name) => {
    const id = choices.get(String(name));
    if (!id) throw Error("변경된 업무 권한을 다시 선택하세요.");
    return id;
  });
}

function rawStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item ?? "").trim())
    .filter(Boolean);
}

export function DutyBook({
  context,
  staff,
  directory,
  subjects,
  onDirty,
  manage,
  onSaveStaff,
  onPreviousStaff,
  onStaff,
  onRefresh,
  onOpenDirectory,
}: {
  context: Context;
  directory: TeacherDirectory[];
  manage: typeof manageDuties;
  onSaveStaff: typeof saveStaff;
  onPreviousStaff: typeof previousStaff;
  onStaff: (person: StaffAppointment | null) => void;
  onRefresh: () => void;
  onOpenDirectory: () => void;
  staff: StaffAppointment[];
  subjects: Map<string, string>;
  onDirty: (dirty: boolean) => void;
}) {
  const workspace = context.workspace.id;
  const yearId = context.year?.id ?? "";
  const admin = context.role === "admin";
  const active = directory.filter((p) => p.active);
  const [model, setModel] = useState<{
    revision: number;
    table: DynamicTable;
    people: Map<string, string>;
    scheduled: string | null;
    startsOn: string | null;
  }>();
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState({ error: false, message: "" });
  const [dirty, setDirty] = useState(false);
  const attempted = useRef<DynamicTable | undefined>(undefined);
  const latestTable = useRef<DynamicTable | null>(null);

  // Sequential 2-step confirmation modals (skipped automatically when no changes exist)
  const [newPeopleModal, setNewPeopleModal] = useState<DutyNewPersonPlan[] | null>(null);
  const [statusModal, setStatusModal] = useState<{
    newPeople: DutyNewPersonPlan[];
    plan: DutyStatusPlan;
    headSuggestions: DutyHeadSuggestion[];
  } | null>(null);

  // Import existing data into a new duty book draft
  const [importOpen, setImportOpen] = useState(false);
  const [importYear, setImportYear] = useState("");
  const [importBusy, setImportBusy] = useState(false);

  const open = useEffectEvent(() => {
    void run("open");
  });
  useEffect(() => {
    const id = setTimeout(open, 0);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    setModel((prev) => {
      if (!prev) return prev;
      const nextPeople = buildPeopleChoiceMap(staff, subjects);
      let same = prev.people.size === nextPeople.size;
      if (same) {
        for (const [label, id] of nextPeople) {
          if (prev.people.get(label) !== id) {
            same = false;
            break;
          }
        }
      }
      if (same) return prev;
      const prevById = new Map(Array.from(prev.people, ([label, id]) => [id, label]));
      const nextById = new Map(Array.from(nextPeople, ([label, id]) => [id, label]));
      const rename = new Map<string, string>();
      for (const [id, oldLabel] of prevById) {
        const nextLabel = nextById.get(id);
        if (nextLabel && nextLabel !== oldLabel) rename.set(oldLabel, nextLabel);
      }
      const nextTable: DynamicTable = {
        ...prev.table,
        columns: prev.table.columns.map((c) =>
          c.id === "people"
            ? { ...c, options: { ...c.options, choices: [...nextPeople.keys()] } }
            : c,
        ),
        rows: rename.size
          ? prev.table.rows.map((r) => ({
              ...r,
              cells: {
                ...r.cells,
                people: Array.isArray(r.cells.people)
                  ? r.cells.people.map((entry) =>
                      typeof entry === "string" ? (rename.get(entry) ?? entry) : entry,
                    )
                  : r.cells.people,
              },
            }))
          : prev.table.rows,
      };
      latestTable.current = nextTable;
      return { ...prev, people: nextPeople, table: nextTable };
    });
  }, [staff, subjects]);

  const autoSave = useEffectEvent(() => {
    if (model && attempted.current !== model.table) void run("draft");
  });
  useEffect(() => {
    if (!dirty || busy || newPeopleModal || statusModal) return;
    const timer = window.setTimeout(autoSave, 1500);
    return () => window.clearTimeout(timer);
  }, [dirty, busy, model, newPeopleModal, statusModal]);

  async function run(mode: "open" | "draft" | "cancel") {
    if (busy) return;
    if (mode === "draft") setSaving(true);
    setBusy(true);
    try {
      const people =
        mode === "open"
          ? buildPeopleChoiceMap(staff, subjects)
          : (model?.people ?? buildPeopleChoiceMap(staff, subjects));
      if (
        mode === "cancel" &&
        !(await confirmDialog(
          "예정된 적용을 취소할까요? 최신 작성본은 초안으로 남고 현재 적용 중인 권한은 유지됩니다.",
        ))
      )
        return;
      if (mode === "draft") attempted.current = model?.table;
      const entries =
        model && mode !== "cancel"
          ? model.table.rows.map(({ id, cells }, index) => ({
              ...(index === 0 ? { sheet: layout(model.table, people) } : {}),
              id,
              department: resolveRowDepartment(model.table, id),
              title: String(cells.title ?? "").trim(),
              people: rawStringArray(cells.people)
                .map((label) => people.get(label))
                .filter((id): id is string => Boolean(id)),
              permissions: selectionsStrict(cells.permissions, domainLabels),
            }))
          : null;
      const response = admin
        ? await manage({
            workspaceId: workspace,
            expected: model?.revision ?? 0,
            entries,
            cancelBooking: mode === "cancel",
            applyOn: null,
          })
        : {
            ok: true as const,
            data: {
              revision: 0,
              positions: [],
              identities: {},
              scheduled: null,
              startsOn: null,
            },
          };
      if (!response.ok) throw Error(response.error);
      const data = snapshot.parse(response.data);
      if (data.revision === 0) {
        data.positions = active.map((person) => ({
          id: crypto.randomUUID(),
          department: person.department,
          title: person.duties,
          people: [person.id],
          permissions: [],
        }));
      }
      const current = new Map(
        staff
          .filter((p) => (p.status === "재직" || p.status === "휴직") && p.teacher_id)
          .map((p) => [p.teacher_id, p.id]),
      );
      for (const position of data.positions) {
        position.people = [
          ...new Set(
            position.people.map((id) => current.get(data.identities[id]) ?? id),
          ),
        ];
      }
      if (mode === "draft" && model) {
        setModel((latest) =>
          latest
            ? {
                ...latest,
                revision: data.revision,
                scheduled: data.scheduled,
                startsOn: data.startsOn,
              }
            : latest,
        );
        if (latestTable.current !== model.table) return;
      } else {
        const table = buildSheet(data, people, admin);
        latestTable.current = table;
        setModel({
          revision: data.revision,
          scheduled: data.scheduled,
          startsOn: data.startsOn,
          people,
          table,
        });
      }
      if (mode === "cancel") {
        toast.info("예정된 업무분장 적용을 취소했습니다.");
        onRefresh();
      }
      setDirty(false);
      setNotice({
        error: false,
        message: !admin
          ? "명부 기준 · 조회 전용"
          : data.scheduled
            ? `${data.scheduled} 00:00 적용 예정`
            : data.startsOn
              ? `${data.startsOn} 00:00 적용 확정본`
              : data.revision
                ? "임시 저장됨"
                : "명부 기준 · 확정 전",
      });
      onDirty(false);
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : "저장하지 못했습니다. 입력을 유지합니다.";
      setNotice({ error: true, message: msg });
      toast.error(msg, { key: "duty-book-error" });
    } finally {
      setBusy(false);
      setSaving(false);
      setLoading(false);
    }
  }

  function startConfirmFlow() {
    if (!model || busy) return;
    try {
      const parsedRows = model.table.rows.map((row) => ({
        department: resolveRowDepartment(model.table, row.id),
        title: String(row.cells.title ?? "").trim(),
        rawPeople: rawStringArray(row.cells.people),
      }));
      if (parsedRows.some((row) => !row.title)) {
        throw Error("담당 업무가 없는 행을 채우거나 삭제한 후 확정하세요.");
      }
      const { newOrAmbiguous, unresolvedTokens } = classifyDutyPeople(
        parsedRows,
        staff,
        model.people,
        subjects,
      );
      if (unresolvedTokens.length > 0) {
        throw Error(
          `"${DUTY_RECHECK_PREFIX.trim()}"로 표시된 담당자 ${unresolvedTokens.length}건을 명부 인원으로 다시 선택하거나 제거한 후 확정하세요.`,
        );
      }
      if (newOrAmbiguous.length > 0) {
        setNewPeopleModal(newOrAmbiguous);
        return;
      }
      void advanceToStatusReview([]);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "확정 전 입력을 확인하세요.";
      setNotice({ error: true, message: msg });
      toast.error(msg, { key: "duty-book-error" });
    }
  }

  async function advanceToStatusReview(newPeople: DutyNewPersonPlan[]) {
    if (!model) return;
    const assignedIds = new Set<string>();
    const linkedByLabel = new Map(
      newPeople
        .filter((item) => item.mode === "link" && item.linkId)
        .map((item) => [item.rawLabel, item.linkId]),
    );
    const roleColId = findDutyRoleColumnId(model.table.columns);
    const rowsForHeads: { department: string; dutyRole?: string; peopleIds: string[] }[] = [];
    for (const row of model.table.rows) {
      const rowPeopleIds: string[] = [];
      for (const label of rawStringArray(row.cells.people)) {
        const id = model.people.get(label) ?? linkedByLabel.get(label);
        if (id) {
          assignedIds.add(id);
          rowPeopleIds.push(id);
        }
      }
      rowsForHeads.push({
        department: resolveRowDepartment(model.table, row.id),
        dutyRole: String(row.cells[roleColId] ?? "").trim(),
        peopleIds: rowPeopleIds,
      });
    }
    const statusPlan = computeStaffStatusPlan(assignedIds, staff);
    const headSuggestions = suggestDepartmentHeads(rowsForHeads, staff);
    if (
      statusPlan.unassignedActive.length > 0 ||
      statusPlan.returningOnLeave.length > 0 ||
      headSuggestions.length > 0
    ) {
      setStatusModal({ newPeople, plan: statusPlan, headSuggestions });
      return;
    }
    await finalizeConfirmation(newPeople, statusPlan, headSuggestions);
  }

  async function finalizeConfirmation(
    newPeople: DutyNewPersonPlan[],
    statusPlan: DutyStatusPlan,
    headSuggestions: DutyHeadSuggestion[] = [],
  ) {
    if (!model || busy) return;

    // Pre-validate before any staff mutations to avoid partial updates.
    for (const item of newPeople) {
      if (item.mode === "link" && !item.linkId) {
        const msg = `"${item.displayName}"에 연결할 기존 교직원을 선택해 주세요.`;
        setNotice({ error: true, message: msg });
        toast.error(msg);
        return;
      }
    }
    const blockedReturners = statusPlan.returningOnLeave.filter((r) => !r.reinstate);
    if (blockedReturners.length > 0) {
      const names = blockedReturners.map((r) => r.person.display_name).join(", ");
      const msg = `복직 처리하지 않은 휴직자(${names})가 업무 자리에 배정되어 있습니다. 복직 처리하거나 업무 자리에서 제외한 후 확정하세요.`;
      setNotice({ error: true, message: msg });
      toast.error(msg);
      return;
    }

    const isFutureApply = Boolean(date && date > seoulTodayClient());

    // If an earlier scheduled booking exists, show explicit warning popup before replacing it.
    if (model.scheduled) {
      const replaceConfirmed = await confirmDialog({
        title: "이미 예약된 업무분장이 있습니다",
        description: `${model.scheduled} 00:00 (KST)에 적용 예약된 업무분장이 있습니다. 기존 예약을 취소하고 새 업무분장으로 교체할까요?`,
        confirmLabel: "기존 예약 교체",
        tone: "destructive",
      });
      if (!replaceConfirmed) return;
    }

    const effectiveLabel = date ? `${date} 00:00 (KST)` : "즉시";
    const applyHeadIds = new Set(
      headSuggestions.filter((h) => h.applyHead).map((h) => h.person.id),
    );
    const statusChangeCount =
      statusPlan.unassignedActive.filter((u) => u.nextStatus !== "재직").length +
      statusPlan.returningOnLeave.filter((r) => r.reinstate).length;
    const confirmed = await confirmDialog({
      title: "업무분장을 확정할까요?",
      description: `${effectiveLabel}부터 이 표의 업무 배정과 권한이 적용됩니다. 신규 교직원 ${newPeople.filter((p) => p.mode === "create").length}명 등록, 상태 변경 ${statusChangeCount}건${applyHeadIds.size ? `, 부장 지정 ${applyHeadIds.size}건` : ""}이 함께 반영되며, 별도 부여(인수인계) 권한은 유지됩니다.${isFutureApply ? " 예정일 이전까지는 기존 배정 교원의 명부 부서·업무와 적용 중인 권한을 유지합니다." : ""}`,
      confirmLabel: "확정",
    });
    if (!confirmed) return;

    setBusy(true);
    setNotice({ error: false, message: "" });
    let mutatedStaff = false;
    try {
      // 1) Resolve linked & newly registered staff IDs cleanly before confirming duties.
      const resolvedCustomIds = new Map<string, string>();
      const staffById = new Map(staff.map((person) => [person.id, person]));

      for (const item of newPeople) {
        if (item.mode === "link") {
          resolvedCustomIds.set(item.rawLabel, item.linkId);
          continue;
        }
        const created = await onSaveStaff({
          workspaceId: workspace,
          yearId,
          id: null,
          version: 0,
          staff: {
            display_name: item.displayName,
            user_id: null,
            subject_ids: item.primarySubjectId ? [item.primarySubjectId] : [],
            primary_subject_id: item.primarySubjectId || null,
            department: item.department,
            duties: item.duties,
            homeroom_class_id: null,
            employment: item.employment,
            status: "재직",
            target_hours: 18,
            reduction_hours: 0,
          },
        });
        if (!created.ok) {
          throw Error(`신규 교직원(${item.displayName}) 등록 실패: ${created.error}`);
        }
        mutatedStaff = true;
        const saved = created.data as StaffAppointment;
        resolvedCustomIds.set(item.rawLabel, saved.id);
        staffById.set(saved.id, saved);
      }

      // 2) Apply confirmed status transitions (omitted active staff status changes & returning leave reinstatements).
      for (const item of statusPlan.unassignedActive) {
        if (item.nextStatus === "재직") continue;
        const currentPerson = staffById.get(item.person.id) ?? item.person;
        const result = await onSaveStaff({
          workspaceId: workspace,
          yearId,
          id: currentPerson.id,
          version: currentPerson.version,
          staff: {
            display_name: currentPerson.display_name,
            user_id: currentPerson.user_id,
            subject_ids: currentPerson.subject_ids,
            primary_subject_id: currentPerson.primary_subject_id,
            department: currentPerson.department,
            duties: currentPerson.duties,
            homeroom_class_id: currentPerson.homeroom_class_id,
            is_department_head: currentPerson.is_department_head,
            employment: currentPerson.employment,
            status: item.nextStatus,
            target_hours: currentPerson.target_hours,
            reduction_hours: currentPerson.reduction_hours,
          },
        });
        if (!result.ok) {
          throw Error(
            `${currentPerson.display_name} 상태 변경 실패: ${result.error}`,
          );
        }
        mutatedStaff = true;
        if (result.data) staffById.set(currentPerson.id, result.data as StaffAppointment);
      }

      for (const item of statusPlan.returningOnLeave) {
        if (!item.reinstate) continue;
        const currentPerson = staffById.get(item.person.id) ?? item.person;
        const result = await onSaveStaff({
          workspaceId: workspace,
          yearId,
          id: currentPerson.id,
          version: currentPerson.version,
          staff: {
            display_name: currentPerson.display_name,
            user_id: currentPerson.user_id,
            subject_ids: currentPerson.subject_ids,
            primary_subject_id: currentPerson.primary_subject_id,
            department: currentPerson.department,
            duties: currentPerson.duties,
            homeroom_class_id: currentPerson.homeroom_class_id,
            is_department_head: currentPerson.is_department_head,
            employment: currentPerson.employment,
            status: "재직",
            target_hours: currentPerson.target_hours,
            reduction_hours: currentPerson.reduction_hours,
          },
        });
        if (!result.ok) {
          throw Error(
            `${currentPerson.display_name} 복직 반영 실패: ${result.error}`,
          );
        }
        mutatedStaff = true;
        if (result.data) staffById.set(currentPerson.id, result.data as StaffAppointment);
      }

      // 3) Resolve final validated row assignments before syncing roster & confirming duties.
      const resolvedRows = model.table.rows.map(({ id, cells }) => {
        const peopleIds = [
          ...new Set(
            rawStringArray(cells.people).map((label) => {
              const resolved =
                model.people.get(label) ?? resolvedCustomIds.get(label);
              if (!resolved) {
                throw Error(`"${label}" 담당자를 명부와 연결하지 못했습니다.`);
              }
              return resolved;
            }),
          ),
        ];
        return {
          id,
          department: resolveRowDepartment(model.table, id),
          title: String(cells.title ?? "").trim(),
          peopleIds,
          permissions: selectionsStrict(cells.permissions, domainLabels),
        };
      });

      // Sync confirmed department, concurrent duties, and explicit head suggestions back to active staff on immediate apply.
      if (!isFutureApply) {
        const aggregated = aggregateDutyAssignments(resolvedRows);
        const staffToSync = new Set([...aggregated.keys(), ...applyHeadIds]);
        for (const staffId of staffToSync) {
          const person = staffById.get(staffId);
          if (!person || person.status !== "재직") continue;
          const nextRole = aggregated.get(staffId);
          const nextDepartment = nextRole?.department || person.department;
          const nextDuties = nextRole?.duties || person.duties;
          const nextIsHead = applyHeadIds.has(staffId) ? true : person.is_department_head;
          if (
            person.department === nextDepartment &&
            person.duties === nextDuties &&
            person.is_department_head === nextIsHead
          ) {
            continue;
          }
          const synced = await onSaveStaff({
            workspaceId: workspace,
            yearId,
            id: person.id,
            version: person.version,
            staff: {
              display_name: person.display_name,
              user_id: person.user_id,
              subject_ids: person.subject_ids,
              primary_subject_id: person.primary_subject_id,
              department: nextDepartment,
              duties: nextDuties,
              homeroom_class_id: person.homeroom_class_id,
              is_department_head: nextIsHead,
              employment: person.employment,
              status: person.status,
              target_hours: person.target_hours,
              reduction_hours: person.reduction_hours,
            },
          });
          if (!synced.ok) {
            throw Error(
              `${person.display_name} 부서·담당 업무 명부 반영 실패: ${synced.error}`,
            );
          }
          mutatedStaff = true;
          if (synced.data) staffById.set(person.id, synced.data as StaffAppointment);
        }
      }

      const nextPeopleMap = buildPeopleChoiceMap([...staffById.values()], subjects);
      const canonicalById = new Map(
        Array.from(nextPeopleMap, ([label, id]) => [id, label]),
      );
      // Rewrite custom typed names to canonical labels so layout() clears __pendingPeople cleanly.
      const cleanedTable: DynamicTable = {
        ...model.table,
        rows: model.table.rows.map((row, idx) => ({
          ...row,
          cells: {
            ...row.cells,
            people: resolvedRows[idx].peopleIds
              .map((id) => canonicalById.get(id))
              .filter((label): label is string => Boolean(label)),
          },
        })),
      };

      let expectedRevision = model.revision;

      // 4) If replacing an existing scheduled booking, cancel it first to advance revision cleanly.
      if (model.scheduled) {
        const cancelled = await manage({
          workspaceId: workspace,
          expected: expectedRevision,
          entries: null,
          cancelBooking: true,
          applyOn: null,
        });
        if (!cancelled.ok) throw Error(cancelled.error);
        const cancelData = snapshot.parse(cancelled.data);
        expectedRevision = cancelData.revision;
      }

      // 5) Persist confirmed duty revision with canonical sheet layout.
      const entries = resolvedRows.map((row, index) => ({
        ...(index === 0 ? { sheet: layout(cleanedTable, nextPeopleMap) } : {}),
        id: row.id,
        department: row.department,
        title: row.title,
        people: row.peopleIds,
        permissions: row.permissions,
      }));

      const response = await manage({
        workspaceId: workspace,
        expected: expectedRevision,
        entries,
        cancelBooking: false,
        applyOn: date || "today",
      });
      if (!response.ok) throw Error(response.error);
      const data = snapshot.parse(response.data);
      const table = buildSheet(data, nextPeopleMap, admin);
      latestTable.current = table;
      setModel({
        revision: data.revision,
        scheduled: data.scheduled,
        startsOn: data.startsOn,
        people: nextPeopleMap,
        table,
      });
      setNewPeopleModal(null);
      setStatusModal(null);
      setDirty(false);
      onDirty(false);
      toast.success(
        date
          ? `${date} 00:00 적용 업무분장을 예약 확정했습니다.`
          : "업무분장과 명부·권한을 확정했습니다.",
      );
      setNotice({
        error: false,
        message: data.scheduled
          ? `${data.scheduled} 00:00 적용 예정`
          : `${data.startsOn ?? "즉시"} 00:00 적용 확정본`,
      });
      onRefresh();
    } catch (error) {
      if (mutatedStaff) onRefresh();
      const msg =
        error instanceof Error
          ? error.message
          : "확정하지 못했습니다. 초안은 유지됩니다.";
      setNotice({ error: true, message: msg });
      toast.error(msg, { key: "duty-book-error" });
    } finally {
      setBusy(false);
    }
  }

  async function importPositions(source: "current-roster" | "previous-year") {
    if (!model || importBusy) return;
    const hasExistingContent =
      dirty ||
      model.table.rows.some(
        (r) =>
          String(r.cells.department ?? "").trim() ||
          String(r.cells.title ?? "").trim() ||
          rawStringArray(r.cells.people).length > 0,
      );
    if (
      hasExistingContent &&
      !(await confirmDialog({
        title: "현재 초안을 가져온 자료로 바꿀까요?",
        description:
          "작성 중인 업무분장 초안이 선택한 자료로 교체됩니다. 확정 전까지는 현재 적용 중인 업무분장이 유지됩니다.",
        confirmLabel: "초안 교체",
        tone: "destructive",
      }))
    ) {
      return;
    }
    setImportBusy(true);
    try {
      let importedRows: {
        id: string;
        department: string;
        title: string;
        people: string[];
        permissions: string[];
      }[] = [];
      if (source === "current-roster") {
        importedRows = active.map((person) => ({
          id: crypto.randomUUID(),
          department: person.department,
          title: person.duties,
          people: [person.id],
          permissions: [],
        }));
      } else {
        if (!importYear) throw Error("가져올 이전 학년도를 선택해 주세요.");
        const res = await onPreviousStaff({
          workspaceId: workspace,
          yearId: importYear,
        });
        if (!res.ok) throw Error(res.error);
        const byTeacherId = new Map(
          staff
            .filter((p) => p.status === "재직" && p.teacher_id)
            .map((p) => [p.teacher_id, p.id]),
        );
        importedRows = res.data.map((prev) => ({
          id: crypto.randomUUID(),
          department: prev.department,
          title: prev.duties,
          people: prev.teacher_id && byTeacherId.has(prev.teacher_id)
            ? [byTeacherId.get(prev.teacher_id)!]
            : [],
          permissions: [],
        }));
      }
      if (!importedRows.length) {
        throw Error("가져올 업무 자료가 없습니다.");
      }
      const nextTable = buildSheet(
        {
          revision: model.revision,
          startsOn: model.startsOn,
          scheduled: model.scheduled,
          identities: {},
          positions: importedRows,
        },
        model.people,
        admin,
      );
      latestTable.current = nextTable;
      setModel({ ...model, table: nextTable });
      setDirty(true);
      onDirty(true);
      setImportOpen(false);
      toast.success(
        `업무 자리 ${importedRows.length}건을 초안으로 가져왔습니다. 확인 후 확정해 주세요.`,
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "기존 자료를 가져오지 못했습니다.",
      );
    } finally {
      setImportBusy(false);
    }
  }

  const subjectSummary = (value: unknown) => {
    if (!Array.isArray(value)) return "";
    const parts: string[] = [];
    for (const label of value) {
      const id = model?.people.get(String(label));
      const person = id ? staff.find((p) => p.id === id) : undefined;
      if (!person) continue;
      const primary = person.primary_subject_id
        ? subjects.get(person.primary_subject_id)
        : undefined;
      const all = person.subject_ids
        .map((sid) => subjects.get(sid))
        .filter((name): name is string => Boolean(name));
      const text = primary
        ? all.length > 1
          ? `${primary} 외 ${all.length - 1}`
          : primary
        : all.join(", ");
      if (text) {
        parts.push(value.length > 1 ? `${person.display_name} ${text}` : text);
      }
    }
    return parts.join(", ");
  };

  const roles = (value: unknown) => {
    if (!Array.isArray(value)) return [];
    return value.flatMap((label) => {
      const id = model?.people.get(String(label));
      const person = id ? staff.find((p) => p.id === id) : undefined;
      if (!person) return [];
      const cls = context.classes.find((c) => c.id === person.homeroom_class_id);
      const labelText = [
        cls
          ? `${cls.grade}-${cls.class_number}`
          : person.homeroom_class_id
            ? "학급 확인"
            : "",
        person.is_department_head ? "부장" : "",
      ]
        .filter(Boolean)
        .join(" · ");
      return [
        {
          id: person.id,
          text:
            (value.length > 1 ? `${person.display_name} ` : "") +
            (labelText || "비담임"),
        },
      ];
    });
  };

  const priorYears = context.years.filter(
    (y) => y.id !== yearId && (!context.year || y.year < context.year.year),
  );

  const ribbonActions = (
    <>
      <Button variant="outline" size="sm" onClick={onOpenDirectory}>
        교직원 명부 보기
      </Button>
      {admin && model && (
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => {
            setImportYear(priorYears[0]?.id ?? "");
            setImportOpen(true);
          }}
        >
          기존 자료 가져오기
        </Button>
      )}
      <Button variant="outline" size="sm" onClick={() => window.print()}>
        인쇄
      </Button>
      {admin && model && (
        <>
          <label className="dt-toolbar-date" title="적용일 (KST 00:00 · 비우면 즉시)">
            <span className="sr-only">적용일 (KST 00:00 · 비우면 즉시)</span>
            <input
              type="date"
              aria-label="적용일 (KST 00:00 · 비우면 즉시)"
              value={date}
              disabled={busy}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          {model.scheduled && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy || dirty}
              onClick={() => void run("cancel")}
            >
              {model.scheduled} 예약 취소
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void run("draft")}
          >
            임시 저장
          </Button>
          <Button size="sm" disabled={busy} onClick={startConfirmFlow}>
            업무분장 확정
          </Button>
        </>
      )}
    </>
  );

  return (
    <section className="staff-duty-sheet" aria-label="업무분장표">
      <PageToolbar className="no-print">
        <ToolbarGroup>
          <h2 className="ep-page-toolbar-title">업무분장표</h2>
          <span className="muted-small" role="status">
            {loading
              ? "불러오는 중…"
              : saving
                ? "저장 중…"
                : !notice.error && notice.message}
          </span>
        </ToolbarGroup>
      </PageToolbar>
      {notice.error && (
        <span className="sr-only" role="alert">
          {notice.message}
        </span>
      )}
      {!model ? (
        !loading && (
          <Button disabled={busy} onClick={() => void run("open")}>
            다시 불러오기
          </Button>
        )
      ) : (
        <DynamicTableEditor
          mode={admin && (!busy || saving) ? "write" : "read"}
          frameless
          allowRows
          userId={context.userId}
          extraToolbar={ribbonActions}
          registry={registry}
          protectedColumns={core}
          allowColumnSettings
          allowArchive={false}
          calculated={{
            subject: (r) => subjectSummary(r.cells.people),
            roles: (r) =>
              roles(r.cells.people)
                .map((item) => item.text)
                .join(", "),
          }}
          renderDisplay={({ column, row }) =>
            column.id === "roles"
              ? roles(row.cells.people).map((item) => {
                  const person = staff.find((p) => p.id === item.id);
                  return admin && person ? (
                    <button
                      type="button"
                      key={item.id}
                      className="op-linked"
                      aria-label={`${person.display_name} 담임·부장 수정`}
                      onClick={() => onStaff(person)}
                    >
                      {item.text}
                    </button>
                  ) : (
                    <span key={item.id}>{item.text} </span>
                  );
                })
              : undefined
          }
          onDeleteRows={async (rows, remove) => {
            if (
              !(await confirmDialog(
                `선택한 업무 자리 ${rows.length}개를 삭제할까요? 교직원 명부와 현재 적용 중인 권한은 유지됩니다.`,
              ))
            )
              return;
            if (latestTable.current === model.table) remove();
          }}
          historyKey={workspace}
          table={model.table}
          onChange={change}
        />
      )}

      {/* Step 1 Drawer: Batch New Staff Registration & Ambiguous/Homonym Linking */}
      <Drawer
        open={Boolean(newPeopleModal)}
        onOpenChange={(open) => {
          if (!open && !busy) setNewPeopleModal(null);
        }}
        size="lg"
        title="1단계 · 신규 교직원 등록 및 연결 확인"
        description="명부에 없거나 기존 인물과의 연결 확인이 필요한 인원을 한 번에 확인합니다. 취소 시 초안은 유지되며 명부·권한은 변경되지 않습니다."
        footer={
          newPeopleModal ? (
            <>
              <Button variant="ghost" onClick={() => setNewPeopleModal(null)}>
                취소 (초안 유지)
              </Button>
              <Button
                onClick={() => {
                  const missingLink = newPeopleModal.find(
                    (item) => item.mode === "link" && !item.linkId,
                  );
                  if (missingLink) {
                    toast.error(
                      `"${missingLink.displayName}"에 연결할 기존 교직원을 선택해 주세요.`,
                    );
                    return;
                  }
                  const snapshotList = newPeopleModal;
                  setNewPeopleModal(null);
                  void advanceToStatusReview(snapshotList);
                }}
              >
                다음 단계
              </Button>
            </>
          ) : undefined
        }
      >
        {newPeopleModal && (
          <div className="form-stack">
            {newPeopleModal.map((item, idx) => (
              <div
                key={item.rawLabel}
                className="panel"
                style={{ padding: "12px", display: "grid", gap: "8px" }}
              >
                <div className="heading-actions" style={{ justifyContent: "space-between" }}>
                  <strong>
                    {item.displayName}
                    {item.candidates.length > 0 && (
                      <span className="muted-small">
                        {" "}
                        · 동명 기존 교직원 {item.candidates.length}명 발견
                      </span>
                    )}
                  </strong>
                  {item.candidates.length > 0 && (
                    <div className="heading-actions">
                      <label className="ep-choice-field">
                        <input
                          type="radio"
                          name={`duty-person-mode-${idx}`}
                          checked={item.mode === "link"}
                          onChange={() =>
                            setNewPeopleModal((prev) =>
                              prev?.map((entry, i) =>
                                i === idx
                                  ? {
                                      ...entry,
                                      mode: "link",
                                      linkId: entry.linkId || entry.candidates[0]?.id || "",
                                    }
                                  : entry,
                              ) ?? null,
                            )
                          }
                        />
                        기존 교직원 연결
                      </label>
                      <label className="ep-choice-field">
                        <input
                          type="radio"
                          name={`duty-person-mode-${idx}`}
                          checked={item.mode === "create"}
                          onChange={() =>
                            setNewPeopleModal((prev) =>
                              prev?.map((entry, i) =>
                                i === idx ? { ...entry, mode: "create" } : entry,
                              ) ?? null,
                            )
                          }
                        />
                        신규 등록
                      </label>
                    </div>
                  )}
                </div>

                {item.mode === "link" && item.candidates.length > 0 ? (
                  <label>
                    연결할 기존 교직원
                    <select
                      value={item.linkId}
                      onChange={(e) =>
                        setNewPeopleModal((prev) =>
                          prev?.map((entry, i) =>
                            i === idx ? { ...entry, linkId: e.target.value } : entry,
                          ) ?? null,
                        )
                      }
                    >
                      <option value="">선택하세요</option>
                      {item.candidates.map((cand) => (
                        <option key={cand.id} value={cand.id}>
                          {cand.displayName} ({cand.subjectName} · {cand.department || "부서 미지정"} · {cand.status})
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div className="form-two">
                    <label>
                      임용·고용 형태
                      <select
                        value={item.employment}
                        onChange={(e) =>
                          setNewPeopleModal((prev) =>
                            prev?.map((entry, i) =>
                              i === idx
                                ? {
                                    ...entry,
                                    employment: e.target.value as StaffAppointment["employment"],
                                  }
                                : entry,
                            ) ?? null,
                          )
                        }
                      >
                        {DUTY_EMPLOYMENT_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      주교과
                      <select
                        value={item.primarySubjectId}
                        onChange={(e) =>
                          setNewPeopleModal((prev) =>
                            prev?.map((entry, i) =>
                              i === idx
                                ? { ...entry, primarySubjectId: e.target.value }
                                : entry,
                            ) ?? null,
                          )
                        }
                      >
                        <option value="">교과 미지정</option>
                        {context.subjects.map((sub) => (
                          <option key={sub.id} value={sub.id}>
                            {sub.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label style={{ gridColumn: "1 / -1" }}>
                      직무·업무
                      <input
                        type="text"
                        value={item.duties}
                        onChange={(e) =>
                          setNewPeopleModal((prev) =>
                            prev?.map((entry, i) =>
                              i === idx ? { ...entry, duties: e.target.value } : entry,
                            ) ?? null,
                          )
                        }
                      />
                    </label>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Drawer>

      {/* Step 2 Drawer: Existing Staff Status & Reinstatement Check */}
      <Drawer
        open={Boolean(statusModal)}
        onOpenChange={(open) => {
          if (!open && !busy) setStatusModal(null);
        }}
        size="lg"
        title="2단계 · 기존 교직원 상태 확인"
        description="업무분장에서 제외된 기존 근무자와 다시 배정된 휴직자의 상태를 확인합니다. 누락만으로 자동 전출 처리되지 않습니다."
        footer={
          statusModal ? (
            <>
              <Button variant="ghost" onClick={() => setStatusModal(null)}>
                취소 (초안 유지)
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  const snapshotState = statusModal;
                  void finalizeConfirmation(
                    snapshotState.newPeople,
                    snapshotState.plan,
                    snapshotState.headSuggestions,
                  );
                }}
              >
                확정 진행
              </Button>
            </>
          ) : undefined
        }
      >
        {statusModal && (
          <div className="form-stack">
            {date && date > seoulTodayClient() && (
              <p role="status" className="info-box">
                예정 적용({date} 00:00)을 선택했습니다. 미배정 기존 교원의 휴직·전출·퇴직·계약 종료 변경은 명부 상태에 즉시 반영되어 현재 권한이 회수될 수 있으므로, 지정일까지 권한을 유지하려면 &lsquo;근무(미배정) 유지&rsquo;로 두세요.
              </p>
            )}
            {statusModal.plan.unassignedActive.length > 0 && (
              <div className="form-stack">
                <h3>미배정 기존 근무자 ({statusModal.plan.unassignedActive.length}명)</h3>
                {statusModal.plan.unassignedActive.map((entry, idx) => (
                  <div
                    key={entry.person.id}
                    className="heading-actions"
                    style={{ justifyContent: "space-between", paddingBlock: "4px" }}
                  >
                    <span>
                      <strong>{entry.person.display_name}</strong>{" "}
                      <small className="muted-small">
                        ({subjects.get(entry.person.primary_subject_id ?? "") ?? "교과 미지정"} · {entry.person.department || "부서 미지정"})
                      </small>
                    </span>
                    <select
                      aria-label={`${entry.person.display_name} 근무 상태`}
                      value={entry.nextStatus}
                      onChange={(e) =>
                        setStatusModal((prev) =>
                          prev
                            ? {
                                ...prev,
                                plan: {
                                  ...prev.plan,
                                  unassignedActive: prev.plan.unassignedActive.map(
                                    (row, i) =>
                                      i === idx
                                        ? {
                                            ...row,
                                            nextStatus: e.target.value as DutyStatusChoice,
                                          }
                                        : row,
                                  ),
                                },
                              }
                            : null,
                        )
                      }
                    >
                      {DUTY_UNASSIGNED_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}

            {statusModal.plan.returningOnLeave.length > 0 && (
              <div className="form-stack">
                <h3>재배정된 기존 휴직자 복직 확인 ({statusModal.plan.returningOnLeave.length}명)</h3>
                {statusModal.plan.returningOnLeave.map((entry, idx) => (
                  <label
                    key={entry.person.id}
                    className="ep-choice-field"
                    style={{ justifyContent: "space-between", paddingBlock: "4px" }}
                  >
                    <span>
                      <strong>{entry.person.display_name}</strong>{" "}
                      <small className="muted-small">기존 상태: 휴직</small>
                    </span>
                    <span className="ep-choice-field">
                      <input
                        type="checkbox"
                        checked={entry.reinstate}
                        onChange={(e) =>
                          setStatusModal((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  plan: {
                                    ...prev.plan,
                                    returningOnLeave: prev.plan.returningOnLeave.map(
                                      (row, i) =>
                                        i === idx
                                          ? { ...row, reinstate: e.target.checked }
                                          : row,
                                    ),
                                  },
                                }
                              : null,
                          )
                        }
                      />
                      복직 처리 (근무 상태로 변경)
                    </span>
                  </label>
                ))}
              </div>
            )}

            {statusModal.headSuggestions.length > 0 && (
              <div className="form-stack">
                <h3>부장 지정 제안 ({statusModal.headSuggestions.length}명)</h3>
                <p className="muted-small">
                  업무분장 칸에 &lsquo;부장&rsquo;이 입력된 교원입니다. 선택한 교원만 명부의 부장 여부에 반영되며 별도 업무 권한은 자동 부여되지 않습니다.
                </p>
                {statusModal.headSuggestions.map((entry, idx) => (
                  <label
                    key={entry.person.id}
                    className="ep-choice-field"
                    style={{ justifyContent: "space-between", paddingBlock: "4px" }}
                  >
                    <span>
                      <strong>{entry.person.display_name}</strong>{" "}
                      <small className="muted-small">
                        ({entry.department || "부서 미지정"} · 현재 비부장)
                      </small>
                    </span>
                    <span className="ep-choice-field">
                      <input
                        type="checkbox"
                        checked={entry.applyHead}
                        onChange={(e) =>
                          setStatusModal((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  headSuggestions: prev.headSuggestions.map(
                                    (row, i) =>
                                      i === idx
                                        ? { ...row, applyHead: e.target.checked }
                                        : row,
                                  ),
                                }
                              : null,
                          )
                        }
                      />
                      부장으로 지정
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Import Existing Data Drawer (for new duty book drafting) */}
      <Drawer
        open={importOpen}
        onOpenChange={(open) => {
          if (!importBusy) setImportOpen(open);
        }}
        size="md"
        title="기존 자료에서 업무 자리 가져오기"
        description="새 업무분장 초안을 작성할 때 현재 명부 또는 이전 학년도 명부의 부서·업무 구성을 가져옵니다."
      >
        <div className="form-stack">
          <div className="panel" style={{ padding: "12px", display: "grid", gap: "8px" }}>
            <strong>현재 명부 기준으로 다시 채우기</strong>
            <p className="muted-small">
              현재 학년도 활성 교직원 {active.length}명의 부서·담당 업무를 기준으로 초안을 채웁니다.
            </p>
            <Button
              variant="outline"
              disabled={importBusy || !active.length}
              onClick={() => void importPositions("current-roster")}
            >
              현재 명부 가져오기
            </Button>
          </div>
          {priorYears.length > 0 && (
            <div className="panel" style={{ padding: "12px", display: "grid", gap: "8px" }}>
              <strong>이전 학년도 업무 자리 가져오기</strong>
              <p className="muted-small">
                인사 발령 전에도 담당자 없는 업무 자리부터 작성할 수 있습니다. 현재 학년도에도 재직 중인 교직원은 자동으로 연결됩니다.
              </p>
              <label>
                가져올 학년도
                <select
                  value={importYear}
                  onChange={(e) => setImportYear(e.target.value)}
                >
                  {priorYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.year}학년도
                    </option>
                  ))}
                </select>
              </label>
              <Button
                disabled={importBusy || !importYear}
                onClick={() => void importPositions("previous-year")}
              >
                이전 학년도 자료 가져오기
              </Button>
            </div>
          )}
        </div>
      </Drawer>
    </section>
  );

  function change(table: DynamicTable) {
    if (!model) return;
    const synced: DynamicTable = {
      ...table,
      rows: table.rows.map((row) => {
        const deptId = departmentIdFor(resolveRowDepartment(table, row.id));
        if (deptId === (row.cells.__deptId ?? null)) return row;
        const nextCells = { ...row.cells };
        if (deptId) nextCells.__deptId = deptId;
        else delete nextCells.__deptId;
        return { ...row, cells: nextCells };
      }),
    };
    latestTable.current = synced;
    setModel({ ...model, table: synced });
    setDirty(true);
    onDirty(true);
    setNotice({ error: false, message: "저장 예정" });
  }
}
