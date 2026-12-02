import { describe, expect, it } from "vitest";
import { forecastIssue, normalizeServiceKey, validForecastItems } from "./public-data-reliability";

describe("public API reliability", () => {
  it("handles encoded and decoded keys without double encoding", () => {
    expect(normalizeServiceKey("abc%2Bdef%3D")).toBe("abc+def=");
    expect(normalizeServiceKey("abc+def=")).toBe("abc+def=");
    expect(normalizeServiceKey()).toBe("");
  });
  it("waits for publication at the short forecast boundary", () => {
    expect(forecastIssue(new Date("2026-12-02T08:19:00+09:00"), true)).toEqual({date:"20261202",time:"0500"});
    expect(forecastIssue(new Date("2026-12-02T08:20:00+09:00"), true)).toEqual({date:"20261202",time:"0800"});
  });
  it("falls back across midnight and year boundaries", () => {
    const now = new Date("2027-01-01T02:20:00+09:00");
    expect(forecastIssue(now, true, 1)).toEqual({date:"20261231",time:"2300"});
  });
  it("selects the prior medium forecast before the new issue is available", () => {
    const now = new Date("2026-12-02T18:19:00+09:00");
    expect(forecastIssue(now, false)).toEqual({date:"20261202",time:"0600"});
    expect(forecastIssue(now, false, 1)).toEqual({date:"20261201",time:"1800"});
  });
  it("rejects empty and malformed forecast data", () => {
    for (const value of [undefined, [], [{}], [null], [{value: {}}], [{value: Infinity}]]) {
      expect(validForecastItems(value)).toBe(false);
    }
    expect(validForecastItems([{category:"TMP",fcstValue:"7"}])).toBe(true);
  });
});
