import { Suspense, type ReactNode } from "react";
import { Utensils } from "lucide-react";
import { CompactHeaderWeather } from "./school-weather-display";
import { dateLabel } from "@/lib/domain";
import { getSchoolMeals } from "@/lib/neis";
import { getSchoolWeather } from "@/lib/school-weather";
import type { Row } from "@/lib/models";
import { koreanMealMinutes, type MealEndTimes } from "@/lib/school-meal-selection";
import { MealSelector } from "./meal-selector";
import "./school-extras.css";

function Availability({ children }: { children: ReactNode }) {
  return (
    <p className="personal-widget-note" role="status">
      {children}
    </p>
  );
}

async function HeaderWeatherSummary({
  school,
  unavailable,
}: {
  school?: Row<"schools"> | null;
  unavailable?: boolean;
}) {
  if (unavailable) return null;
  const result = await getSchoolWeather(school);
  if (result.status !== "available") return null;
  const address =
    school?.weather_location_address ||
    school?.road_address ||
    (school?.weather_nx != null && school?.weather_ny != null
      ? "학교 위치"
      : undefined);
  return <CompactHeaderWeather weather={result.value} address={address} />;
}

/** Compact weather indicator placed beside the Home live clock. */
export function HomeHeaderWeather({
  school,
  unavailable,
}: {
  school?: Row<"schools"> | null;
  unavailable?: boolean;
}) {
  return (
    <Suspense fallback={null}>
      <HeaderWeatherSummary school={school} unavailable={unavailable} />
    </Suspense>
  );
}

async function MealSummary({
  school,
  today,
  unavailable,
  mealEnds,
}: {
  school?: Row<"schools"> | null;
  today: string;
  unavailable?: boolean;
  mealEnds: MealEndTimes;
}) {
  const result = unavailable
    ? { status: "error" as const }
    : await getSchoolMeals(school, today);
  if (result.status !== "available") {
    const message = {
      unlinked: "나이스 학교 정보가 연결되지 않았습니다.",
      unconfigured: "이 환경에는 나이스 조회 설정이 없습니다.",
      missing: "오늘 공개된 급식 정보가 없습니다.",
      error: "나이스 급식 정보를 불러오지 못했습니다.",
    }[result.status];
    return (
      <>
        <header className="personal-day-heading home-meal-card-heading">
          <h2>
            <Utensils aria-hidden="true" />
            오늘의 급식
          </h2>
          <time dateTime={today} className="public-data-address">
            {dateLabel(today)}
          </time>
        </header>
        <Availability>{message}</Availability>
      </>
    );
  }
  return (
    <MealSelector
      key={today}
      meals={result.value}
      today={today}
      ends={mealEnds}
      initialMinutes={koreanMealMinutes(new Date())}
    />
  );
}

/** Standalone Today's Meal widget: white card on PC/Tablet, collapsible 1-line summary on Mobile. */
export function HomeMealWidget({
  school,
  today,
  unavailable,
  mealEnds = {},
}: {
  school?: Row<"schools"> | null;
  today: string;
  unavailable?: boolean;
  mealEnds?: MealEndTimes;
}) {
  return (
    <section
      className="personal-widget school-public-widget home-meal-widget"
      data-kind="meal"
      aria-label="오늘의 급식"
    >
      <Suspense
        fallback={
          <>
            <header className="personal-day-heading home-meal-card-heading">
              <h2>
                <Utensils aria-hidden="true" />
                오늘의 급식
              </h2>
            </header>
            <Availability>급식 정보를 불러오는 중…</Availability>
          </>
        }
      >
        <MealSummary
          school={school}
          today={today}
          unavailable={unavailable}
          mealEnds={mealEnds}
        />
      </Suspense>
    </section>
  );
}
