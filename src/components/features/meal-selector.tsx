"use client";

import { createContext, useContext, useEffect, useId, useState } from "react";
import { ChevronDown, Utensils } from "lucide-react";
import { dateLabel } from "@/lib/domain";
import {
  automaticMealCode,
  koreanMealMinutes,
  orderedMeals,
  type MealEndTimes,
} from "@/lib/school-meal-selection";
import type { SchoolMeal } from "@/lib/school-public-data-model";

export interface HomeMealWidgetContextValue {
  size: string;
  mode: "tabs" | "accordion";
  defaultMeal: "lunch" | "dinner";
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
}

export const HomeMealWidgetContext =
  createContext<HomeMealWidgetContextValue | null>(null);

export function MealSelector({
  meals,
  today,
  ends,
  initialMinutes,
}: {
  meals: SchoolMeal[];
  today: string;
  ends: MealEndTimes;
  initialMinutes: number;
}) {
  const widgetCtx = useContext(HomeMealWidgetContext);
  const [minutes, setMinutes] = useState(initialMinutes);
  const [manual, setManual] = useState<{
    code: string;
    automatic: string | undefined;
  } | null>(null);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const mobilePanelId = useId();

  useEffect(() => {
    const tick = () => setMinutes(koreanMealMinutes(new Date()));
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 60000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  const ordered = orderedMeals(meals);
  const automatic = automaticMealCode(ordered, minutes, ends);
  const preferredCode =
    widgetCtx?.defaultMeal === "dinner"
      ? ordered.find((m) => m.code === "3")?.code ?? automatic
      : widgetCtx?.defaultMeal === "lunch"
        ? ordered.find((m) => m.code === "2")?.code ?? automatic
        : automatic;

  const desktopSelected =
    manual &&
    manual.automatic === preferredCode &&
    ordered.some((meal) => meal.code === manual.code)
      ? manual.code
      : preferredCode;
  const desktopMeal = ordered.find((item) => item.code === desktopSelected);

  // Mobile default prefers lunch ("2") when available so the 1-line summary highlights lunch.
  const mobileDefaultCode =
    ordered.find((item) => item.code === "2")?.code ?? automatic;
  const mobileSelected =
    manual && ordered.some((meal) => meal.code === manual.code)
      ? manual.code
      : mobileDefaultCode;
  const mobileMeal = ordered.find((item) => item.code === mobileSelected) ?? desktopMeal;

  if (!desktopMeal || !mobileMeal) return null;

  const cleanDish = (dish: string) =>
    dish.replace(/\s*\([0-9.\s]+\)\s*/g, "").trim() || dish.trim();
  const mobileSummaryText = mobileMeal.dishes.map(cleanDish).join(" · ");

  if (widgetCtx) {
    if (widgetCtx.mode === "accordion") {
      const isExpanded = widgetCtx.expanded ?? mobileExpanded;
      const toggleExpanded = () => {
        const next = !isExpanded;
        setMobileExpanded(next);
        widgetCtx.onExpandedChange?.(next);
      };
      const activeMeal = mobileMeal;

      return (
        <div
          className="hw-meal-inner hw-meal-accordion"
          data-mode="accordion"
          data-size={widgetCtx.size}
          data-expanded={isExpanded ? "true" : "false"}
        >
          <button
            type="button"
            className="hw-meal-acc-trigger"
            aria-expanded={isExpanded}
            aria-controls={mobilePanelId}
            onClick={toggleExpanded}
          >
            <span className="hw-meal-acc-top">
              <span className="hw-meal-acc-title-wrap">
                <Utensils size={14} strokeWidth={2} aria-hidden="true" />
                <span className="hw-meal-acc-title">오늘의 급식</span>
                <span className="hw-meal-acc-kind">{activeMeal.name}</span>
              </span>
              <ChevronDown
                size={16}
                strokeWidth={2}
                className="hw-meal-acc-chevron"
                aria-hidden="true"
              />
            </span>
            {!isExpanded && (
              <span className="hw-meal-acc-preview">{mobileSummaryText}</span>
            )}
          </button>

          {isExpanded && (
            <div id={mobilePanelId} className="hw-meal-acc-panel">
              <div className="hw-meal-acc-meta-row">
                {ordered.length > 1 ? (
                  <div className="hw-meal-toggle" role="group" aria-label="급식 선택">
                    {ordered.map((item) => (
                      <button
                        key={item.code}
                        type="button"
                        aria-pressed={item.code === mobileSelected}
                        onClick={() => setManual({ code: item.code, automatic })}
                      >
                        {item.name}
                      </button>
                    ))}
                  </div>
                ) : (
                  <strong className="hw-meal-col-label">{activeMeal.name}</strong>
                )}
                <time dateTime={today} className="hw-head-meta">
                  {dateLabel(today)}
                </time>
              </div>
              <ul className="hw-meal-dish-grid" aria-label={activeMeal.name}>
                {activeMeal.dishes.map((dish, idx) => (
                  <li key={idx}>{cleanDish(dish)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      );
    }

    return (
      <div
        className="hw-meal-inner"
        data-mode="tabs"
        data-size={widgetCtx.size}
      >
        <header className="hw-head">
          <h2>오늘의 급식</h2>
          <time dateTime={today} className="hw-head-meta">
            {dateLabel(today)}
          </time>
        </header>

        <div className="hw-meal-tabs-row">
          {ordered.length > 1 ? (
            <div className="hw-meal-toggle" role="group" aria-label="급식 선택">
              {ordered.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  aria-pressed={item.code === desktopSelected}
                  onClick={() =>
                    setManual({ code: item.code, automatic: preferredCode })
                  }
                >
                  {item.name}
                </button>
              ))}
            </div>
          ) : (
            <strong className="hw-meal-col-label">{desktopMeal.name}</strong>
          )}
        </div>

        <ul className="hw-meal-dish-grid" aria-label={desktopMeal.name}>
          {desktopMeal.dishes.map((dish, idx) => (
            <li key={idx} title={dish}>
              {cleanDish(dish)}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <>
      {/* PC & Tablet: standalone white card */}
      <div className="home-meal-desktop">
        <header className="personal-day-heading home-meal-card-heading">
          <h2>
            <Utensils aria-hidden="true" />
            오늘의 급식
          </h2>
          <time dateTime={today} className="public-data-address">
            {dateLabel(today)}
          </time>
        </header>
        <div className="school-meal-heading">
          {ordered.length > 1 ? (
            <div
              className="ep-page-tabs school-meal-tabs"
              role="group"
              aria-label="급식 선택"
            >
              {ordered.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  aria-pressed={item.code === desktopSelected}
                  onClick={() => setManual({ code: item.code, automatic: preferredCode })}
                >
                  {item.name}
                </button>
              ))}
            </div>
          ) : (
            <strong>{desktopMeal.name}</strong>
          )}
        </div>
        <ul className="school-meal-menu" aria-label={desktopMeal.name}>
          {desktopMeal.dishes.map((dish, index) => (
            <li key={index}>{dish}</li>
          ))}
        </ul>
        <p className="public-data-source">나이스 교육정보 개방 포털</p>
      </div>

      {/* Mobile: compact 1-line summary that expands in-place without modal/card chrome */}
      <div className="home-meal-mobile" data-expanded={mobileExpanded ? "true" : "false"}>
        <button
          type="button"
          className="home-meal-mobile-trigger"
          aria-expanded={mobileExpanded}
          aria-controls={mobilePanelId}
          onClick={() => setMobileExpanded((prev) => !prev)}
        >
          <span className="home-meal-mobile-head">
            <span className="home-meal-mobile-heading">
              <Utensils size={15} strokeWidth={1.9} aria-hidden="true" />
              <span className="home-meal-mobile-title">오늘의 급식</span>
              <span className="home-meal-mobile-kind">{mobileMeal.name}</span>
            </span>
            <ChevronDown
              size={16}
              strokeWidth={1.9}
              className="home-meal-mobile-chevron"
              aria-hidden="true"
            />
          </span>
          {!mobileExpanded && (
            <span className="home-meal-mobile-preview">{mobileSummaryText}</span>
          )}
        </button>

        <div
          id={mobilePanelId}
          className="home-meal-mobile-collapse"
          aria-hidden={!mobileExpanded}
        >
          <div className="home-meal-mobile-body">
            <div className="school-meal-heading">
              {ordered.length > 1 ? (
                <div
                  className="ep-page-tabs school-meal-tabs"
                  role="group"
                  aria-label="급식 선택"
                >
                  {ordered.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      tabIndex={mobileExpanded ? 0 : -1}
                      aria-pressed={item.code === mobileSelected}
                      onClick={() => setManual({ code: item.code, automatic })}
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
              ) : (
                <strong>{mobileMeal.name}</strong>
              )}
              <time dateTime={today}>{dateLabel(today)}</time>
            </div>
            <ul className="school-meal-menu" aria-label={mobileMeal.name}>
              {mobileMeal.dishes.map((dish, index) => (
                <li key={index}>{dish}</li>
              ))}
            </ul>
            <p className="public-data-source">나이스 교육정보 개방 포털</p>
          </div>
        </div>
      </div>
    </>
  );
}
