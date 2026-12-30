"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type DragEvent,
  type PointerEvent,
} from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  GripHorizontal,
  Minus,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Settings2,
  X,
} from "lucide-react";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/work-toast";
import { saveHomeWidgetLayouts } from "@/app/personal-workspace-actions";
import {
  HOME_DEVICE_META,
  HOME_LAYOUT_SCHEMA_VERSION,
  HOME_WIDGET_MAP,
  addWidgetToLayout,
  createDefaultHomeLayout,
  detectHomeDevice,
  getWidgetSizesForDevice,
  layoutTotalRows,
  moveWidgetInLayout,
  parseHomeWidgetLayouts,
  parseWidgetSize,
  removeWidgetFromLayout,
  resizeWidgetInLayout,
  updateWidgetSettingsInLayout,
  type HomeLayoutDevice,
  type HomeWidgetInstance,
  type HomeWidgetLayouts,
  type HomeWidgetSettings,
  type HomeWidgetSize,
  type HomeWidgetType,
} from "@/lib/home-widgets";
import { homeModuleVisibility } from "@/lib/school-menu-visibility";
import dynamic from "next/dynamic";
import {
  HomeWidgetContent,
  type HomeWidgetRenderContext,
} from "./home-widgets-renderers";
const HomeWidgetGalleryModal = dynamic(
  () =>
    import("./home-widget-gallery").then((m) => m.HomeWidgetGalleryModal),
  { loading: () => null },
);
const HomeWidgetSettingsModal = dynamic(
  () =>
    import("./home-widget-gallery").then((m) => m.HomeWidgetSettingsModal),
  { loading: () => null },
);
import "./home-widgets.css";

export const HOME_EDIT_EVENT = "eduplan-home-edit";
export const HOME_PENDING_EDIT_KEY = "eduplan-pending-home-edit";

function storageKey(workspaceId: string, userId: string): string {
  return `eduplan-home-layouts:${workspaceId}:${userId}`;
}

function readLocalLayouts(key: string): HomeWidgetLayouts {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    return parseHomeWidgetLayouts(JSON.parse(raw));
  } catch {
    return {};
  }
}

function writeLocalLayouts(key: string, layouts: HomeWidgetLayouts): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(layouts));
  } catch {
    // Ignore storage quota or private mode failures.
  }
}

function filterDefaultBySchoolVisibility(
  items: HomeWidgetInstance[],
  hiddenMenus: readonly string[] | null | undefined,
): HomeWidgetInstance[] {
  const vis = homeModuleVisibility(hiddenMenus);
  return items.filter((item) => {
    if (item.type === "today-lessons" && !vis.lessons) return false;
    if ((item.type === "today-agenda" || item.type === "weekly-agenda") && !vis.agenda) {
      return false;
    }
    if (item.type === "my-tasks" && !vis.tasks) return false;
    return true;
  });
}

function resolveDeviceLayout(
  saved: HomeWidgetLayouts,
  device: HomeLayoutDevice,
  hiddenMenus: readonly string[] | null | undefined,
): HomeWidgetInstance[] {
  const existing = saved[device];
  if (existing && existing.length > 0) return existing;
  return filterDefaultBySchoolVisibility(createDefaultHomeLayout(device), hiddenMenus);
}

function subscribeViewport(notify: () => void) {
  window.addEventListener("resize", notify);
  return () => window.removeEventListener("resize", notify);
}
const readDevice = () => detectHomeDevice(window.innerWidth);
const unknownDevice = () => null;

export function HomeWidgetGrid({ ctx }: { ctx: HomeWidgetRenderContext }) {
  // The layouts have different widget sets and saved positions. Never hydrate a
  // guessed PC grid or read browser preferences into the server markup.
  const device = useSyncExternalStore(subscribeViewport, readDevice, unknownDevice);
  if (!device) return <ContentSkeleton label="홈 위젯을 불러오는 중…" rows={4} />;
  return <DeviceGrid ctx={ctx} device={device} />;
}

