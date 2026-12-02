import { Suspense, type ReactNode } from "react";
import { CloudSun, Utensils } from "lucide-react";
import { SchoolWeatherDisplay } from "./school-weather-display";
import { dateLabel } from "@/lib/domain";
import { getSchoolMeals } from "@/lib/neis";
import { getSchoolWeather } from "@/lib/school-weather";
import { getSchoolAirQuality, dustGrade } from "@/lib/school-air-quality";
import type { Row } from "@/lib/models";
import { koreanMealMinutes, type MealEndTimes } from "@/lib/school-meal-selection";
import { MealSelector } from "./meal-selector";
import "./school-extras.css";

function PublicWidget({ kind, children, address }: { kind: "weather" | "meal"; children: ReactNode; address?: string }) {
  const [Icon, title] = kind === "weather" ? [CloudSun, "날씨"] as const : [Utensils, "오늘의 급식"] as const;
  return <section className="personal-widget school-public-widget" data-kind={kind}>
    <header className={`personal-day-heading${kind === "weather" ? " weather-widget-heading" : ""}`}><h2><Icon aria-hidden="true" />{title}</h2>{address && <span className="weather-heading-address" title={address}>{address}</span>}</header>
    {children}
  </section>;
}

function Availability({ children }: { children: ReactNode }) {
  return <p className="personal-widget-note" role="status">{children}</p>;
}

async function WeatherSummary({ school, unavailable, air }: { school?: Row<"schools"> | null; unavailable?: boolean; air:ReactNode }) {
  const result = unavailable ? { status: "error" as const } : await getSchoolWeather(school);
  if (result.status !== "available") return <><Availability>{{
    unlinked: "학교 날씨 위치가 연결되지 않았습니다.",
    unconfigured: "이 환경에는 기상청 조회 설정이 없습니다.",
    missing: "기상청에서 표시할 날씨 자료를 제공하지 않았습니다.",
    error: "학교 날씨를 불러오지 못했습니다.",
  }[result.status]}</Availability>{air}</>;
  return <SchoolWeatherDisplay weather={result.value} air={air}/>;
}

async function AirQualitySummary({school,unavailable}:{school?:Row<"schools">|null;unavailable?:boolean}){
  const result=unavailable?{status:"error" as const}:await getSchoolAirQuality(school);
  if(result.status!=="available")return <p className="school-air-note" role="status">{{
    unlinked:"설정에서 학교 날씨 위치를 연결하면 미세먼지 정보를 확인할 수 있습니다.",
    unconfigured:"대기질 조회 설정이 없습니다.",
    missing:"최근 미세먼지 측정 자료가 없습니다.",
    error:"에어코리아 조회에 실패했습니다. 실시간 대기정보에서 확인해 주세요.",
  }[result.status]}{(result.status==="error"||result.status==="missing")&&<> <a href="https://www.airkorea.or.kr/" target="_blank" rel="noopener noreferrer">에어코리아</a></>}</p>;
  const air=result.value;
  return <div className="school-air-quality" aria-label="미세먼지 정보">
    <div className="school-air-values">{([["미세먼지",air.pm10,"pm10"],["초미세먼지",air.pm25,"pm25"]] as const).map(([label,value,kind])=>{
      const grade=dustGrade(kind,value);
      return <div key={kind}><span>{label}</span><b data-grade={grade}>{grade}</b>{value!==null&&<small>{value}㎍/㎥</small>}</div>;
    })}</div>
    <p className="school-air-source" title={air.observedAt}>에어코리아 · {air.label} · {air.observedAt.slice(5)} 기준</p>
  </div>;
}
async function MealSummary({ school, today, unavailable, mealEnds }: { school?: Row<"schools"> | null; today: string; unavailable?: boolean; mealEnds: MealEndTimes }) {
  const result = unavailable ? { status: "error" as const } : await getSchoolMeals(school, today);
  if (result.status !== "available") return <>
    <time dateTime={today} className="public-data-address">{dateLabel(today)}</time>
    <Availability>{{
      unlinked: "나이스 학교 정보가 연결되지 않았습니다.",
      unconfigured: "이 환경에는 나이스 조회 설정이 없습니다.",
      missing: "오늘 공개된 급식 정보가 없습니다.",
      error: "나이스 급식 정보를 불러오지 못했습니다.",
    }[result.status]}</Availability>
  </>;
  return <MealSelector key={today} meals={result.value} today={today} ends={mealEnds} initialMinutes={koreanMealMinutes(new Date())} />;
}

export function SchoolHomePublicData({ school, today, unavailable, mealEnds = {} }: {
  school?: Row<"schools"> | null;
  today: string;
  unavailable?: boolean;
  mealEnds?: MealEndTimes;
}) {
  return <>
    <PublicWidget kind="weather" address={school?.weather_location_address || (school?.weather_nx != null && school?.weather_ny != null ? "기존 설정 위치" : undefined)}>
      <Suspense fallback={<Availability>학교 날씨를 불러오는 중…</Availability>}>
        <WeatherSummary school={school} unavailable={unavailable} air={<Suspense fallback={<p className="school-air-note">미세먼지 조회 중…</p>}><AirQualitySummary school={school} unavailable={unavailable}/></Suspense>} />
      </Suspense>
    </PublicWidget>
    <PublicWidget kind="meal">
      <Suspense fallback={<Availability>급식 정보를 불러오는 중…</Availability>}>
        <MealSummary school={school} today={today} unavailable={unavailable} mealEnds={mealEnds} />
      </Suspense>
    </PublicWidget>
  </>;
}
