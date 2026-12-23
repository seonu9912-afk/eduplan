"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Pencil,
  Plus,
  Settings,
  Trash2,
  UserRound,
} from "lucide-react";
import { savePersonalWorkspaceSettings } from "@/app/personal-workspace-actions";
import { Field, Modal, useModalFormSaved } from "@/components/common";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/work-toast";
import { externalUrl } from "@/lib/external-links";
import type { Context } from "@/lib/models";
import {
  PERSONAL_WORKSPACE_MAX_FAVORITES,
  emptyPersonalWorkspaceData,
  favoritesToDrafts,
  formatTeacherDisplayName,
  formatTeacherSubtitle,
  listSelectableFavoriteFeatures,
  personalWorkspaceStorageKey,
  resolvePersonalFavorites,
  serializeLocalPersonalWorkspace,
  type PersonalFavoriteDraft,
  type PersonalWorkspaceData,
} from "@/lib/personal-workspace";
import {
  SCHOOL_MENU_FEATURE_MAP,
  type MenuFeatureDefinition,
  type SchoolMenuFeatureId,
} from "@/lib/school-menu";
import "./personal-workspace-card.css";

const localListeners = new Set<() => void>();

function subscribeLocalWorkspace(callback: () => void) {
  localListeners.add(callback);
  const onStorage = () => callback();
  window.addEventListener("storage", onStorage);
  return () => {
    localListeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

function readLocalWorkspaceRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocalWorkspace(key: string, data: PersonalWorkspaceData) {
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // Ignore private-mode storage quota errors.
  }
  for (const listener of localListeners) listener();
}

function parseLocalWorkspace(raw: string | null): PersonalWorkspaceData | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PersonalWorkspaceData>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      subjectLabel: typeof parsed.subjectLabel === "string" ? parsed.subjectLabel : "",
      departmentLabel:
        typeof parsed.departmentLabel === "string" ? parsed.departmentLabel : "",
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
      supported: false,
    };
  } catch {
    return null;
  }
}

