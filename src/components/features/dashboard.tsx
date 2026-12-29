import { PersonalDay } from "./personal-day";
import type { ReactNode } from "react";
import type { Context } from "@/lib/models";

export function Dashboard({
  context: c,
  today,
  homeWeather,
  homeMeal,
}: {
  context: Context;
  today: string;
  homeWeather?: ReactNode;
  homeMeal?: ReactNode;
}) {
  return <>
    <h1 className="sr-only">홈</h1>
    <PersonalDay context={c} today={today} headerWeather={homeWeather} mealData={homeMeal} />
  </>;
}
