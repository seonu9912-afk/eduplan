import {
  Sun,
  MoonStar,
  Cloud,
  CloudSun,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CircleHelp,
} from "lucide-react";
import type { SchoolWeather } from "@/lib/school-public-data-model";

export function WeatherArt({
  condition,
  hour,
}: {
  condition: string | null;
  hour?: number;
}) {
  const night = hour !== undefined && (hour < 6 || hour >= 18);
  const snow = !!condition && /눈/.test(condition);
  const rain = !!condition && /비|소나기|빗방울/.test(condition);
  const clear = condition === "맑음";
  const partly = condition === "구름 많음";
  const Icon = !condition
    ? CircleHelp
    : snow
      ? CloudSnow
      : rain
        ? CloudRain
        : clear
          ? night
            ? MoonStar
            : Sun
          : partly
            ? night
              ? CloudMoon
              : CloudSun
            : Cloud;
  const tone = !condition
    ? "unknown"
    : snow
      ? "snow"
      : rain
        ? "rain"
        : clear
          ? night
            ? "night"
            : "sun"
          : partly
            ? night
              ? "night"
              : "partly"
            : "cloud";
  return (
    <Icon
      className="weather-art"
      data-tone={tone}
      strokeWidth={1.9}
      aria-hidden="true"
    />
  );
}

/** Compact inline current weather displayed to the left of the Home live clock.
 * Shows icon + temperature + condition on PC/Tablet, and icon + temperature on Mobile. */
export function CompactHeaderWeather({
  weather,
  address,
}: {
  weather: SchoolWeather;
  address?: string;
}) {
  if (weather.temperature === null && !weather.condition) return null;
  const currentHour = weather.forecastHour ?? weather.observedAt?.replace("어제 ", "");
  const tempText = weather.temperature === null ? "—" : `${weather.temperature}°`;
  const condText = weather.condition ?? "";
  const ariaParts = [
    address ? `${address} 현재 날씨` : "현재 날씨",
    weather.temperature !== null ? `${weather.temperature}도` : "",
    condText,
  ].filter(Boolean);

  return (
    <div
      className="home-header-weather"
      role="group"
      aria-label={ariaParts.join(" ")}
      title={[address, tempText, condText, weather.observedAt ? `${weather.observedAt} 기준` : ""]
        .filter(Boolean)
        .join(" · ")}
    >
      <WeatherArt
        condition={weather.condition}
        hour={currentHour ? Number(currentHour.slice(0, 2)) : undefined}
      />
      <span className="home-header-weather-temp">{tempText}</span>
      {condText && <span className="home-header-weather-cond">{condText}</span>}
    </div>
  );
}
