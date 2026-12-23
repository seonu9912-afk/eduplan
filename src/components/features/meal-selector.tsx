"use client";

import { useEffect, useId, useState } from "react";
import { ChevronDown, Utensils } from "lucide-react";
import { dateLabel } from "@/lib/domain";
import {
  automaticMealCode,
  koreanMealMinutes,
  orderedMeals,
  type MealEndTimes,
} from "@/lib/school-meal-selection";
import type { SchoolMeal } from "@/lib/school-public-data-model";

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
    const timer = window.setInterval(tick, 10000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  const ordered = orderedMeals(meals);
  const automatic = automaticMealCode(ordered, minutes, ends);
  const desktopSelected =
    manual &&
    manual.automatic === automatic &&
    ordered.some((meal) => meal.code === manual.code)
      ? manual.code
      : automatic;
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

  const mobileSummaryText = mobileMeal.dishes.join(" · ");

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
                  onClick={() => setManual({ code: item.code, automatic })}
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