function DeviceGrid({ ctx, device }: { ctx: HomeWidgetRenderContext; device: HomeLayoutDevice }) {
  const toast = useToast();
  const c = ctx.context;
  const key = storageKey(c.workspace.id, c.userId);
  const serverLayouts = useMemo(
    () => parseHomeWidgetLayouts(c.personalWorkspace?.homeLayouts),
    [c.personalWorkspace?.homeLayouts],
  );

  const [savedLayouts, setSavedLayouts] = useState<HomeWidgetLayouts>(() => ({
    ...readLocalLayouts(key),
    ...serverLayouts,
  }));
  const [lastDevice, setLastDevice] = useState(device);
  const [gridWidth, setGridWidth] = useState<number>(1280);
  const [editing, setEditing] = useState(false);
  const [draftItems, setDraftItems] = useState<HomeWidgetInstance[]>([]);
  const [saving, setSaving] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [menuInstanceId, setMenuInstanceId] = useState<string | null>(null);
  const [settingsInstanceId, setSettingsInstanceId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [expandedMeals, setExpandedMeals] = useState<Record<string, boolean>>({});
  const [dropTarget, setDropTarget] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);

  const meta = HOME_DEVICE_META[device];
  const currentSavedItems = useMemo(
    () => resolveDeviceLayout(savedLayouts, device, c.workspace.hidden_menus),
    [savedLayouts, device, c.workspace.hidden_menus],
  );
  const items = editing ? draftItems : currentSavedItems;

  const startEditMode = useCallback(() => {
    setDraftItems(
      currentSavedItems.map((item) => ({
        ...item,
        settings: item.settings ? { ...item.settings } : undefined,
      })),
    );
    setEditing(true);
    setMenuInstanceId(null);
  }, [currentSavedItems]);

  const onOpenEditEvent = useEffectEvent(() => {
    startEditMode();
  });

  // Keep saved layouts across rotation, but never move an edit to a different grid.
  if (lastDevice !== device) {
    setLastDevice(device);
    setEditing(false);
    setMenuInstanceId(null);
    setSettingsInstanceId(null);
    setGalleryOpen(false);
    setDraggingId(null);
    setDropTarget(null);
  }

  // Measure grid width for drag-and-drop column snapping and popover alignment.
  useEffect(() => {
    const el = gridRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setGridWidth(w);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Listen for Profile menu "홈 화면 편집" trigger and cross-page pending edit flag.
  useEffect(() => {
    const onOpenEdit = () => onOpenEditEvent();
    window.addEventListener(HOME_EDIT_EVENT, onOpenEdit);
    try {
      if (window.sessionStorage.getItem(HOME_PENDING_EDIT_KEY) === "1") {
        window.sessionStorage.removeItem(HOME_PENDING_EDIT_KEY);
        window.setTimeout(() => onOpenEditEvent(), 0);
      }
    } catch {
      // Ignore sessionStorage restrictions.
    }
    return () => {
      window.removeEventListener(HOME_EDIT_EVENT, onOpenEdit);
    };
  }, []);

  // Close widget popover menu when clicking outside or pressing Escape.
  useEffect(() => {
    if (!menuInstanceId) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest(".hw-edit-menu-wrap")) return;
      setMenuInstanceId(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuInstanceId(null);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuInstanceId]);

  const cellWidth = Math.max(
    44,
    (gridWidth - meta.gap * (meta.cols - 1)) / meta.cols,
  );
  const cellHeight = meta.rowHeight;
  const totalRows = useMemo(
    () => (editing ? Math.max(layoutTotalRows(items) + 2, 7) : layoutTotalRows(items)),
    [items, editing],
  );

  const activeTypes = useMemo(
    () => new Set<HomeWidgetType>(items.map((item) => item.type)),
    [items],
  );

  const settingsTarget = useMemo(
    () => draftItems.find((item) => item.instanceId === settingsInstanceId) ?? null,
    [draftItems, settingsInstanceId],
  );

  const handleCancel = () => {
    setEditing(false);
    setDraftItems([]);
    setMenuInstanceId(null);
    setSettingsInstanceId(null);
    setDraggingId(null);
    setDropTarget(null);
  };

  const handleReset = () => {
    setDraftItems(
      filterDefaultBySchoolVisibility(
        createDefaultHomeLayout(device),
        c.workspace.hidden_menus,
      ),
    );
    setMenuInstanceId(null);
    toast.info(`${meta.label} 기본 배치로 되돌렸습니다. 완료를 누르면 저장됩니다.`);
  };

  const handleComplete = async () => {
    const nextLayouts: HomeWidgetLayouts = {
      ...savedLayouts,
      version: HOME_LAYOUT_SCHEMA_VERSION,
      [device]: draftItems,
    };
    setSaving(true);
    setSavedLayouts(nextLayouts);
    writeLocalLayouts(key, nextLayouts);
    try {
      if (!ctx.previewMode) {
        const res = await saveHomeWidgetLayouts({
          workspaceId: c.workspace.id,
          layouts: nextLayouts,
        });
        if (!res.ok) {
          toast.error(res.error ?? "홈 화면 저장 중 오류가 발생했습니다.");
        } else if (!res.data.persistedToAccount) {
          toast.info(
            "이 기기에 홈 화면 배치를 저장했습니다. 계정 동기화는 데이터베이스 갱신 후 활성화됩니다.",
          );
        } else {
          toast.success(`${meta.label} 홈 화면 구성을 계정에 저장했습니다.`);
        }
      } else {
        toast.success(`${meta.label} 홈 화면 미리보기 배치를 적용했습니다.`);
      }
      setEditing(false);
      setMenuInstanceId(null);
      setSettingsInstanceId(null);
      setDraggingId(null);
      setDropTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const handleAddWidget = (type: HomeWidgetType, size: HomeWidgetSize) => {
    setDraftItems((prev) => addWidgetToLayout(prev, device, type, size));
    setGalleryOpen(false);
    const def = HOME_WIDGET_MAP.get(type);
    toast.info(`${def?.label ?? "위젯"} (${size.replace("x", "×")})을 추가했습니다.`);
  };

  const handleDeleteWidget = (instanceId: string) => {
    setDraftItems((prev) => removeWidgetFromLayout(prev, device, instanceId));
    setMenuInstanceId(null);
  };

  const handleResizeWidget = (instanceId: string, size: HomeWidgetSize) => {
    setDraftItems((prev) => resizeWidgetInLayout(prev, device, instanceId, size));
    setMenuInstanceId(null);
  };

  const handleNudgeWidget = (instanceId: string, dx: number, dy: number) => {
    setDraftItems((prev) => {
      const target = prev.find((item) => item.instanceId === instanceId);
      if (!target) return prev;
      return moveWidgetInLayout(
        prev,
        device,
        instanceId,
        Math.max(0, target.x + dx),
        Math.max(0, target.y + dy),
      );
    });
  };

  const handleSaveSettings = (instanceId: string, settings: HomeWidgetSettings) => {
    setDraftItems((prev) => updateWidgetSettingsInLayout(prev, instanceId, settings));
    setSettingsInstanceId(null);
  };

  // Mobile/Tablet long-press (600ms) enters edit mode.
  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  }, []);

  const handleCardPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (editing || device === "pc") return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, a, input, select, textarea")) return;
    clearLongPress();
    longPressStartRef.current = { x: event.clientX, y: event.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      startEditMode();
    }, 600);
  };

  const handleCardPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (!longPressStartRef.current) return;
    const dx = Math.abs(event.clientX - longPressStartRef.current.x);
    const dy = Math.abs(event.clientY - longPressStartRef.current.y);
    if (dx > 10 || dy > 10) clearLongPress();
  };

  // Compute grid cell from pointer position during drag-and-drop.
  const pointerToCell = (clientX: number, clientY: number, item: HomeWidgetInstance) => {
    const el = gridRef.current;
    if (!el) return { x: item.x, y: item.y };
    const rect = el.getBoundingClientRect();
    const { w } = parseWidgetSize(item.size);
    const effW = Math.min(w, meta.cols);
    const relX = clientX - rect.left;
    const relY = clientY - rect.top;
    const stepX = cellWidth + meta.gap;
    const stepY = (rect.height + meta.gap) / totalRows;
    const rawX = Math.floor(relX / stepX);
    const rawY = Math.floor(relY / stepY);
    return {
      x: Math.max(0, Math.min(meta.cols - effW, rawX)),
      y: Math.max(0, rawY),
    };
  };

  const handleDragStart = (event: DragEvent<HTMLElement>, item: HomeWidgetInstance) => {
    if (!editing) return;
    setDraggingId(item.instanceId);
    setMenuInstanceId(null);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", item.instanceId);
  };

  const handleGridDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!editing || !draggingId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const active = draftItems.find((item) => item.instanceId === draggingId);
    if (!active) return;
    const { x, y } = pointerToCell(event.clientX, event.clientY, active);
    const { w, h } = parseWidgetSize(active.size);
    setDropTarget((prev) =>
      prev && prev.x === x && prev.y === y && prev.w === w && prev.h === h
        ? prev
        : { x, y, w: Math.min(w, meta.cols), h },
    );
  };

  const handleGridDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!editing || !draggingId) return;
    event.preventDefault();
    const active = draftItems.find((item) => item.instanceId === draggingId);
    if (active) {
      const { x, y } = pointerToCell(event.clientX, event.clientY, active);
      setDraftItems((prev) => moveWidgetInLayout(prev, device, active.instanceId, x, y));
    }
    setDraggingId(null);
    setDropTarget(null);
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    setDropTarget(null);
  };

  const gridStyle = {
    "--hw-cols": meta.cols,
    "--hw-gap": `${meta.gap}px`,
    "--hw-base-cell-h": `${cellHeight}px`,
    "--hw-rows": totalRows,
  } as CSSProperties;

  const bgCells = useMemo(() => {
    if (!editing) return [];
    const total = meta.cols * totalRows;
    return Array.from({ length: total }, (_, idx) => idx);
  }, [editing, meta.cols, totalRows]);

  return (
    <div className="hw-root" data-editing={editing ? "true" : undefined} data-device={device}>
      {editing && (
        <div className="hw-edit-toolbar" role="toolbar" aria-label="홈 화면 편집 도구">
          <div className="hw-edit-toolbar-meta">
            <strong>홈 화면 편집</strong>
            <span>{meta.label}</span>
          </div>
          <div className="hw-edit-toolbar-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setGalleryOpen(true)}
            >
              <Plus size={14} aria-hidden="true" />
              위젯 추가
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleReset}
            >
              <RotateCcw size={14} aria-hidden="true" />
              초기화
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleCancel}
              disabled={saving}
            >
              <X size={14} aria-hidden="true" />
              취소
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleComplete}
              disabled={saving}
            >
              <Check size={14} aria-hidden="true" />
              {saving ? "저장 중…" : "완료"}
            </Button>
          </div>
        </div>
      )}

      <div
        ref={gridRef}
        className="hw-grid"
        style={gridStyle}
        onDragOver={handleGridDragOver}
        onDrop={handleGridDrop}
      >
        {editing && (
          <div className="hw-grid-guides" aria-hidden="true">
            {bgCells.map((idx) => (
              <span key={idx} className="hw-grid-guide-cell" />
            ))}
          </div>
        )}

        {editing && dropTarget && (
          <div
            className="hw-drop-preview"
            aria-hidden="true"
            style={{
              gridColumn: `${dropTarget.x + 1} / span ${dropTarget.w}`,
              gridRow: `${dropTarget.y + 1} / span ${dropTarget.h}`,
            }}
          />
        )}

        {items.map((item) => {
          const def = HOME_WIDGET_MAP.get(item.type);
          const { w, h } = parseWidgetSize(item.size);
          const effW = Math.min(w, meta.cols);
          const startCol = Math.min(item.x, Math.max(0, meta.cols - effW)) + 1;
          const startRow = item.y + 1;
          const isMenuOpen = menuInstanceId === item.instanceId;
          const isPersonal = item.type === "personal-workspace";
          const isMealAccordion = item.type === "today-meal" && h === 1;
          const isAccordionExpanded =
            !editing && isMealAccordion && Boolean(expandedMeals[item.instanceId]);
          const cardRight =
            (startCol - 1) * (cellWidth + meta.gap) +
            cellWidth * effW +
            meta.gap * (effW - 1);
          const sizeOptions = def ? getWidgetSizesForDevice(def.type, device) : [];

          return (
            <article
              key={item.instanceId}
              className="hw-card"
              data-widget-type={item.type}
              data-widget-size={item.size}
              data-personal={isPersonal ? "true" : undefined}
              data-accordion-expanded={isAccordionExpanded ? "true" : undefined}
              data-menu-open={isMenuOpen ? "true" : undefined}
              data-dragging={draggingId === item.instanceId ? "true" : undefined}
              aria-label={def?.label ?? item.type}
              draggable={editing}
              onDragStart={(e) => handleDragStart(e, item)}
              onDragEnd={handleDragEnd}
              onPointerDown={handleCardPointerDown}
              onPointerMove={handleCardPointerMove}
              onPointerUp={clearLongPress}
              onPointerCancel={clearLongPress}
              style={
                {
                  gridColumn: `${startCol} / span ${effW}`,
                  gridRow: `${startRow} / span ${h}`,
                  "--hw-span-h": h,
                } as CSSProperties
              }
            >
              {editing && (
                <div className="hw-edit-bar">
                  <button
                    type="button"
                    className="hw-edit-remove"
                    aria-label={`${def?.label ?? "위젯"} 삭제`}
                    onClick={() => handleDeleteWidget(item.instanceId)}
                  >
                    <Minus size={13} strokeWidth={2.6} aria-hidden="true" />
                  </button>

                  <span className="hw-drag-pill" aria-hidden="true">
                    <GripHorizontal size={13} />
                  </span>

                  <div
                    className="hw-edit-menu-wrap"
                    data-align={cardRight < 200 ? "start" : "end"}
                  >
                    <button
                      type="button"
                      className="hw-edit-more"
                      aria-label={`${def?.label ?? "위젯"} 옵션`}
                      aria-expanded={isMenuOpen}
                      aria-haspopup="menu"
                      onClick={() =>
                        setMenuInstanceId((prev) =>
                          prev === item.instanceId ? null : item.instanceId,
                        )
                      }
                    >
                      <MoreHorizontal size={15} aria-hidden="true" />
                    </button>

                    {isMenuOpen && def && (
                      <div className="hw-edit-popover" role="menu">
                        <div className="hw-popover-section">
                          <span className="hw-popover-label">규격 변경</span>
                          <div className="hw-popover-sizes">
                            {sizeOptions.map((sz) => (
                              <button
                                key={sz}
                                type="button"
                                role="menuitemradio"
                                aria-checked={item.size === sz}
                                className="hw-popover-size-btn"
                                onClick={() => handleResizeWidget(item.instanceId, sz)}
                              >
                                {sz.replace("x", "×")}
                              </button>
                            ))}
                          </div>
                        </div>

                        {def.hasSettings && (
                          <button
                            type="button"
                            role="menuitem"
                            className="hw-popover-action"
                            onClick={() => {
                              setMenuInstanceId(null);
                              setSettingsInstanceId(item.instanceId);
                            }}
                          >
                            <Settings2 size={14} aria-hidden="true" />
                            위젯 설정
                          </button>
                        )}

                        <div className="hw-popover-section">
                          <span className="hw-popover-label">위치 이동</span>
                          <div className="hw-popover-move">
                            <button
                              type="button"
                              aria-label="왼쪽으로 이동"
                              onClick={() => handleNudgeWidget(item.instanceId, -1, 0)}
                            >
                              <ArrowLeft size={13} />
                            </button>
                            <button
                              type="button"
                              aria-label="위로 이동"
                              onClick={() => handleNudgeWidget(item.instanceId, 0, -1)}
                            >
                              <ArrowUp size={13} />
                            </button>
                            <button
                              type="button"
                              aria-label="아래로 이동"
                              onClick={() => handleNudgeWidget(item.instanceId, 0, 1)}
                            >
                              <ArrowDown size={13} />
                            </button>
                            <button
                              type="button"
                              aria-label="오른쪽으로 이동"
                              onClick={() => handleNudgeWidget(item.instanceId, 1, 0)}
                            >
                              <ArrowRight size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div
                className="hw-card-content"
                inert={editing}
                data-inert={editing ? "true" : undefined}
              >
                <HomeWidgetContent
                  instance={item}
                  ctx={ctx}
                  device={device}
                  mealExpanded={isAccordionExpanded}
                  onMealExpandedChange={(expanded) =>
                    setExpandedMeals((prev) => ({
                      ...prev,
                      [item.instanceId]: expanded,
                    }))
                  }
                />
              </div>
            </article>
          );
        })}

        {items.length === 0 && (
          <div className="hw-grid-empty">
            <p>표시할 위젯이 없습니다.</p>
            {editing && (
              <Button type="button" size="sm" onClick={() => setGalleryOpen(true)}>
                <Plus size={14} aria-hidden="true" />
                위젯 추가
              </Button>
            )}
          </div>
        )}
      </div>

      {galleryOpen && <HomeWidgetGalleryModal
        open={galleryOpen}
        onOpenChange={setGalleryOpen}
        device={device}
        activeTypes={activeTypes}
        onAdd={handleAddWidget}
      />}

      {settingsTarget && <HomeWidgetSettingsModal
        key={settingsTarget?.instanceId ?? "none"}
        open={Boolean(settingsTarget)}
        onOpenChange={(next) => {
          if (!next) setSettingsInstanceId(null);
        }}
        instance={settingsTarget}
        context={c}
        today={ctx.clockDate}
        onSave={handleSaveSettings}
      />}
    </div>
  );
}