export function PersonalWorkspaceCard({
  context,
  previewMode = false,
}: {
  context: Context;
  previewMode?: boolean;
}) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savedOverride, setSavedOverride] = useState<PersonalWorkspaceData | null>(
    null,
  );

  const serverData = useMemo(
    () => context.personalWorkspace ?? emptyPersonalWorkspaceData(false),
    [context.personalWorkspace],
  );
  const storageKey = personalWorkspaceStorageKey(
    context.workspace.id,
    context.userId,
  );
  const localRaw = useSyncExternalStore(
    subscribeLocalWorkspace,
    () => (serverData.supported ? null : readLocalWorkspaceRaw(storageKey)),
    () => null,
  );
  const localData = useMemo(
    () => (serverData.supported ? null : parseLocalWorkspace(localRaw)),
    [serverData.supported, localRaw],
  );

  const activeData = savedOverride ?? (serverData.supported ? serverData : localData ?? serverData);
  const displayName = formatTeacherDisplayName(context.profile.display_name);
  const subtitle = formatTeacherSubtitle(
    activeData.subjectLabel,
    activeData.departmentLabel,
  );
  const resolvedFavorites = useMemo(
    () => resolvePersonalFavorites(context, activeData.favorites),
    [context, activeData.favorites],
  );

  const selectableFeatures = useMemo(
    () => listSelectableFavoriteFeatures(context),
    [context],
  );

  const count = resolvedFavorites.length;

  return (
    <>
      <section
        className="personal-workspace-card"
        aria-label="개인 업무 공간"
      >
        <div className="personal-workspace-profile">
          <div className="personal-workspace-avatar" aria-hidden="true">
            <UserRound size={22} strokeWidth={1.9} />
          </div>
          <div className="personal-workspace-identity">
            <h2 className="personal-workspace-name" title={displayName}>
              {displayName}
            </h2>
            {subtitle && (
              <p className="personal-workspace-subtitle" title={subtitle}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            className="personal-workspace-settings-btn"
            aria-label="개인 업무 공간 설정"
            title="프로필 정보 및 즐겨찾기 설정"
            aria-haspopup="dialog"
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen(true)}
          >
            <Settings size={18} strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>

        <div className="personal-workspace-favorites" aria-label="즐겨찾기">
          {resolvedFavorites.length > 0 ? (
            <ul className="personal-workspace-fav-grid">
              {resolvedFavorites.map((item, index) => {
                const hasBelow2 = index + 2 < count;
                const hasBelow3 = index + 3 < count;
                const inner = (
                  <>
                    <span className="personal-workspace-fav-dot" aria-hidden="true" />
                    <span className="personal-workspace-fav-label">
                      {item.label}
                      {item.external && <span className="sr-only"> (새 탭)</span>}
                    </span>
                    {item.external && (
                      <ExternalLink
                        size={13}
                        strokeWidth={1.9}
                        className="personal-workspace-fav-ext"
                        aria-hidden="true"
                      />
                    )}
                  </>
                );
                return (
                  <li
                    key={item.id}
                    className="personal-workspace-fav-item"
                    data-has-below-2={hasBelow2 ? "" : undefined}
                    data-has-below-3={hasBelow3 ? "" : undefined}
                  >
                    {item.external ? (
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="personal-workspace-fav-link"
                        title={item.label}
                      >
                        {inner}
                      </a>
                    ) : (
                      <Link
                        href={previewMode ? "/recovery-preview/operations" : item.href}
                        className="personal-workspace-fav-link"
                        title={item.label}
                      >
                        {inner}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="personal-workspace-fav-empty">
              <span>자주 쓰는 메뉴나 외부 링크를 최대 {PERSONAL_WORKSPACE_MAX_FAVORITES}개까지 등록할 수 있습니다.</span>
              <button
                type="button"
                className="personal-workspace-fav-setup-btn"
                onClick={() => setSettingsOpen(true)}
              >
                즐겨찾기 설정
              </button>
            </div>
          )}
        </div>
      </section>

      {settingsOpen && (
        <Modal
          open
          title="개인 업무 공간 설정"
          description="담당 교과·소속 부서와 홈 즐겨찾기(최대 6개)를 관리합니다."
          onOpenChange={setSettingsOpen}
        >
          <PersonalWorkspaceSettingsForm
            key={`${context.workspace.id}:${activeData.subjectLabel}:${activeData.departmentLabel}:${activeData.favorites.length}`}
            workspaceId={context.workspace.id}
            userId={context.userId}
            initialData={activeData}
            selectableFeatures={selectableFeatures}
            previewMode={previewMode}
            storageKey={storageKey}
            onSaved={(nextData) => {
              setSavedOverride(nextData);
              setSettingsOpen(false);
            }}
            onCancel={() => setSettingsOpen(false)}
          />
        </Modal>
      )}
    </>
  );
}

function PersonalWorkspaceSettingsForm({
  workspaceId,
  userId,
  initialData,
  selectableFeatures,
  previewMode,
  storageKey,
  onSaved,
  onCancel,
}: {
  workspaceId: string;
  userId: string;
  initialData: PersonalWorkspaceData;
  selectableFeatures: readonly MenuFeatureDefinition[];
  previewMode: boolean;
  storageKey: string;
  onSaved: (next: PersonalWorkspaceData) => void;
  onCancel: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const markSaved = useModalFormSaved();

  const [subjectLabel, setSubjectLabel] = useState(initialData.subjectLabel);
  const [departmentLabel, setDepartmentLabel] = useState(initialData.departmentLabel);
  const [drafts, setDrafts] = useState<PersonalFavoriteDraft[]>(() =>
    favoritesToDrafts(initialData.favorites),
  );
  const [editorMode, setEditorMode] = useState<"closed" | "add" | "edit">("closed");
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [itemType, setItemType] = useState<"feature" | "external_link">("feature");
  const [featureId, setFeatureId] = useState<SchoolMenuFeatureId>(
    selectableFeatures[0]?.id ?? "plans",
  );
  const [itemLabel, setItemLabel] = useState(selectableFeatures[0]?.label ?? "");
  const [itemUrl, setItemUrl] = useState("");
  const [itemError, setItemError] = useState("");
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);

  const atLimit = drafts.length >= PERSONAL_WORKSPACE_MAX_FAVORITES;

  function openAddEditor() {
    if (atLimit) return;
    const defaultFeature =
      selectableFeatures.find(
        (f) => !drafts.some((d) => d.itemType === "feature" && d.featureId === f.id),
      ) ?? selectableFeatures[0];
    setEditorMode("add");
    setEditingClientId(null);
    setItemType("feature");
    setFeatureId(defaultFeature?.id ?? "plans");
    setItemLabel(defaultFeature?.label ?? "");
    setItemUrl("");
    setItemError("");
  }

  function openEditEditor(draft: PersonalFavoriteDraft) {
    setEditorMode("edit");
    setEditingClientId(draft.clientId);
    setItemType(draft.itemType);
    if (draft.itemType === "feature") {
      setFeatureId(draft.featureId);
      setItemLabel(draft.label);
      setItemUrl("");
    } else {
      setFeatureId(selectableFeatures[0]?.id ?? "plans");
      setItemLabel(draft.label);
      setItemUrl(draft.url);
    }
    setItemError("");
  }

  function closeItemEditor() {
    setEditorMode("closed");
    setEditingClientId(null);
    setItemError("");
  }

  function handleCommitItem() {
    const cleanLabel = itemLabel.trim();
    if (!cleanLabel) {
      setItemError("표시 이름을 입력해 주세요.");
      return;
    }
    if (cleanLabel.length > 60) {
      setItemError("표시 이름은 60자 이하로 입력해 주세요.");
      return;
    }

    let nextDraft: PersonalFavoriteDraft;
    if (itemType === "feature") {
      if (!SCHOOL_MENU_FEATURE_MAP.has(featureId)) {
        setItemError("에듀플랜 메뉴를 선택해 주세요.");
        return;
      }
      nextDraft = {
        clientId: editingClientId ?? `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        itemType: "feature",
        featureId,
        label: cleanLabel,
      };
    } else {
      const parsedUrl = externalUrl.safeParse(itemUrl);
      if (!parsedUrl.success) {
        setItemError(
          parsedUrl.error.issues[0]?.message ??
            "http:// 또는 https://로 시작하는 유효한 주소를 입력해 주세요.",
        );
        return;
      }
      nextDraft = {
        clientId: editingClientId ?? `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        itemType: "external_link",
        label: cleanLabel,
        url: parsedUrl.data,
      };
    }

    if (editorMode === "edit" && editingClientId) {
      setDrafts((prev) =>
        prev.map((d) => (d.clientId === editingClientId ? nextDraft : d)),
      );
    } else {
      if (drafts.length >= PERSONAL_WORKSPACE_MAX_FAVORITES) {
        setItemError(`즐겨찾기는 최대 ${PERSONAL_WORKSPACE_MAX_FAVORITES}개까지 등록할 수 있습니다.`);
        return;
      }
      setDrafts((prev) => [...prev, nextDraft]);
    }
    closeItemEditor();
    setFormError("");
  }

  function moveDraft(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= drafts.length) return;
    setDrafts((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  }

  function removeDraft(clientId: string) {
    setDrafts((prev) => prev.filter((d) => d.clientId !== clientId));
    if (editingClientId === clientId) closeItemEditor();
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    const payload = {
      workspaceId,
      subjectLabel: subjectLabel.trim(),
      departmentLabel: departmentLabel.trim(),
      favorites: drafts.map((draft) =>
        draft.itemType === "feature"
          ? {
              itemType: "feature" as const,
              featureId: draft.featureId,
              label: draft.label.trim(),
            }
          : {
              itemType: "external_link" as const,
              label: draft.label.trim(),
              url: draft.url.trim(),
            },
      ),
    };

    if (previewMode || !initialData.supported) {
      const localNext = serializeLocalPersonalWorkspace(workspaceId, userId, payload);
      writeLocalWorkspace(storageKey, localNext);
      markSaved();
      toast.success("개인 업무 공간 설정을 저장했습니다.");
      onSaved(localNext);
      return;
    }

    setPending(true);
    setFormError("");
    try {
      const result = await savePersonalWorkspaceSettings(payload);
      if (!result.ok) {
        setFormError(result.error);
        toast.error(result.error);
        return;
      }
      markSaved();
      toast.success("개인 업무 공간 설정을 저장했습니다.");
      onSaved(result.data);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="pw-settings-form" onSubmit={(e) => void handleSave(e)}>
      <div className="pw-settings-section">
        <h3 className="pw-settings-heading">프로필 보조 정보</h3>
        <div className="pw-settings-two-col">
          <Field id="pw-subject-input" label="담당 교과">
            <input
              id="pw-subject-input"
              value={subjectLabel}
              onChange={(e) => setSubjectLabel(e.target.value)}
              placeholder="예: 국어"
              maxLength={40}
              disabled={pending}
            />
          </Field>
          <Field id="pw-department-input" label="소속 부서">
            <input
              id="pw-department-input"
              value={departmentLabel}
              onChange={(e) => setDepartmentLabel(e.target.value)}
              placeholder="예: 교무지원부"
              maxLength={40}
              disabled={pending}
            />
          </Field>
        </div>
      </div>

      <div className="pw-settings-section">
        <div className="pw-settings-section-head">
          <h3 className="pw-settings-heading">
            즐겨찾기 ({drafts.length}/{PERSONAL_WORKSPACE_MAX_FAVORITES})
          </h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending || atLimit || editorMode !== "closed"}
            onClick={openAddEditor}
          >
            <Plus size={14} aria-hidden="true" />
            추가
          </Button>
        </div>

        {drafts.length === 0 ? (
          <p className="pw-settings-empty">
            등록된 즐겨찾기가 없습니다. 에듀플랜 메뉴나 외부 URL을 추가해 보세요.
          </p>
        ) : (
          <ul className="pw-settings-list">
            {drafts.map((draft, index) => (
              <li key={draft.clientId} className="pw-settings-list-row">
                <div className="pw-settings-list-info">
                  <span className="pw-settings-list-title">{draft.label}</span>
                  <span className="pw-settings-list-meta">
                    {draft.itemType === "feature"
                      ? `내부 메뉴 · ${SCHOOL_MENU_FEATURE_MAP.get(draft.featureId)?.label ?? draft.featureId}`
                      : `외부 링크 · ${draft.url}`}
                  </span>
                </div>
                <div className="pw-settings-list-actions">
                  <button
                    type="button"
                    className="pw-icon-btn"
                    aria-label={`${draft.label} 위로 이동`}
                    disabled={pending || index === 0}
                    onClick={() => moveDraft(index, -1)}
                  >
                    <ArrowUp size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="pw-icon-btn"
                    aria-label={`${draft.label} 아래로 이동`}
                    disabled={pending || index === drafts.length - 1}
                    onClick={() => moveDraft(index, 1)}
                  >
                    <ArrowDown size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="pw-icon-btn"
                    aria-label={`${draft.label} 수정`}
                    disabled={pending}
                    onClick={() => openEditEditor(draft)}
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="pw-icon-btn pw-icon-btn-danger"
                    aria-label={`${draft.label} 삭제`}
                    disabled={pending}
                    onClick={() => removeDraft(draft.clientId)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {editorMode !== "closed" && (
          <div className="pw-item-editor">
            <div className="pw-item-type-tabs" role="radiogroup" aria-label="즐겨찾기 유형">
              <button
                type="button"
                role="radio"
                aria-checked={itemType === "feature"}
                className={itemType === "feature" ? "active" : undefined}
                onClick={() => {
                  setItemType("feature");
                  const picked =
                    SCHOOL_MENU_FEATURE_MAP.get(featureId) ?? selectableFeatures[0];
                  if (picked && (!itemLabel.trim() || editorMode === "add")) {
                    setItemLabel(picked.label);
                  }
                  setItemError("");
                }}
              >
                에듀플랜 메뉴
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={itemType === "external_link"}
                className={itemType === "external_link" ? "active" : undefined}
                onClick={() => {
                  setItemType("external_link");
                  if (
                    editorMode === "add" &&
                    selectableFeatures.some((f) => f.label === itemLabel.trim())
                  ) {
                    setItemLabel("");
                  }
                  setItemError("");
                }}
              >
                외부 링크
              </button>
            </div>

            {itemType === "feature" ? (
              <Field id="pw-fav-feature" label="이동할 메뉴">
                <select
                  id="pw-fav-feature"
                  value={featureId}
                  onChange={(e) => {
                    const nextId = e.target.value as SchoolMenuFeatureId;
                    const prevFeature = SCHOOL_MENU_FEATURE_MAP.get(featureId);
                    const nextFeature = SCHOOL_MENU_FEATURE_MAP.get(nextId);
                    setFeatureId(nextId);
                    if (
                      nextFeature &&
                      (!itemLabel.trim() || itemLabel.trim() === prevFeature?.label)
                    ) {
                      setItemLabel(nextFeature.label);
                    }
                    setItemError("");
                  }}
                >
                  {selectableFeatures.map((feature) => (
                    <option key={feature.id} value={feature.id}>
                      {feature.label}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field id="pw-fav-url" label="외부 URL">
                <input
                  id="pw-fav-url"
                  type="url"
                  value={itemUrl}
                  onChange={(e) => {
                    setItemUrl(e.target.value);
                    setItemError("");
                  }}
                  placeholder="https://example.com"
                />
              </Field>
            )}

            <Field id="pw-fav-label" label="표시 이름">
              <input
                id="pw-fav-label"
                value={itemLabel}
                onChange={(e) => {
                  setItemLabel(e.target.value);
                  setItemError("");
                }}
                placeholder="홈에 표시할 이름"
                maxLength={60}
              />
            </Field>

            {itemError && (
              <p className="pw-inline-error" role="alert">
                {itemError}
              </p>
            )}

            <div className="pw-item-editor-actions">
              <Button type="button" variant="ghost" size="sm" onClick={closeItemEditor}>
                취소
              </Button>
              <Button type="button" size="sm" onClick={handleCommitItem}>
                {editorMode === "edit" ? "항목 반영" : "목록에 추가"}
              </Button>
            </div>
          </div>
        )}
      </div>

      {formError && (
        <p className="pw-inline-error" role="alert">
          {formError}
        </p>
      )}

      <div className="pw-settings-footer">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          취소
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "저장 중…" : "저장"}
        </Button>
      </div>
    </form>
  );
}
