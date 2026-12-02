export function normalizeServiceKey(input?: string) {
  const key = input?.trim();
  if (!key) return "";
  // Data.go.kr issues both URL-encoded and decoded keys. Decode only once.
  try { return decodeURIComponent(key); } catch { return key; }
}

export function forecastIssue(now: Date, short: boolean, previous = 0) {
  // KST, with a conservative publication delay of 20 minutes.
  const cutoff = new Date(now.getTime() + (9 * 60 - 20) * 60000);
  const hours = short ? [2, 5, 8, 11, 14, 17, 20, 23] : [6, 18];
  const issues: Date[] = [];
  for (let day = 0; day <= 2; day++) {
    for (const hour of [...hours].reverse()) {
      const issue = new Date(cutoff);
      issue.setUTCDate(issue.getUTCDate() - day);
      issue.setUTCHours(hour, 0, 0, 0);
      if (issue <= cutoff) issues.push(issue);
    }
  }
  const issue = issues[previous];
  if (!issue) throw new Error("Unsupported forecast issue offset");
  return { date: issue.toISOString().slice(0, 10).replaceAll("-", ""),
    time: String(issue.getUTCHours()).padStart(2, "0") + "00" };
}

export function validForecastItems(items: unknown): items is Record<string, string | number>[] {
  return Array.isArray(items) && items.length > 0 && items.every(item =>
    item !== null && typeof item === "object" && !Array.isArray(item) &&
    Object.keys(item).length > 0 &&
    Object.values(item).every(value => typeof value === "string" ||
      (typeof value === "number" && Number.isFinite(value))));
}
