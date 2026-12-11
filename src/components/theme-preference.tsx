"use client";
import { useEffect, useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

type ThemePreference = "system" | "light" | "dark";
const key = "eduplan-theme";
const eventName = "eduplan-theme-change";
let fallback: ThemePreference = "system";
function preference(): ThemePreference {
  try { const value = localStorage.getItem(key); return value === "light" || value === "dark" || value === "system" ? value : "system"; } catch { return fallback; }
}
function applyTheme() {
  const value = preference();
  const dark = value === "dark" || (value === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#111820" : "#ffffff");
}
function subscribe(callback: () => void) {
  window.addEventListener(eventName, callback);
  window.addEventListener("storage", callback);
  return () => { window.removeEventListener(eventName, callback); window.removeEventListener("storage", callback); };
}
function change(value: ThemePreference) {
  fallback = value;
  try { localStorage.setItem(key, value); } catch { /* preference remains available for this session */ }
  applyTheme();
  window.dispatchEvent(new Event(eventName));
}
type TextSizePreference = "default" | "large";
const textSizeKey = "eduplan-text-size";
const textSizeEvent = "eduplan-text-size-change";
let textSizeFallback: TextSizePreference = "default";
function textSizePreference(): TextSizePreference {
  try { return localStorage.getItem(textSizeKey) === "large" ? "large" : "default"; } catch { return textSizeFallback; }
}
function applyTextSize() {
  document.documentElement.dataset.textSize = textSizePreference();
}
function subscribeTextSize(callback: () => void) {
  window.addEventListener(textSizeEvent, callback);
  window.addEventListener("storage", callback);
  return () => { window.removeEventListener(textSizeEvent, callback); window.removeEventListener("storage", callback); };
}
function changeTextSize(value: TextSizePreference) {
  textSizeFallback = value;
  try { localStorage.setItem(textSizeKey, value); } catch { /* preference remains available for this session */ }
  applyTextSize();
  window.dispatchEvent(new Event(textSizeEvent));
}
export function TextSizePreferenceControl({ compact = false }: { compact?: boolean } = {}) {
  const current = useSyncExternalStore(subscribeTextSize, textSizePreference, () => "default" as TextSizePreference);
  const options = [{value:"default", label:"기본"},{value:"large", label:"큰 글자"}] as const;
  return <section className={`theme-preference text-size-preference${compact ? " theme-preference-compact" : ""}`} aria-label="글자 크기"><h3>글자 크기</h3><div className="theme-preference-options text-size-options" role="group" aria-label="글자 크기 선택">
    {options.map(({value,label}) => <button key={value} type="button" aria-pressed={current === value} onClick={() => changeTextSize(value)}>{label}</button>)}
  </div>{!compact && <p>이 브라우저의 화면에 적용됩니다. 인쇄 및 파일 출력은 기존 크기를 유지합니다.</p>}</section>;
}
export function ThemeRuntime() {
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    applyTheme();
    applyTextSize();
    const unsubscribeTextSize = subscribeTextSize(applyTextSize);
    media.addEventListener("change", applyTheme);
    const unsubscribe = subscribe(applyTheme);
    return () => { media.removeEventListener("change", applyTheme); unsubscribe(); unsubscribeTextSize(); };
  }, []);
  return null;
}
export function ThemePreferenceControl({ compact = false }: { compact?: boolean } = {}) {
  const current = useSyncExternalStore(subscribe, preference, () => "system" as ThemePreference);
  const options = [{value:"light", label:"밝게", Icon:Sun},{value:"dark", label:"어둡게", Icon:Moon},{value:"system", label:"시스템", Icon:Monitor}] as const;
  return <><section className={`theme-preference${compact ? " theme-preference-compact" : ""}`} aria-label="화면 테마"><h3>화면 테마</h3><div className="theme-preference-options" role="group" aria-label="화면 테마 선택">
  {options.map(({value,label,Icon})=><button key={value} type="button" aria-pressed={current===value} onClick={()=>change(value)}><Icon size={18} aria-hidden="true"/><span className={compact ? "sr-only" : undefined}>{label}</span></button>)}</div>{!compact && <p>시스템은 기기의 화면 설정을 따릅니다. 설정은 이 브라우저에 저장됩니다.</p>}</section><TextSizePreferenceControl compact={compact} /></>;
}
