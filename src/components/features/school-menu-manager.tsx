"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ExternalLink,
  GripVertical,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import { resetSchoolMenuConfig, saveSchoolMenuConfig } from "@/app/school-menu-actions";
import { Field, Modal, useModalFormSaved } from "@/components/common";
import { ReaderMoreMenu } from "@/components/features/reader-controls";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useToast } from "@/components/ui/work-toast";
import { useEditGuard } from "@/lib/device-session";
import { externalUrl } from "@/lib/external-links";
import type { Context } from "@/lib/models";
import {
  buildDefaultSchoolMenuConfig,
  configToMenuDraft,
  getUnplacedMenuFeatures,
  removeGroupSafelyFromDraft,
  SCHOOL_MENU_FEATURE_MAP,
  type MenuDraftGroup,
  type MenuDraftItem,
  type SchoolMenuFeatureId,
} from "@/lib/school-menu";
import "./school-menu-manager.css";

function serializeDraft(groups: readonly MenuDraftGroup[]): string {
  return JSON.stringify(
    groups.map((g) => ({
      id: g.id ?? null,
      slug: g.slug ?? null,
      name: g.name.trim(),
      items: g.items.map((item) =>
        item.item_type === "feature"
          ? { item_type: "feature", feature_id: item.feature_id }
          : {
              id: item.id ?? null,
              item_type: "external_link",
              label: (item.label ?? "").trim(),
              url: (item.url ?? "").trim(),
            },
      ),
    })),
  );
}

function reorderList<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) {
    return [...list];
  }
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

