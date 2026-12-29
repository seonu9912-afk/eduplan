"use client";

import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { Modal } from "@/components/common";
import { Button } from "@/components/ui/button";
import {
  HOME_WIDGET_CATALOG,
  HOME_WIDGET_MAP,
  getWidgetSizesForDevice,
  parseWidgetSize,
  type HomeLayoutDevice,
  type HomeWidgetCategory,
  type HomeWidgetInstance,
  type HomeWidgetSettings,
  type HomeWidgetSize,
  type HomeWidgetType,
} from "@/lib/home-widgets";
import { publishedSchoolContext } from "@/lib/school-publications";
import { sortCustomTaskLists } from "@/lib/school-tasks";
import type { Context } from "@/lib/models";

const CATEGORIES: readonly ("전체" | HomeWidgetCategory)[] = [
  "전체",
  "수업",
  "일정",
  "개인",
  "학교",
];

function SizeWireframe({ size }: { size: HomeWidgetSize }) {
  const { w, h } = parseWidgetSize(size);
  return (
    <span
      className="hw-size-wireframe"
      style={{
        width: `${Math.min(Math.max(w * 9, 20), 76)}px`,
        height: `${Math.min(Math.max(h * 8, 12), 44)}px`,
      }}
      aria-hidden="true"
    />
  );
}

