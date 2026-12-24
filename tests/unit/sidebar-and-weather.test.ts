import { afterEach, describe, expect, it } from "vitest";
import {
  findNearestKoreaWeatherRegion,
  getKoreaWeatherRegionById,
  resolveRegionWeatherFromAddress,
  searchKoreaWeatherRegions,
} from "../../src/lib/korea-weather-regions";
import {
  GLOBAL_SIDEBAR_STORAGE_KEY,
  readGlobalSidebarCollapsed,
  writeGlobalSidebarCollapsed,
} from "../../src/lib/sidebar-state";

describe("korea-weather-regions", () => {
  it("resolves NEIS school road addresses to accurate KMA grid coordinates", () => {
    const busan = resolveRegionWeatherFromAddress("부산광역시 강서구 가락대로 230-72");
    expect(busan).not.toBeNull();
    expect(busan!.weather_nx).toBeGreaterThan(90);
    expect(busan!.weather_ny).toBeGreaterThan(70);
    expect(busan!.weather_location_address).toBe("부산광역시 강서구 가락대로 230-72");

    const gangwon = resolveRegionWeatherFromAddress("강원특별자치도 춘천시 중앙로 1");
    expect(gangwon).not.toBeNull();

    const jeonbuk = resolveRegionWeatherFromAddress("전북특별자치도 전주시 완산구 효자로 225");
    expect(jeonbuk).not.toBeNull();

    const sejong = resolveRegionWeatherFromAddress("세종특별자치시 한누리대로 2130");
    expect(sejong).not.toBeNull();
    expect(sejong!.weather_nx).toBeGreaterThan(60);

    expect(resolveRegionWeatherFromAddress("")).toBeNull();
    expect(resolveRegionWeatherFromAddress(null)).toBeNull();
  });

  it("supports searching regions by 시·도, 시·군·구, or combined keywords", () => {
    const busanGangseo = searchKoreaWeatherRegions("부산 강서구");
    expect(busanGangseo.length).toBe(1);
    expect(busanGangseo[0].label).toBe("부산광역시 강서구");

    const gangnam = searchKoreaWeatherRegions("강남");
    expect(gangnam.some((r) => r.label === "서울특별시 강남구")).toBe(true);

    const jeju = searchKoreaWeatherRegions("제주");
    expect(jeju.some((r) => r.sido === "제주특별자치도")).toBe(true);

    const lookedUp = getKoreaWeatherRegionById(busanGangseo[0].id);
    expect(lookedUp?.label).toBe("부산광역시 강서구");
  });

  it("finds nearest Korean district from WGS84 geolocation coordinates", () => {
    const nearBusanGangseo = findNearestKoreaWeatherRegion(35.212, 128.981);
    expect(nearBusanGangseo?.label).toBe("부산광역시 강서구");

    const nearSeoulGangnam = findNearestKoreaWeatherRegion(37.517, 127.047);
    expect(nearSeoulGangnam?.label).toBe("서울특별시 강남구");

    expect(findNearestKoreaWeatherRegion(Number.NaN, 127)).toBeNull();
  });
});

describe("global sidebar collapse state", () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;

  afterEach(() => {
    Object.defineProperty(globalThis, "window", { value: originalWindow, configurable: true, writable: true });
    Object.defineProperty(globalThis, "document", { value: originalDocument, configurable: true, writable: true });
  });

  it("defaults to expanded and persists explicit collapse/expand toggles", () => {
    const store = new Map<string, string>();
    const dataset: Record<string, string> = {};
    Object.defineProperty(globalThis, "window", {
      value: {
        localStorage: {
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, val: string) => store.set(key, val),
        },
        addEventListener: () => {},
        removeEventListener: () => {},
      },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "document", {
      value: { documentElement: { dataset } },
      configurable: true,
      writable: true,
    });

    expect(readGlobalSidebarCollapsed()).toBe(false);

    writeGlobalSidebarCollapsed(true);
    expect(store.get(GLOBAL_SIDEBAR_STORAGE_KEY)).toBe("1");
    expect(dataset.sidebarCollapsed).toBe("true");
    expect(readGlobalSidebarCollapsed()).toBe(true);

    writeGlobalSidebarCollapsed(false);
    expect(store.get(GLOBAL_SIDEBAR_STORAGE_KEY)).toBe("0");
    expect(dataset.sidebarCollapsed).toBe("false");
    expect(readGlobalSidebarCollapsed()).toBe(false);
  });
});