function newClientId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function SchoolMenuManager({ context: c }: { context: Context }) {
  const router = useRouter();
  const toast = useToast();
  const editable = c.role === "admin";

  const baseConfig = useMemo(
    () =>
      c.schoolMenu && c.schoolMenu.groups.length > 0
        ? c.schoolMenu
        : buildDefaultSchoolMenuConfig({
            workspaceId: c.workspace.id,
            hiddenMenus: c.workspace.hidden_menus,
            legacyLinks: c.schoolLinks ?? [],
            menuConfigSupported: c.schoolMenu?.menuConfigSupported ?? false,
            personalLinksSupported: c.schoolMenu?.personalLinksSupported ?? false,
            personalLinks: c.schoolMenu?.personalLinks ?? [],
          }),
    [c.schoolMenu, c.workspace.id, c.workspace.hidden_menus, c.schoolLinks],
  );

  const initialDraft = useMemo(() => configToMenuDraft(baseConfig), [baseConfig]);
  const initialSignature = useMemo(() => serializeDraft(initialDraft), [initialDraft]);

  const [draft, setDraft] = useState<MenuDraftGroup[]>(initialDraft);
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(initialDraft.map((g, index) => [g.clientId, index === 0])),
  );
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Dialog states
  const [groupDialog, setGroupDialog] = useState<
    | { mode: "create" }
    | { mode: "rename"; clientId: string; currentName: string }
    | null
  >(null);
  const [externalDialog, setExternalDialog] = useState<
    | { mode: "create"; groupClientId: string }
    | { mode: "edit"; groupClientId: string; itemClientId: string; label: string; url: string }
    | null
  >(null);
  const [addFeatureGroupId, setAddFeatureGroupId] = useState<string | null>(null);
  const [unplacedTargets, setUnplacedTargets] = useState<Record<string, string>>({});

  // Drag states
  const [dragGroupId, setDragGroupId] = useState<string | null>(null);
  const [dragItem, setDragItem] = useState<{ groupClientId: string; itemClientId: string } | null>(null);

  const isDirty = serializeDraft(draft) !== initialSignature;
  useEditGuard("school-menu-manager", isDirty);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const unplacedFeatures = useMemo(() => getUnplacedMenuFeatures(draft), [draft]);
  const canPersist = editable && baseConfig.menuConfigSupported;

  function toggleGroup(clientId: string) {
    setExpanded((prev) => ({ ...prev, [clientId]: !prev[clientId] }));
  }

  function handleAddGroup(name: string) {
    const clean = name.trim();
    if (!clean) return;
    const clientId = newClientId("group");
    setDraft((prev) => [...prev, { clientId, slug: null, name: clean, items: [] }]);
    setExpanded((prev) => ({ ...prev, [clientId]: true }));
    setGroupDialog(null);
  }

  function handleRenameGroup(clientId: string, name: string) {
    const clean = name.trim();
    if (!clean) return;
    setDraft((prev) =>
      prev.map((g) => (g.clientId === clientId ? { ...g, name: clean } : g)),
    );
    setGroupDialog(null);
  }

  async function handleDeleteGroup(group: MenuDraftGroup) {
    if (draft.length <= 1) {
      toast.warning("최소 1개의 상위 메뉴는 유지해야 합니다.");
      return;
    }
    const containsSettings = group.items.some(
      (item) => item.item_type === "feature" && item.feature_id === "settings",
    );
    const description = containsSettings
      ? `‘${group.name}’ 상위 메뉴를 삭제할까요? 학교 설정은 다른 상위 메뉴로 자동 이동하며, 내부 기능은 미배치 기능으로 전환되고 개인 링크는 미배치 상태로 보존됩니다.`
      : `‘${group.name}’ 상위 메뉴를 삭제할까요? 배치된 내부 기능은 미배치 기능으로 전환되며, 구성원의 개인 링크는 삭제되지 않고 미배치 상태로 보존됩니다.`;
    const ok = await confirmDialog({
      title: "상위 메뉴 삭제",
      description,
      confirmLabel: "삭제",
      tone: "destructive",
    });
    if (!ok) return;

    const result = removeGroupSafelyFromDraft(draft, group.clientId);
    if (!result.ok) {
      toast.warning(result.reason);
      return;
    }
    setDraft(result.groups);
    if (result.settingsMovedTo) {
      toast.info(`학교 설정 메뉴를 ‘${result.settingsMovedTo}’ 영역으로 이동했습니다.`);
    }
  }

  function moveGroup(fromIndex: number, toIndex: number) {
    setDraft((prev) => reorderList(prev, fromIndex, toIndex));
  }

  function addFeatureToGroup(groupClientId: string, featureId: SchoolMenuFeatureId) {
    setDraft((prev) =>
      prev.map((g) =>
        g.clientId === groupClientId
          ? {
              ...g,
              items: [
                ...g.items,
                {
                  clientId: newClientId("feat"),
                  item_type: "feature",
                  feature_id: featureId,
                },
              ],
            }
          : g,
      ),
    );
    setExpanded((prev) => ({ ...prev, [groupClientId]: true }));
  }

  function saveExternalItem(payload: { label: string; url: string }) {
    if (!externalDialog) return;
    if (externalDialog.mode === "create") {
      const targetId = externalDialog.groupClientId;
      setDraft((prev) =>
        prev.map((g) =>
          g.clientId === targetId
            ? {
                ...g,
                items: [
                  ...g.items,
                  {
                    clientId: newClientId("ext"),
                    item_type: "external_link",
                    label: payload.label,
                    url: payload.url,
                  },
                ],
              }
            : g,
        ),
      );
      setExpanded((prev) => ({ ...prev, [targetId]: true }));
    } else {
      const { groupClientId, itemClientId } = externalDialog;
      setDraft((prev) =>
        prev.map((g) =>
          g.clientId === groupClientId
            ? {
                ...g,
                items: g.items.map((item) =>
                  item.clientId === itemClientId
                    ? { ...item, label: payload.label, url: payload.url }
                    : item,
                ),
              }
            : g,
        ),
      );
    }
    setExternalDialog(null);
  }

  function removeSubItem(groupClientId: string, item: MenuDraftItem) {
    if (item.item_type === "feature" && item.feature_id === "settings") {
      toast.warning("학교 설정 메뉴는 삭제하거나 숨길 수 없습니다.");
      return;
    }
    setDraft((prev) =>
      prev.map((g) =>
        g.clientId === groupClientId
          ? { ...g, items: g.items.filter((entry) => entry.clientId !== item.clientId) }
          : g,
      ),
    );
  }

  function moveSubItemOrder(groupClientId: string, fromIndex: number, toIndex: number) {
    setDraft((prev) =>
      prev.map((g) =>
        g.clientId === groupClientId
          ? { ...g, items: reorderList(g.items, fromIndex, toIndex) }
          : g,
      ),
    );
  }

  function moveSubItemToGroup(fromGroupId: string, itemClientId: string, toGroupId: string) {
    if (fromGroupId === toGroupId) return;
    setDraft((prev) => {
      const sourceGroup = prev.find((g) => g.clientId === fromGroupId);
      const moving = sourceGroup?.items.find((entry) => entry.clientId === itemClientId);
      if (!moving) return prev;
      return prev.map((g) => {
        if (g.clientId === fromGroupId) {
          return { ...g, items: g.items.filter((entry) => entry.clientId !== itemClientId) };
        }
        if (g.clientId === toGroupId) {
          return { ...g, items: [...g.items, moving] };
        }
        return g;
      });
    });
    setExpanded((prev) => ({ ...prev, [toGroupId]: true }));
  }

  async function handleSave() {
    if (!canPersist || saving || !isDirty) return;
    setSaving(true);
    try {
      const payload = {
        workspaceId: c.workspace.id,
        groups: draft.map((g) => ({
          id: g.id,
          slug: g.slug ?? null,
          name: g.name.trim(),
          items: g.items.map((item) =>
            item.item_type === "feature"
              ? {
                  id: item.id,
                  item_type: "feature" as const,
                  feature_id: item.feature_id!,
                }
              : {
                  id: item.id,
                  item_type: "external_link" as const,
                  label: (item.label ?? "").trim(),
                  url: (item.url ?? "").trim(),
                },
          ),
        })),
      };
      const result = await saveSchoolMenuConfig(payload);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("학교 메뉴를 저장했습니다.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDiscard() {
    if (!isDirty) return;
    const ok = await confirmDialog({
      title: "변경 사항을 취소할까요?",
      description: "저장하지 않은 메뉴 편집 내용이 모두 되돌아갑니다.",
      confirmLabel: "변경 취소",
      tone: "destructive",
    });
    if (!ok) return;
    setDraft(initialDraft);
    toast.info("저장하지 않은 변경 사항을 취소했습니다.");
  }

  async function handleResetDefaults() {
    if (!canPersist || resetting) return;
    const ok = await confirmDialog({
      title: "기본 메뉴 구조로 복원할까요?",
      description:
        "교무·학사, 교육과정, 수업·평가, 학교 업무의 기본 4개 상위 메뉴와 기본 기능 배치가 복원됩니다. 기존 학교 공통 외부 링크와 구성원의 개인 링크는 삭제되지 않고 보존됩니다.",
      confirmLabel: "기본값 복원",
    });
    if (!ok) return;
    setResetting(true);
    try {
      const result = await resetSchoolMenuConfig(c.workspace.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("기본 메뉴 구조로 복원했습니다.");
      router.refresh();
    } finally {
      setResetting(false);
    }
  }

  return (
    <section className="menu-mgr" id="school-links" aria-label="학교별 메뉴 관리">
      <div className="menu-mgr-toolbar">
        <div className="menu-mgr-toolbar-copy">
          <p className="field-hint">
            학교 구성원 전체가 사용하는 PC 상단 메뉴와 모바일 전체 메뉴 구조를 설정합니다.
            기능 배치 변경은 화면 메뉴 구성만 조정하며 기존 데이터와 접근 권한에는 영향을 주지 않습니다.
          </p>
          {!baseConfig.menuConfigSupported && (
            <p className="menu-mgr-notice" role="status">
              최신 데이터베이스 마이그레이션이 적용되면 학교별 메뉴 편집과 저장을 사용할 수 있습니다.
            </p>
          )}
        </div>
        <div className="menu-mgr-toolbar-actions">
          <Button
            type="button"
            variant="outline"
            disabled={!canPersist || saving || resetting || draft.length >= 30}
            onClick={() => setGroupDialog({ mode: "create" })}
          >
            <Plus aria-hidden="true" />
            상위 메뉴 추가
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={!canPersist || saving || resetting}
            loading={resetting}
            onClick={() => void handleResetDefaults()}
          >
            <RotateCcw aria-hidden="true" />
            기본값 복원
          </Button>
        </div>
      </div>

      <div className="menu-mgr-groups" role="list" aria-label="상위 메뉴 목록">
        {draft.map((group, groupIndex) => {
          const isOpen = Boolean(expanded[group.clientId]);
          return (
            <div
              key={group.clientId}
              role="listitem"
              className={`menu-mgr-group${dragGroupId === group.clientId ? " is-dragging" : ""}`}
              draggable={canPersist && !saving}
              onDragStart={(event) => {
                if (dragItem) return;
                setDragGroupId(group.clientId);
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", `group:${group.clientId}`);
              }}
              onDragOver={(event) => {
                if (dragGroupId && dragGroupId !== group.clientId) {
                  event.preventDefault();
                } else if (dragItem && dragItem.groupClientId !== group.clientId) {
                  event.preventDefault();
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragGroupId && dragGroupId !== group.clientId) {
                  const fromIdx = draft.findIndex((g) => g.clientId === dragGroupId);
                  if (fromIdx >= 0) moveGroup(fromIdx, groupIndex);
                  setDragGroupId(null);
                } else if (dragItem && dragItem.groupClientId !== group.clientId) {
                  moveSubItemToGroup(dragItem.groupClientId, dragItem.itemClientId, group.clientId);
                  setDragItem(null);
                }
              }}
              onDragEnd={() => {
                setDragGroupId(null);
                setDragItem(null);
              }}
            >
              <div className="menu-mgr-group-head">
                <span className="menu-mgr-grip" aria-hidden="true" title="드래그하여 상위 메뉴 순서 변경">
                  <GripVertical size={16} />
                </span>
                <button
                  type="button"
                  className="menu-mgr-group-toggle"
                  aria-expanded={isOpen}
                  onClick={() => toggleGroup(group.clientId)}
                >
                  <strong className="menu-mgr-group-name">{group.name}</strong>
                  <span className="menu-mgr-group-count">{group.items.length}개</span>
                </button>
                <div className="menu-mgr-group-actions">
                  {canPersist && (
                    <ReaderMoreMenu label={`${group.name} 관리`}>
                      {(close) => (
                        <>
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                              close();
                              setGroupDialog({
                                mode: "rename",
                                clientId: group.clientId,
                                currentName: group.name,
                              });
                            }}
                          >
                            <Pencil aria-hidden="true" />
                            이름 변경
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            disabled={groupIndex === 0}
                            onClick={() => {
                              close();
                              moveGroup(groupIndex, groupIndex - 1);
                            }}
                          >
                            <ArrowUp aria-hidden="true" />
                            위로 이동
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            disabled={groupIndex === draft.length - 1}
                            onClick={() => {
                              close();
                              moveGroup(groupIndex, groupIndex + 1);
                            }}
                          >
                            <ArrowDown aria-hidden="true" />
                            아래로 이동
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            className="menu-mgr-danger-btn"
                            disabled={draft.length <= 1}
                            onClick={() => {
                              close();
                              void handleDeleteGroup(group);
                            }}
                          >
                            <Trash2 aria-hidden="true" />
                            삭제
                          </Button>
                        </>
                      )}
                    </ReaderMoreMenu>
                  )}
                  <button
                    type="button"
                    className={`menu-mgr-chevron${isOpen ? " is-open" : ""}`}
                    aria-label={isOpen ? `${group.name} 접기` : `${group.name} 펼치기`}
                    aria-expanded={isOpen}
                    onClick={() => toggleGroup(group.clientId)}
                  >
                    <ChevronDown size={17} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="menu-mgr-group-body">
                  {group.items.length === 0 ? (
                    <p className="menu-mgr-empty">배치된 하위 메뉴가 없습니다.</p>
                  ) : (
                    <ul className="menu-mgr-item-list" aria-label={`${group.name} 하위 메뉴`}>
                      {group.items.map((item, itemIndex) => {
                        const feature =
                          item.item_type === "feature" && item.feature_id
                            ? SCHOOL_MENU_FEATURE_MAP.get(item.feature_id)
                            : undefined;
                        const isProtected = Boolean(feature?.protected);
                        const title =
                          item.item_type === "feature"
                            ? (feature?.label ?? item.feature_id)
                            : (item.label ?? "");

                        return (
                          <li
                            key={item.clientId}
                            className={`menu-mgr-item${dragItem?.itemClientId === item.clientId ? " is-dragging" : ""}`}
                            draggable={canPersist && !saving}
                            onDragStart={(event) => {
                              event.stopPropagation();
                              setDragGroupId(null);
                              setDragItem({
                                groupClientId: group.clientId,
                                itemClientId: item.clientId,
                              });
                              event.dataTransfer.effectAllowed = "move";
                              event.dataTransfer.setData("text/plain", `item:${item.clientId}`);
                            }}
                            onDragOver={(event) => {
                              if (dragItem && dragItem.itemClientId !== item.clientId) {
                                event.preventDefault();
                                event.stopPropagation();
                              }
                            }}
                            onDrop={(event) => {
                              if (!dragItem) return;
                              event.preventDefault();
                              event.stopPropagation();
                              if (dragItem.groupClientId === group.clientId) {
                                const fromIdx = group.items.findIndex(
                                  (entry) => entry.clientId === dragItem.itemClientId,
                                );
                                if (fromIdx >= 0) {
                                  moveSubItemOrder(group.clientId, fromIdx, itemIndex);
                                }
                              } else {
                                moveSubItemToGroup(
                                  dragItem.groupClientId,
                                  dragItem.itemClientId,
                                  group.clientId,
                                );
                              }
                              setDragItem(null);
                            }}
                            onDragEnd={() => setDragItem(null)}
                          >
                            <span
                              className="menu-mgr-grip"
                              aria-hidden="true"
                              title="드래그하여 하위 메뉴 순서 변경"
                            >
                              <GripVertical size={15} />
                            </span>
                            <div className="menu-mgr-item-info">
                              <span className="menu-mgr-item-title">
                                <span>{title}</span>
                                {feature?.isAssigned && (
                                  <span className="menu-assigned-badge">담당</span>
                                )}
                                {isProtected && (
                                  <span className="menu-mgr-protected-tag">필수</span>
                                )}
                                {item.item_type === "external_link" && (
                                  <ExternalLink
                                    size={13}
                                    className="menu-mgr-ext-icon"
                                    aria-hidden="true"
                                  />
                                )}
                              </span>
                              {item.item_type === "external_link" && item.url && (
                                <small className="menu-mgr-item-url">{item.url}</small>
                              )}
                            </div>

                            {canPersist && (
                              <div className="menu-mgr-item-controls">
                                {draft.length > 1 && (
                                  <select
                                    aria-label={`${title} 상위 메뉴 이동`}
                                    className="menu-mgr-move-select"
                                    value={group.clientId}
                                    disabled={saving}
                                    onChange={(e) =>
                                      moveSubItemToGroup(
                                        group.clientId,
                                        item.clientId,
                                        e.target.value,
                                      )
                                    }
                                  >
                                    {draft.map((g) => (
                                      <option key={g.clientId} value={g.clientId}>
                                        {g.name}
                                      </option>
                                    ))}
                                  </select>
                                )}
                                <button
                                  type="button"
                                  className="menu-mgr-icon-btn"
                                  aria-label={`${title} 위로 이동`}
                                  disabled={itemIndex === 0 || saving}
                                  onClick={() =>
                                    moveSubItemOrder(group.clientId, itemIndex, itemIndex - 1)
                                  }
                                >
                                  <ArrowUp size={14} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  className="menu-mgr-icon-btn"
                                  aria-label={`${title} 아래로 이동`}
                                  disabled={itemIndex === group.items.length - 1 || saving}
                                  onClick={() =>
                                    moveSubItemOrder(group.clientId, itemIndex, itemIndex + 1)
                                  }
                                >
                                  <ArrowDown size={14} aria-hidden="true" />
                                </button>
                                {item.item_type === "external_link" && (
                                  <button
                                    type="button"
                                    className="menu-mgr-icon-btn"
                                    aria-label={`${title} 수정`}
                                    disabled={saving}
                                    onClick={() =>
                                      setExternalDialog({
                                        mode: "edit",
                                        groupClientId: group.clientId,
                                        itemClientId: item.clientId,
                                        label: item.label ?? "",
                                        url: item.url ?? "",
                                      })
                                    }
                                  >
                                    <Pencil size={14} aria-hidden="true" />
                                  </button>
                                )}
                                {!isProtected ? (
                                  <button
                                    type="button"
                                    className="menu-mgr-icon-btn menu-mgr-danger-btn"
                                    aria-label={`${title} 제거`}
                                    disabled={saving}
                                    onClick={() => removeSubItem(group.clientId, item)}
                                  >
                                    <Trash2 size={14} aria-hidden="true" />
                                  </button>
                                ) : (
                                  <span
                                    className="menu-mgr-protected-spacer"
                                    title="학교 설정 메뉴는 삭제하거나 숨길 수 없습니다."
                                  />
                                )}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {canPersist && (
                    <div className="menu-mgr-group-footer">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={saving || unplacedFeatures.length === 0}
                        onClick={() => setAddFeatureGroupId(group.clientId)}
                      >
                        <Plus aria-hidden="true" />
                        내부 기능 추가
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={saving}
                        onClick={() =>
                          setExternalDialog({ mode: "create", groupClientId: group.clientId })
                        }
                      >
                        <Link2 aria-hidden="true" />
                        외부 링크 추가
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Unplaced registered features section (Section 8) */}
      <section className="menu-mgr-unplaced" aria-labelledby="menu-mgr-unplaced-title">
        <div className="menu-mgr-unplaced-head">
          <h3 id="menu-mgr-unplaced-title">미배치 기능</h3>
          <span className="menu-mgr-group-count">{unplacedFeatures.length}개</span>
        </div>
        {unplacedFeatures.length === 0 ? (
          <p className="field-hint">모든 에듀플랜 내부 기능이 학교 메뉴에 배치되어 있습니다.</p>
        ) : (
          <ul className="menu-mgr-unplaced-list">
            {unplacedFeatures.map((feature) => {
              const chosenGroup = unplacedTargets[feature.id] ?? draft[0]?.clientId ?? "";
              return (
                <li key={feature.id} className="menu-mgr-unplaced-row">
                  <div className="menu-mgr-item-info">
                    <span className="menu-mgr-item-title">
                      <span>{feature.label}</span>
                      {feature.isAssigned && (
                        <span className="menu-assigned-badge">담당</span>
                      )}
                    </span>
                    <small className="menu-mgr-item-url">{feature.description}</small>
                  </div>
                  {canPersist && draft.length > 0 && (
                    <div className="menu-mgr-unplaced-actions">
                      <select
                        aria-label={`${feature.label} 배치할 상위 메뉴`}
                        className="menu-mgr-move-select"
                        value={chosenGroup}
                        disabled={saving}
                        onChange={(e) =>
                          setUnplacedTargets((prev) => ({
                            ...prev,
                            [feature.id]: e.target.value,
                          }))
                        }
                      >
                        {draft.map((g) => (
                          <option key={g.clientId} value={g.clientId}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={saving || !chosenGroup}
                        onClick={() => addFeatureToGroup(chosenGroup, feature.id)}
                      >
                        배치
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Batch save / cancel footer (Section 7-5) */}
      {editable && (
        <div className="menu-mgr-savebar">
          <span className="menu-mgr-save-status" role="status">
            {isDirty ? "저장하지 않은 변경 사항이 있습니다." : "현재 학교 메뉴 구성이 적용 중입니다."}
          </span>
          <div className="menu-mgr-save-actions">
            <Button
              type="button"
              variant="outline"
              disabled={!isDirty || saving || resetting}
              onClick={() => void handleDiscard()}
            >
              취소
            </Button>
            <Button
              type="button"
              disabled={!canPersist || !isDirty || resetting}
              loading={saving}
              onClick={() => void handleSave()}
            >
              <Save aria-hidden="true" />
              저장
            </Button>
          </div>
        </div>
      )}

      {/* Group Create / Rename Modal */}
      {groupDialog && (
        <Modal
          open
          title={groupDialog.mode === "create" ? "상위 메뉴 추가" : "상위 메뉴 이름 변경"}
          description="예: 학생생활, 기숙사, 방과후학교, 교육연구, 교육정보 등 학교 실정에 맞게 구성하세요."
          onOpenChange={(open) => {
            if (!open) setGroupDialog(null);
          }}
        >
          <GroupNameForm
            initialName={groupDialog.mode === "rename" ? groupDialog.currentName : ""}
            submitLabel={groupDialog.mode === "create" ? "추가" : "변경"}
            onCancel={() => setGroupDialog(null)}
            onSubmit={(name) => {
              if (groupDialog.mode === "create") handleAddGroup(name);
              else handleRenameGroup(groupDialog.clientId, name);
            }}
          />
        </Modal>
      )}

      {/* External Link Create / Edit Modal */}
      {externalDialog && (
        <Modal
          open
          title={
            externalDialog.mode === "create"
              ? "학교 공통 외부 링크 추가"
              : "학교 공통 외부 링크 수정"
          }
          description="학교 구성원 모두가 해당 상위 메뉴에서 바로 열 수 있는 외부 링크를 등록합니다."
          onOpenChange={(open) => {
            if (!open) setExternalDialog(null);
          }}
        >
          <ExternalLinkForm
            initialLabel={externalDialog.mode === "edit" ? externalDialog.label : ""}
            initialUrl={externalDialog.mode === "edit" ? externalDialog.url : ""}
            submitLabel={externalDialog.mode === "create" ? "추가" : "수정"}
            onCancel={() => setExternalDialog(null)}
            onSubmit={saveExternalItem}
          />
        </Modal>
      )}

      {/* Add Internal Feature to Specific Group Modal */}
      {addFeatureGroupId && (
        <Modal
          open
          title="내부 기능 추가"
          description="아직 배치되지 않은 에듀플랜 내부 기능을 선택하여 추가합니다."
          onOpenChange={(open) => {
            if (!open) setAddFeatureGroupId(null);
          }}
        >
          {unplacedFeatures.length === 0 ? (
            <p className="field-hint">추가할 수 있는 미배치 내부 기능이 없습니다.</p>
          ) : (
            <ul className="menu-mgr-picker-list">
              {unplacedFeatures.map((feature) => (
                <li key={feature.id}>
                  <button
                    type="button"
                    className="menu-mgr-picker-item"
                    onClick={() => {
                      addFeatureToGroup(addFeatureGroupId, feature.id);
                      setAddFeatureGroupId(null);
                    }}
                  >
                    <span className="menu-mgr-item-title">
                      <span>{feature.label}</span>
                      {feature.isAssigned && (
                        <span className="menu-assigned-badge">담당</span>
                      )}
                    </span>
                    <small>{feature.description}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}
    </section>
  );
}

function GroupNameForm({
  initialName,
  submitLabel,
  onCancel,
  onSubmit,
}: {
  initialName: string;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState("");
  const markSaved = useModalFormSaved();

  return (
    <form
      className="form-stack"
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) {
          setError("상위 메뉴 이름을 입력해 주세요.");
          return;
        }
        if (trimmed.length > 40) {
          setError("상위 메뉴 이름은 40자 이내로 입력해 주세요.");
          return;
        }
        markSaved();
        onSubmit(trimmed);
      }}
    >
      <Field id="menu-group-name" label="상위 메뉴 이름">
        <input
          id="menu-group-name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError("");
          }}
          placeholder="예: 학생생활"
          maxLength={40}
          required
          autoFocus
        />
      </Field>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="menu-mgr-modal-actions">
        <Button type="button" variant="outline" onClick={onCancel}>
          취소
        </Button>
        <Button type="submit">{submitLabel}</Button>
      </div>
    </form>
  );
}

function ExternalLinkForm({
  initialLabel,
  initialUrl,
  submitLabel,
  onCancel,
  onSubmit,
}: {
  initialLabel: string;
  initialUrl: string;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (value: { label: string; url: string }) => void;
}) {
  const [label, setLabel] = useState(initialLabel);
  const [url, setUrl] = useState(initialUrl);
  const [error, setError] = useState("");
  const markSaved = useModalFormSaved();

  return (
    <form
      className="form-stack"
      onSubmit={(e) => {
        e.preventDefault();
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
        markSaved();
        onSubmit({ label: cleanLabel, url: parsedUrl.data });
      }}
    >
      <Field id="menu-ext-label" label="링크 이름">
        <input
          id="menu-ext-label"
          value={label}
          onChange={(e) => {
            setLabel(e.target.value);
            setError("");
          }}
          placeholder="예: 업무포털, 가정통신문 번호 대장"
          maxLength={80}
          required
          autoFocus
        />
      </Field>
      <Field id="menu-ext-url" label="URL">
        <input
          id="menu-ext-url"
          type="url"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError("");
          }}
          placeholder="https://"
          maxLength={2048}
          required
        />
      </Field>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="menu-mgr-modal-actions">
        <Button type="button" variant="outline" onClick={onCancel}>
          취소
        </Button>
        <Button type="submit">{submitLabel}</Button>
      </div>
    </form>
  );
}
