"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import {
  deleteUserMenuLink,
  reorderUserMenuLinks,
  saveUserMenuLink,
} from "@/app/school-menu-actions";
import { Field, Modal, useModalFormSaved } from "@/components/common";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useToast } from "@/components/ui/work-toast";
import { externalUrl } from "@/lib/external-links";
import {
  isUuid,
  type ResolvedMenuGroup,
  type UserMenuLinkRecord,
} from "@/lib/school-menu";
import "./school-menu-manager.css";

export function PersonalLinkEditorModal({
  open,
  workspaceId,
  groups,
  defaultGroupId,
  editing,
  supported,
  onOpenChange,
}: {
  open: boolean;
  workspaceId: string;
  groups: readonly ResolvedMenuGroup[];
  defaultGroupId: string | null;
  editing: UserMenuLinkRecord | null;
  supported: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!open) return null;
  return (
    <Modal
      open
      title={editing ? "개인 링크 수정" : "개인 링크 추가"}
      description="본인에게만 표시되는 개인 외부 링크입니다."
      onOpenChange={onOpenChange}
    >
      <PersonalLinkEditorForm
        key={editing?.id ?? `new:${defaultGroupId ?? "unplaced"}`}
        workspaceId={workspaceId}
        groups={groups}
        defaultGroupId={editing ? editing.group_id : defaultGroupId}
        editing={editing}
        supported={supported}
        onClose={() => onOpenChange(false)}
      />
    </Modal>
  );
}

function PersonalLinkEditorForm({
  workspaceId,
  groups,
  defaultGroupId,
  editing,
  supported,
  onClose,
}: {
  workspaceId: string;
  groups: readonly ResolvedMenuGroup[];
  defaultGroupId: string | null;
  editing: UserMenuLinkRecord | null;
  supported: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const markSaved = useModalFormSaved();

  const selectableGroups = useMemo(
    () => groups.filter((g) => isUuid(g.id)),
    [groups],
  );
  const initialGroup =
    defaultGroupId && selectableGroups.some((g) => g.id === defaultGroupId)
      ? defaultGroupId
      : "";

  const [label, setLabel] = useState(editing?.label ?? "");
  const [url, setUrl] = useState(editing?.url ?? "");
  const [groupId, setGroupId] = useState(initialGroup);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!supported) {
      setError("개인 링크 기능은 데이터베이스 마이그레이션 적용 후 사용할 수 있습니다.");
      return;
    }
    const cleanLabel = label.trim();
    if (!cleanLabel) {
      setError("링크 이름을 입력해 주세요.");
      return;
    }
    const parsedUrl = externalUrl.safeParse(url);
    if (!parsedUrl.success) {
      setError(
        parsedUrl.error.issues[0]?.message ??
          "http:// 또는 https://로 시작하는 유효한 주소를 입력해 주세요.",
      );
      return;
    }
    setPending(true);
    setError("");
    try {
      const result = await saveUserMenuLink({
        workspaceId,
        id: editing?.id,
        groupId: groupId || null,
        label: cleanLabel,
        url: parsedUrl.data,
      });
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      markSaved();
      toast.success(editing ? "개인 링크를 수정했습니다." : "개인 링크를 추가했습니다.");
      onClose();
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="form-stack" onSubmit={(e) => void handleSubmit(e)}>
      {!supported && (
        <p className="menu-mgr-notice" role="status">
          데이터베이스 마이그레이션 적용 후 개인 링크를 저장할 수 있습니다.
        </p>
      )}
      <Field id="personal-link-label" label="링크 이름">
        <input
          id="personal-link-label"
          value={label}
          onChange={(e) => {
            setLabel(e.target.value);
            setError("");
          }}
          placeholder="예: 수업 자료 폴더, 나이스 업무포털"
          maxLength={80}
          required
          disabled={!supported || pending}
          autoFocus
        />
      </Field>
      <Field id="personal-link-url" label="URL">
        <input
          id="personal-link-url"
          type="url"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError("");
          }}
          placeholder="https://"
          maxLength={2048}
          required
          disabled={!supported || pending}
        />
      </Field>
      <Field id="personal-link-group" label="배치할 상위 메뉴">
        <select
          id="personal-link-group"
          value={groupId}
          onChange={(e) => setGroupId(e.target.value)}
          disabled={!supported || pending}
        >
          {selectableGroups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
          <option value="">미배치</option>
        </select>
      </Field>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="menu-mgr-modal-actions">
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
          취소
        </Button>
        <Button type="submit" disabled={!supported} loading={pending}>
          {editing ? "수정" : "추가"}
        </Button>
      </div>
    </form>
  );
}