export function HomeWidgetGalleryModal({
  open,
  onOpenChange,
  device = "pc",
  activeTypes,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  device?: HomeLayoutDevice;
  activeTypes: ReadonlySet<HomeWidgetType>;
  onAdd: (type: HomeWidgetType, size: HomeWidgetSize) => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"전체" | HomeWidgetCategory>("전체");
  const [selectedType, setSelectedType] = useState<HomeWidgetType | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return HOME_WIDGET_CATALOG.filter((def) => {
      if (category !== "전체" && def.category !== category) return false;
      if (!q) return true;
      return (
        def.label.toLowerCase().includes(q) ||
        def.description.toLowerCase().includes(q) ||
        def.category.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  const selectedDef = selectedType ? HOME_WIDGET_MAP.get(selectedType) : null;
  const selectedSizes = selectedDef
    ? getWidgetSizesForDevice(selectedDef.type, device)
    : [];

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) setSelectedType(null);
        onOpenChange(next);
      }}
      title="위젯 추가"
      description="원하는 위젯과 규격을 선택해 홈 화면에 추가하세요. 같은 위젯도 여러 개 추가할 수 있습니다."
      wide
    >
      <div className="hw-gallery">
        <div className="hw-gallery-controls">
          <div className="hw-gallery-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              aria-label="위젯 검색"
              placeholder="위젯 이름 또는 기능 검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="hw-gallery-cats" role="tablist" aria-label="위젯 분류">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={category === cat}
                className="hw-gallery-cat"
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="hw-gallery-grid">
          {filtered.map((def) => {
            const isSelected = selectedType === def.type;
            const inUse = activeTypes.has(def.type);
            const deviceSizes = getWidgetSizesForDevice(def.type, device);
            return (
              <button
                key={def.type}
                type="button"
                className="hw-gallery-card"
                data-selected={isSelected ? "true" : undefined}
                onClick={() => setSelectedType(def.type)}
              >
                <div className="hw-gallery-card-top">
                  <span className="hw-gallery-cat-badge">{def.category}</span>
                  {inUse && <span className="hw-gallery-used">사용 중</span>}
                </div>
                <div className="hw-gallery-preview">
                  <SizeWireframe size={deviceSizes[0]} />
                </div>
                <strong>{def.label}</strong>
                <p>{def.description}</p>
                <div className="hw-gallery-size-chips">
                  {deviceSizes.map((s) => (
                    <span key={s}>{s.replace("x", "×")}</span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        {selectedDef && (
          <div className="hw-gallery-detail">
            <div className="hw-gallery-detail-head">
              <strong>{selectedDef.label} · 지원 규격 선택</strong>
              <small>{selectedDef.description}</small>
            </div>
            <div className="hw-gallery-size-list">
              {selectedSizes.map((size) => (
                <div key={size} className="hw-gallery-size-card">
                  <SizeWireframe size={size} />
                  <span>{size.replace("x", "×")}</span>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      onAdd(selectedDef.type, size);
                      onOpenChange(false);
                      setSelectedType(null);
                    }}
                  >
                    <Plus size={14} aria-hidden="true" />
                    추가
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function HomeWidgetSettingsModal({
  open,
  onOpenChange,
  instance,
  context,
  today,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  instance: HomeWidgetInstance | null;
  context: Context;
  today: string;
  onSave: (instanceId: string, settings: HomeWidgetSettings) => void;
}) {
  const def = instance ? HOME_WIDGET_MAP.get(instance.type) : null;
  const [draft, setDraft] = useState<HomeWidgetSettings>(
    () => instance?.settings ?? {},
  );

  const customLists = useMemo(
    () => sortCustomTaskLists(context.myTasks?.lists ?? []),
    [context.myTasks?.lists],
  );
  const events = useMemo(() => {
    const official = publishedSchoolContext(context, today);
    return [...(official.events ?? [])].sort((a, b) =>
      a.start_date.localeCompare(b.start_date),
    );
  }, [context, today]);

  if (!instance || !def) return null;

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={`${def.label} 설정`}
      description="이 위젯 인스턴스에만 적용되는 개별 설정입니다."
    >
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(instance.instanceId, draft);
          onOpenChange(false);
        }}
      >
        {instance.type === "my-tasks" && (
          <label className="field">
            <span>표시할 할 일 목록</span>
            <select
              value={draft.listKey ?? "all"}
              onChange={(e) => setDraft({ ...draft, listKey: e.target.value })}
            >
              <option value="all">전체 할 일</option>
              <option value="distributed">학교 배포</option>
              <option value="personal">개인</option>
              {customLists.map((list) => (
                <option key={list.id} value={`list:${list.id}`}>
                  {list.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {instance.type === "today-meal" && (
          <label className="field">
            <span>기본 표시 식사 (탭 전환형 적용)</span>
            <select
              value={draft.defaultMeal ?? "lunch"}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  defaultMeal: e.target.value as "lunch" | "dinner",
                })
              }
            >
              <option value="lunch">중식</option>
              <option value="dinner">석식</option>
            </select>
          </label>
        )}

        {(instance.type === "academic-dday" ||
          instance.type === "academic-status") && (
          <>
            <label className="field">
              <span>D-day 기준</span>
              <select
                value={draft.ddayMode ?? "auto"}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    ddayMode: e.target.value as "auto" | "event" | "custom",
                  })
                }
              >
                <option value="auto">자동 (가장 가까운 주요 학사일정)</option>
                {events.length > 0 && (
                  <option value="event">학사일정에서 선택</option>
                )}
                <option value="custom">직접 입력</option>
              </select>
            </label>
            {draft.ddayMode === "event" && (
              <label className="field">
                <span>대상 학사일정</span>
                <select
                  value={draft.targetEventId ?? events[0]?.id ?? ""}
                  onChange={(e) =>
                    setDraft({ ...draft, targetEventId: e.target.value })
                  }
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.start_date} · {ev.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {draft.ddayMode === "custom" && (
              <>
                <label className="field">
                  <span>대상 명칭</span>
                  <input
                    type="text"
                    maxLength={60}
                    required
                    value={draft.customTitle ?? ""}
                    onChange={(e) =>
                      setDraft({ ...draft, customTitle: e.target.value })
                    }
                    placeholder="예: 중간고사, 방학식"
                  />
                </label>
                <label className="field">
                  <span>대상 날짜</span>
                  <input
                    type="date"
                    required
                    value={draft.customDate ?? ""}
                    onChange={(e) =>
                      setDraft({ ...draft, customDate: e.target.value })
                    }
                  />
                </label>
              </>
            )}
          </>
        )}

        {instance.type === "upcoming-agenda" && (
          <label className="field">
            <span>조회 범위</span>
            <select
              value={draft.rangeDays ?? "14"}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  rangeDays: e.target.value as "7" | "14" | "30" | "month",
                })
              }
            >
              <option value="7">앞으로 7일</option>
              <option value="14">앞으로 14일</option>
              <option value="30">앞으로 30일</option>
              <option value="month">이번 달 전체</option>
            </select>
          </label>
        )}

        {instance.type === "lesson-changes" && (
          <>
            <label className="field">
              <span>조회 대상</span>
              <select
                value={draft.changeScope ?? "mine"}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    changeScope: e.target.value as "mine" | "homeroom" | "all",
                  })
                }
              >
                <option value="mine">내 담당 수업</option>
                <option value="homeroom">내 담임 학급</option>
                <option value="all">학교 전체</option>
              </select>
            </label>
            <label className="field">
              <span>조회 기간</span>
              <select
                value={draft.changePeriod ?? "week"}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    changePeriod: e.target.value as
                      | "today"
                      | "week"
                      | "next_week",
                  })
                }
              >
                <option value="today">오늘</option>
                <option value="week">이번 주 (7일)</option>
                <option value="next_week">다음 주까지 (14일)</option>
              </select>
            </label>
          </>
        )}

        {instance.type === "class-timetable" && (
          <label className="field">
            <span>표시할 학급</span>
            <select
              value={draft.classId ?? ""}
              onChange={(e) => setDraft({ ...draft, classId: e.target.value })}
            >
              <option value="">위젯 안에서 직접 선택 (기본: 담임 학급)</option>
              {context.classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.grade}학년 {cls.class_number}반
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="heading-actions" style={{ justifyContent: "flex-end" }}>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
          >
            취소
          </Button>
          <Button type="submit">적용</Button>
        </div>
      </form>
    </Modal>
  );
}
