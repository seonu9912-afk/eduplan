import "server-only";
import { unstable_cache } from "next/cache";
import { parseHolidayXML } from "./public-data-parse";
import { normalizeServiceKey, forecastIssue, validForecastItems } from "./public-data-reliability";

export type HolidayResult = {
  ok: boolean;
  http: number;
  resultCode: string;
  resultMsg: string;
  returnReasonCode: string;
  url: string;
  raw: string;
  days: Record<string, string>;
  fetchedAt?: string;
  stale?: boolean;
};
const holidayEndpoint =
  "https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo";
const holidayFailure = (message: string, http = 0, code = "", reason = ""): HolidayResult => ({
  ok: false, http, resultCode: code, resultMsg: message,
  returnReasonCode: reason, url: holidayEndpoint, raw: "", days: {},
});
class HolidayError extends Error {
  constructor(readonly result: HolidayResult) {
    super(result.resultMsg);
  }
}
const loadHolidays = unstable_cache(async (year: number): Promise<HolidayResult> => {
  const key = normalizeServiceKey(process.env.HOLIDAY_API_KEY);
  if (!key) throw new HolidayError(holidayFailure("공휴일 인증키 설정이 필요합니다."));
  const url = new URL(holidayEndpoint);
  url.search = new URLSearchParams({
    ServiceKey: key, pageNo: "1", numOfRows: "100", solYear: String(year),
  }).toString();
  const response = await fetch(url, {
    cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  const raw = (await response.text()).slice(0, 30000);
  const { resultCode, returnReasonCode, parsed, days } = parseHolidayXML(raw);
  if (!response.ok || resultCode !== "00" || !parsed ||
      !Object.keys(days).length || Object.keys(days).some(date => !date.startsWith(year + "-"))) {
    // Do not cache API failures or return upstream text/credentials to clients.
    const code = /^\d{1,4}$/.test(resultCode) ? resultCode : "";
    const reason = /^\d{1,4}$/.test(returnReasonCode) ? returnReasonCode : "";
    throw new HolidayError(holidayFailure("공휴일 응답을 검증하지 못했습니다.", response.status, code, reason));
  }
  return {
    ok: true, http: response.status, resultCode: "00", resultMsg: "정상",
    returnReasonCode: "", url: holidayEndpoint, raw: "", days,
    fetchedAt: new Date().toISOString(),
  };
}, ["eduplan-public-holidays-v2"], { revalidate: 21600 });

export async function getHolidays(year: number): Promise<HolidayResult> {
  try {
    const result = await loadHolidays(year);
    const age = Date.now() - Date.parse(result.fetchedAt ?? "");
    if (!Number.isFinite(age) || age > 7 * 86400000)
      return holidayFailure("최근 7일 이내 확인한 공휴일 자료가 없습니다. 기존 계획을 유지합니다.");
    return { ...result, stale: age > 21600000 };
  } catch (error) {
    return error instanceof HolidayError ? error.result :
      holidayFailure("공휴일 서비스에 연결하지 못했습니다. 기존 계획은 유지됩니다.");
  }
}

type ForecastItem = Record<string, string | number>;
type ForecastResult = {
  name: string; ok: boolean; message: string; items: ForecastItem[];
};
type ForecastParams = Record<string, string>;
const loadForecast = unstable_cache(async (path: string, params: ForecastParams) => {
  const key = normalizeServiceKey(process.env.WEATHER_API_KEY || process.env.HOLIDAY_API_KEY);
  if (!key) throw new Error("기상청 인증키 설정이 필요합니다.");
  const url = new URL("https://apis.data.go.kr/1360000/" + path);
  url.search = new URLSearchParams({
    serviceKey: key, pageNo: "1", dataType: "JSON", ...params,
  }).toString();
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error("기상청 HTTP 응답 오류");
  const data = await res.json();
  const items: unknown = data.response?.body?.items?.item;
  if (data.response?.header?.resultCode !== "00" || !validForecastItems(items))
    throw new Error("기상청 예보 자료 없음 또는 응답 오류");
  return items;
}, ["eduplan-public-forecast-v2"], { revalidate: 1800 });

export async function getForecast(nx: number, ny: number, landCode: string, tempCode: string): Promise<ForecastResult[]> {
  const now = new Date();
  const requests: { name: string; path: string; short: boolean; params: ForecastParams }[] = [
    { name: "단기예보", path: "VilageFcstInfoService_2.0/getVilageFcst", short: true,
      params: { nx: String(nx), ny: String(ny), numOfRows: "1000" } },
    { name: "중기 육상예보", path: "MidFcstInfoService/getMidLandFcst", short: false,
      params: { regId: landCode, numOfRows: "10" } },
    { name: "중기 기온예보", path: "MidFcstInfoService/getMidTa", short: false,
      params: { regId: tempCode, numOfRows: "10" } },
  ];
  return Promise.all(requests.map(async ({ name, path, short, params }) => {
    if (!normalizeServiceKey(process.env.WEATHER_API_KEY || process.env.HOLIDAY_API_KEY))
      return { name, ok: false, message: "기상청 인증키 설정이 필요합니다.", items: [] };
    // Latest published issue first; at most one older issue as a bounded fallback.
    for (let previous = 0; previous <= 1; previous++) {
      const issue = forecastIssue(now, short, previous);
      const query: ForecastParams = short
        ? { ...params, base_date: issue.date, base_time: issue.time }
        : { ...params, tmFc: issue.date + issue.time };
      try {
        const items = await loadForecast(path, query);
        return { name, ok: true, items,
          message: `${previous ? "직전 발표 예보 (최신 조회 실패)" : "정상"} · 발표 ${issue.date.slice(0, 4)}-${issue.date.slice(4, 6)}-${issue.date.slice(6)} ${issue.time.slice(0, 2)}:${issue.time.slice(2)} KST` };
      } catch {
        // Retry the immediately preceding publication only.
      }
    }
    return { name, ok: false, message: "최신 및 직전 예보를 불러오지 못했습니다.", items: [] };
  }));
}