export function PersonalLinkManagerModal({
  open,
  workspaceId,
  groups,
  allLinks,
  initialFilter,
  supported,
  onOpenChange,
  onAddLink,
  onEditLink,
}: {
  open: boolean;
  workspaceId: string;
  groups: readonly ResolvedMenuGroup[];
  allLinks: readonly UserMenuLinkRecord[];
  /** Pass groupId, "unplaced", or "all" */
  initialFilter: string;
  supported: boolean;
  onOpenChange: (open: boolean) => void;
  onAddLink: (defaultGroupId: string | null) => void;
  onEditLink: (link: UserMenuLinkRecord) => void;
}) {
  if (!open) return null;
  return (
    <Modal
      open
      title="개인 링크 관리"
      description="현재 학교에서 본인에게만 표시되는 외부 링크를 관리합니다."
      onOpenChange={onOpenChange}
    >
      <PersonalLinkManagerBody
        key={`${workspaceId}:${initialFilter}`}
        workspaceId={workspaceId}
        groups={groups}
        allLinks={allLinks}
        initialFilter={initialFilter}
        supported={supported}
        onAddLink={onAddLink}
        onEditLink={onEditLink}
      />
    </Modal>
  );
}

function PersonalLinkManagerBody({
  workspaceId,
  groups,
  allLinks,
  initialFilter,
  supported,
  onAddLink,
  onEditLink,
}: {
  workspaceId: string;
  groups: readonly ResolvedMenuGroup[];
  allLinks: readonly UserMenuLinkRecord[];
  initialFilter: string;
  supported: boolean;
  onAddLink: (defaultGroupId: string | null) => void;
  onEditLink: (link: UserMenuLinkRecord) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const markSaved = useModalFormSaved();

  const groupIds = useMemo(() => new Set(groups.map((g) => g.id)), [groups]);
  const groupNameMap = useMemo(
    () => new Map(groups.map((g) => [g.id, g.name])),
    [groups],
  );
  const selectableGroups = useMemo(
    () => groups.filter((g) => isUuid(g.id)),
    [groups],
  );

  const [filter, setFilter] = useState(initialFilter);
  const [busyId, setBusyId] = useState<string | null>(null);

  const unplacedCount = useMemo(
    () => allLinks.filter((link) => !link.group_id || !groupIds.has(link.group_id)).length,
    [allLinks, groupIds],
  );

  const visibleLinks = useMemo(() => {
    const filtered = allLinks.filter((link) => {
      const effectiveGroup =
        link.group_id && groupIds.has(link.group_id) ? link.group_id : null;
      if (filter === "all") return true;
      if (filter === "unplaced") return effectiveGroup === null;
      return effectiveGroup === filter;
    });
    return [...filtered].sort(
      (a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id),
    );
  }, [allLinks, filter, groupIds]);

  const canReorder = filter !== "all" && visibleLinks.length > 1;

  async function handleMoveGroup(link: UserMenuLinkRecord, nextGroupId: string) {
    if (!supported || busyId) return;
    setBusyId(link.id);
    try {
      const result = await saveUserMenuLink({
        workspaceId,
        id: link.id,
        groupId: nextGroupId || null,
        label: link.label,
        url: link.url,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      markSaved();
      toast.success("개인 링크 위치를 변경했습니다.");
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleReorder(fromIndex: number, toIndex: number) {
    if (!supported || busyId || filter === "all") return;
    const next = [...visibleLinks];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setBusyId(moved.id);
    try {
      const result = await reorderUserMenuLinks({
        workspaceId,
        groupId: filter === "unplaced" ? null : filter,
        orderedIds: next.map((item) => item.id),
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      markSaved();
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(link: UserMenuLinkRecord) {
    if (!supported || busyId) return;
    const ok = await confirmDialog({
      title: "개인 링크 삭제",
      description: `‘${link.label}’ 개인 링크를 삭제할까요?`,
      confirmLabel: "삭제",
      tone: "destructive",
    });
    if (!ok) return;
    setBusyId(link.id);
    try {
      const result = await deleteUserMenuLink({ workspaceId, id: link.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      markSaved();
      toast.success("개인 링크를 삭제했습니다.");
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  const defaultAddGroup =
    filter !== "all" && filter !== "unplaced" && isUuid(filter)
      ? filter
      : (selectableGroups[0]?.id ?? null);

  return (
    <div className="plink-mgr">
      {!supported && (
        <p className="menu-mgr-notice" role="status">
          데이터베이스 마이그레이션 적용 후 개인 링크를 관리할 수 있습니다.
        </p>
      )}
      {unplacedCount > 0 && filter !== "unplaced" && (
        <p className="plink-mgr-unplaced-note" role="status">
          상위 메뉴가 삭제되어 미배치 상태로 보관된 개인 링크가 {unplacedCount}개 있습니다. 원하는 상위 메뉴로 재배치해 주세요.
        </p>
      )}
      <div className="plink-mgr-top">
        <select
          aria-label="개인 링크 영역 필터"
          className="plink-mgr-filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">전체 ({allLinks.length})</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name} ({g.personalLinks.length})
            </option>
          ))}
          <option value="unplaced">미배치 ({unplacedCount})</option>
        </select>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!supported}
          onClick={() => onAddLink(defaultAddGroup)}
        >
          <Plus aria-hidden="true" />
          링크 추가
        </Button>
      </div>

      {visibleLinks.length === 0 ? (
        <p className="plink-mgr-empty">등록된 개인 링크가 없습니다.</p>
      ) : (
        <ul className="plink-mgr-list">
          {visibleLinks.map((link, index) => {
            const effectiveGroup =
              link.group_id && groupIds.has(link.group_id) ? link.group_id : "";
            const isBusy = busyId === link.id;
            return (
              <li key={link.id} className="plink-mgr-row">
                <div className="menu-mgr-item-info">
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="menu-mgr-item-title"
                  >
                    <span>{link.label}</span>
                    <ExternalLink size={12} className="menu-mgr-ext-icon" aria-hidden="true" />
                  </a>
                  <small className="menu-mgr-item-url">
                    {effectiveGroup ? groupNameMap.get(effectiveGroup) : "미배치"} · {link.url}
                  </small>
                </div>
                <div className="menu-mgr-item-controls">
                  <select
                    aria-label={`${link.label} 배치 영역`}
                    className="menu-mgr-move-select"
                    value={effectiveGroup}
                    disabled={!supported || isBusy}
                    onChange={(e) => void handleMoveGroup(link, e.target.value)}
                  >
                    {selectableGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                    <option value="">미배치</option>
                  </select>
                  {canReorder && (
                    <>
                      <button
                        type="button"
                        className="menu-mgr-icon-btn"
                        aria-label={`${link.label} 위로 이동`}
                        disabled={index === 0 || !supported || isBusy}
                        onClick={() => void handleReorder(index, index - 1)}
                      >
                        <ArrowUp size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="menu-mgr-icon-btn"
                        aria-label={`${link.label} 아래로 이동`}
                        disabled={index === visibleLinks.length - 1 || !supported || isBusy}
                        onClick={() => void handleReorder(index, index + 1)}
                      >
                        <ArrowDown size={14} aria-hidden="true" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="menu-mgr-icon-btn"
                    aria-label={`${link.label} 수정`}
                    disabled={!supported || isBusy}
                    onClick={() => onEditLink(link)}
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="menu-mgr-icon-btn menu-mgr-danger-btn"
                    aria-label={`${link.label} 삭제`}
                    disabled={!supported || isBusy}
                    onClick={() => void handleDelete(link)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
