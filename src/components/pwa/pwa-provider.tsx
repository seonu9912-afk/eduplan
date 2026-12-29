"use client";
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { clearDeviceDirty, useDeviceDirty } from "@/lib/device-session";
import { buildInfo } from "@/lib/build-info";
import { toast } from "@/lib/toast-store";
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
type State = {
  installed: boolean;
  ios: boolean;
  supported: boolean;
  install: (() => Promise<void>) | null;
  waiting: boolean;
  error: string;
};
const PwaContext = createContext<State>({
  installed: false,
  ios: false,
  supported: false,
  install: null,
  waiting: false,
  error: "",
});
const subscribe = (fn: () => void) => {
  window.addEventListener("online", fn);
  window.addEventListener("offline", fn);
  return () => {
    window.removeEventListener("online", fn);
    window.removeEventListener("offline", fn);
  };
};
export function useOnline() {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}
export function PwaProvider({ children }: { children: ReactNode }) {
  const router = useRouter(),
    online = useOnline(),
    dirty = useDeviceDirty(),
    [prompt, setPrompt] = useState<InstallEvent | null>(null),
    [installed, setInstalled] = useState(false),
    [ios, setIos] = useState(false),
    [supported, setSupported] = useState(false),
    [registration, setRegistration] =
      useState<ServiceWorkerRegistration | null>(null),
    [waiting, setWaiting] = useState(false),
    [available, setAvailable] = useState(false),
    [error, setError] = useState(""),
    [notificationPath, setNotificationPath] = useState("");
  useEffect(() => {
    let alive = true;
    const standalone = window.matchMedia("(display-mode: standalone)");
    const sync = () => {
      setInstalled(
        standalone.matches ||
          Boolean(
            (navigator as Navigator & { standalone?: boolean }).standalone,
          ),
      );
      setIos(
        /iPhone|iPad|iPod/.test(navigator.userAgent) ||
          (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
      );
      setSupported("serviceWorker" in navigator);
    };
    const onNotification = (event: MessageEvent) => {
      if (
        event.data?.type === "OPEN_NOTIFICATION" &&
        typeof event.data.path === "string" &&
        event.data.path.startsWith("/app/")
      )
        setNotificationPath(event.data.path);
    };
    navigator.serviceWorker?.addEventListener("message", onNotification);
    const timer = setTimeout(sync, 0);
    standalone.addEventListener("change", sync);
    const before = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallEvent);
    };
    const done = () => {
      setInstalled(true);
      setPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", before);
    window.addEventListener("appinstalled", done);
    if ("serviceWorker" in navigator)
      void navigator.serviceWorker
        .register("/lesson-sw.js", { updateViaCache: "none" })
        .then((r) => {
          if (!alive) return;
          setRegistration(r);
          setWaiting(!!r.waiting);
          r.addEventListener("updatefound", () => {
            const worker = r.installing;
            worker?.addEventListener("statechange", () => {
              if (
                alive &&
                worker.state === "installed" &&
                navigator.serviceWorker.controller
              )
                setWaiting(true);
            });
          });
        })
        .catch(() => {
          if (alive)
            setError(
              "앱 설치·오프라인 화면 초기화에 실패했습니다. 연결을 복구한 뒤 다시 실행하세요.",
            );
        });
    // Compare with the last unobstructed viewport as iOS/Android may resize
    // both layout and visual viewports together. Never interpret pinch zoom as a keyboard.
    const root = document.documentElement;
    const mobile = window.matchMedia("(max-width: 767px)");
    const textInput = () => {
      const active = document.activeElement;
      if (active instanceof HTMLTextAreaElement) return !active.readOnly && !active.disabled;
      if (active instanceof HTMLInputElement) return !active.readOnly && !active.disabled &&
        ["text","search","email","password","tel","url","number"].includes(active.type) && active.inputMode !== "none";
      return active instanceof HTMLElement && active.isContentEditable;
    };
    let baseline = Math.max(window.innerHeight, window.visualViewport?.height ?? 0);
    let lastWidth = window.innerWidth, wasEditing = false, sawShrink = false;
    let viewportFrame = 0;
    const viewport = () => {
      const view = window.visualViewport;
      const height = view?.height ?? window.innerHeight;
      const unzoomed = !view || Math.abs(view.scale - 1) < 0.05;
      const editing = textInput();
      if (Math.abs(window.innerWidth - lastWidth) > 40) {
        lastWidth = window.innerWidth;
        baseline = Math.max(window.innerHeight, height);
        sawShrink = false;
      }
      if (!editing && unzoomed) baseline = Math.max(window.innerHeight, height);
      if (editing && !wasEditing) sawShrink = false;
      const shrunk = unzoomed && Math.max(baseline - height, window.innerHeight - height) > 100;
      if (editing && shrunk) sawShrink = true;
      const touch = navigator.maxTouchPoints > 0 || window.matchMedia("(pointer: coarse)").matches;
      // Hide navigation immediately during the initial keyboard animation on touch devices;
      // when the viewport recovers, restore it even if Safari leaves the input focused.
      const keyboard = mobile.matches && editing && unzoomed && (shrunk || (touch && !sawShrink));
      const keyboardOpen = mobile.matches && editing && unzoomed && shrunk;
      const keyboardOffset =
        view && unzoomed && keyboardOpen
          ? Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop))
          : 0;
      root.style.setProperty("--visible-height", `${height}px`);
      root.style.setProperty("--keyboard-offset", `${keyboardOffset}px`);
      root.dataset.keyboard = String(keyboard);
      root.dataset.keyboardOpen = String(keyboardOpen);
      wasEditing = editing;
    };
    const queueViewport = () => {
      cancelAnimationFrame(viewportFrame);
      viewportFrame = requestAnimationFrame(viewport);
    };
    viewport();
    window.visualViewport?.addEventListener("resize", queueViewport);
    window.visualViewport?.addEventListener("scroll", queueViewport);
    window.addEventListener("resize", queueViewport);
    document.addEventListener("focusin", queueViewport);
    document.addEventListener("focusout", queueViewport);
    return () => {
      navigator.serviceWorker?.removeEventListener("message", onNotification);
      alive = false;
      clearTimeout(timer);
      standalone.removeEventListener("change", sync);
      window.removeEventListener("beforeinstallprompt", before);
      window.removeEventListener("appinstalled", done);
      cancelAnimationFrame(viewportFrame);
      window.visualViewport?.removeEventListener("resize", queueViewport);
      window.visualViewport?.removeEventListener("scroll", queueViewport);
      window.removeEventListener("resize", queueViewport);
      document.removeEventListener("focusin", queueViewport);
      document.removeEventListener("focusout", queueViewport);
      delete root.dataset.keyboard;
      delete root.dataset.keyboardOpen;
      root.style.removeProperty("--visible-height");
      root.style.removeProperty("--keyboard-offset");
    };
  }, []);
  useEffect(() => {
    if (!online) return;
    let active = true;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        await registration?.update();
        const response = await fetch("/api/app-version", { cache: "no-store" });
        if (!response.ok) return;
        const version = await response.json();
        if (
          active &&
          version.commit &&
          buildInfo.commit &&
          version.commit !== buildInfo.commit
        )
          setAvailable(true);
      } catch {
        /* Keep the current document, including edits, during a connection failure. */
      }
    };
    const initial = setTimeout(check, 0),
      interval = setInterval(check, 600000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    return () => {
      active = false;
      clearTimeout(initial);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
    };
  }, [online, registration]);
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: MouseEvent) => {
      const link = (event.target as Element)?.closest?.("a[href]");
      if (
        !link ||
        link.hasAttribute("data-guarded-navigation") ||
        link.hasAttribute("download") ||
        link.getAttribute("target") === "_blank"
      )
        return;
      const href = link.getAttribute("href");
      if (!href || href.startsWith("#")) return;
      const next = new URL(href, location.href);
      if (
        next.origin === location.origin &&
        (next.pathname !== location.pathname ||
          next.search !== location.search)
      ) {
        event.preventDefault();
        event.stopPropagation();
        const targetUrl = `${next.pathname}${next.search}${next.hash}`;
        void confirmDialog({
          title: "작성 중인 내용을 버리고 이동할까요?",
          description: "저장하지 않은 변경 사항은 사라집니다.",
          confirmLabel: "이동",
          cancelLabel: "취소",
          tone: "destructive",
        }).then((confirmed) => {
          if (!confirmed) return;
          clearDeviceDirty();
          router.push(targetUrl);
        });
      }
    };
    document.addEventListener("click", guard, true);
    return () => document.removeEventListener("click", guard, true);
  }, [dirty, router]);
  async function applyUpdate() {
    if (dirty || !online) return;
    try {
      await registration?.update();
      if (registration?.waiting) {
        navigator.serviceWorker.addEventListener(
          "controllerchange",
          () => window.location.reload(),
          { once: true },
        );
        registration.waiting.postMessage({ type: "APPLY_UPDATE" });
      } else window.location.reload();
    } catch {
      setError("업데이트를 확인하지 못했습니다. 현재 화면은 유지됩니다.");
    }
  }
  const onApplyUpdate = useEffectEvent(() => {
    void applyUpdate();
  });

  useEffect(() => {
    if (!online) {
      toast.show({
        key: "pwa-offline",
        message:
          "오프라인 상태입니다. 최신 학교 자료를 확인할 수 없으니 작성 내용을 유지하고 연결 복구 후 저장하세요.",
        tone: "warning",
        persist: true,
        confirmLabel: "확인",
      });
    } else {
      toast.dismissByKey("pwa-offline");
    }
  }, [online]);

  useEffect(() => {
    if (waiting || available) {
      toast.show({
        key: "pwa-update",
        message: dirty
          ? "새 버전이 준비되었습니다. 작성 중인 내용을 저장한 후 적용할 수 있습니다."
          : "새 버전이 준비되었습니다. 다시 실행하면 새 버전이 적용됩니다.",
        tone: "info",
        persist: true,
        confirmLabel: "확인",
        action:
          !dirty && online
            ? {
                label: "새 버전 적용",
                onClick: () => onApplyUpdate(),
              }
            : undefined,
      });
    } else {
      toast.dismissByKey("pwa-update");
    }
  }, [waiting, available, dirty, online]);

  useEffect(() => {
    if (notificationPath) {
      toast.show({
        key: "pwa-notification",
        message: dirty
          ? "선택한 알림이 있습니다. 작성 내용을 저장한 뒤 열어 주세요."
          : "선택한 알림이 있습니다.",
        tone: "info",
        persist: true,
        confirmLabel: "확인",
        onConfirm: () => setNotificationPath(""),
        action: !dirty
          ? {
              label: "관련 화면 열기",
              onClick: () => {
                window.location.assign(notificationPath);
                setNotificationPath("");
              },
            }
          : undefined,
      });
    } else {
      toast.dismissByKey("pwa-notification");
    }
  }, [notificationPath, dirty]);

  useEffect(
    () => () => {
      toast.dismissByKey("pwa-offline");
      toast.dismissByKey("pwa-update");
      toast.dismissByKey("pwa-notification");
    },
    [],
  );

  return (
    <PwaContext.Provider
      value={{
        installed,
        ios,
        supported,
        waiting,
        error,
        install: prompt
          ? async () => {
              await prompt.prompt();
              await prompt.userChoice;
              setPrompt(null);
            }
          : null,
      }}
    >
      {children}
    </PwaContext.Provider>
  );
}
export function PwaInstallPanel() {
  const state = useContext(PwaContext),
    [message, setMessage] = useState("");
  const statusLabel = state.installed
    ? "설치됨"
    : state.install
      ? "설치 가능"
      : !state.supported
        ? "제한됨"
        : "브라우저 안내";

  return (
    <div className="pwa-install-panel no-print">
      <div className="pwa-install-row">
        <div className="pwa-install-copy">
          <div className="pwa-install-title-line">
            <strong>EduPlan 앱 설치</strong>
            <span
              className="pwa-install-badge"
              data-state={state.installed ? "installed" : state.install ? "ready" : "info"}
            >
              {statusLabel}
            </span>
          </div>
          {state.installed ? (
            <p className="field-hint">설치된 앱 환경으로 실행 중입니다.</p>
          ) : state.install ? (
            <p className="field-hint">
              현재 기기에 EduPlan 앱을 설치해 독립 창이나 홈 화면에서 바로 실행할 수 있습니다.
            </p>
          ) : state.ios ? (
            <p className="field-hint">
              Safari 하단의 <strong>공유 → 홈 화면에 추가</strong>로 설치할 수 있습니다. iOS/iPadOS 16.4 이상에서는 푸시 알림도 지원합니다.
            </p>
          ) : !state.supported ? (
            <p className="field-hint">
              이 브라우저 환경에서는 앱 설치 지원이 제한됩니다. 웹사이트에서 모든 기능을 그대로 이용할 수 있습니다.
            </p>
          ) : (
            <p className="field-hint">
              Chrome·Edge 등 지원 브라우저의 주소 표시줄 설치 아이콘 또는 메뉴의{" "}
              <strong>앱 설치 / 홈 화면에 추가</strong>를 이용해 주세요.
            </p>
          )}
          {(state.error || message) && (
            <p role="alert" className="field-hint">
              {message || state.error}
            </p>
          )}
        </div>
        {!state.installed && state.install && (
          <div className="pwa-install-action">
            <Button
              type="button"
              onClick={() =>
                void state
                  .install?.()
                  .catch(() =>
                    setMessage(
                      "설치 창을 열지 못했습니다. 브라우저 메뉴의 앱 설치를 이용해 주세요.",
                    ),
                  )
              }
            >
              이 기기에 설치
            </Button>
          </div>
        )}
      </div>
      <p className="field-hint pwa-install-privacy">
        학교 자료와 로그인 응답은 오프라인 캐시에 저장하지 않으며, 교수학습계획 기기 임시 초안은 로그아웃 시 정리됩니다.
      </p>
    </div>
  );
}
