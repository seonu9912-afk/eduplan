"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { StatusText } from "@/components/ui/workspace-content";

const options = [0, 1, 2, 3, 5, 10, 15];
const permissionLabels = {
  default: "권한 미설정",
  granted: "권한 허용됨",
  denied: "권한 차단됨",
  unsupported: "지원하지 않는 브라우저",
};

export function LessonReminderSettings({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  const [lead, setLead] = useState(2);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState("");
  const [permissionError, setPermissionError] = useState("");
  const prefKey = `eduplan-reminder:${workspaceId}:${userId}`;
  useEffect(() => {
    function syncPermission() {
      setPermission(window.Notification?.permission ?? "unsupported");
    }
    const timer = window.setTimeout(() => {
      syncPermission();
      try {
        const stored = localStorage.getItem(prefKey);
        if (stored !== null) {
          const saved = Number(stored);
          if (options.includes(saved)) setLead(saved);
        }
      } catch {}
    }, 0);
    window.addEventListener("focus", syncPermission);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", syncPermission);
    };
  }, [prefKey]);

  async function requestPermission() {
    setRequesting(true);
    try {
      setPermission(await Notification.requestPermission());
      setPermissionError("");
    } catch {
      setPermissionError("알림 권한을 요청하지 못했습니다. 브라우저의 사이트 설정을 확인해 주세요.");
    } finally {
      setRequesting(false);
    }
  }

  return <div className="lesson-reminder-settings">
    <label>
      <strong>수업 전 안내 시간</strong>
      <select value={lead} onChange={(event) => {
        const value = Number(event.target.value);
        try {
          localStorage.setItem(prefKey, String(value));
          setLead(value);
          window.dispatchEvent(new Event("eduplan-reminder-settings"));
          setError("");
        } catch {
          setError("이 브라우저에 알림 설정을 저장할 수 없습니다.");
        }
      }}>
        {options.map((value) => <option key={value} value={value}>{value ? `${value}분 전` : "끄기"}</option>)}
      </select>
    </label>
    {error && <p role="alert" className="operations-warning">{error}</p>}
    <div className="lesson-reminder-browser">
      <div>
        <div className="lesson-reminder-heading">
          <strong>브라우저 알림</strong>
          <StatusText tone={permission === "granted" ? "success" : permission === "denied" ? "warning" : "neutral"}>{permissionLabels[permission]}</StatusText>
        </div>
        <p className="muted-small">
          {!lead ? "수업 전 안내가 꺼져 있습니다."
            : permission === "denied" ? "화면 안에서만 안내합니다. 브라우저의 사이트 설정에서 알림을 허용할 수 있습니다."
            : permission === "unsupported" ? "화면 안에서만 안내합니다."
            : permission === "granted" ? "에듀플랜을 열어 둔 동안 수업 전에 알림을 받습니다."
            : "허용하면 에듀플랜을 열어 둔 동안 브라우저로도 안내합니다."}
        </p>
      </div>
      {permission === "default" && <Button variant="outline" disabled={requesting} onClick={requestPermission}>
        {requesting ? "권한 요청 중" : "브라우저 알림 사용"}
      </Button>}
    </div>
    {permissionError && permission === "default" && <p role="alert" className="operations-warning">{permissionError}</p>}
  </div>;
}
