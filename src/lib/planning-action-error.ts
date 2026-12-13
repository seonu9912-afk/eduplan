import { z } from "zod";
import { permissionRequiredMessage } from "./planning-permission-matrix";

const messages = {
  curriculum: {
    conflict: "편성표가 변경되었습니다. 최신 저장본을 확인한 뒤 다시 시도해 주세요.",
    fallback: "교육과정 처리 결과를 확인하지 못했습니다. 연결 상태와 최신 편성표를 확인해 주세요.",
  },
  timetable: {
    conflict: "최신 시간표나 조정안이 변경됐어요. 다시 불러온 뒤 확인하세요.",
    fallback: "일과 확정 결과를 확인하지 못했어요. 연결 상태와 변경 이력을 확인하세요.",
  },
};

// The planning RPCs raise short Korean guidance for domain checks (P0001,
// 22023). Never forward generic PostgREST messages, details, hints or stacks.
function guidance(value: unknown) {
  return typeof value === "string" && /^[가-힣][가-힣0-9 ·~,.]{1,200}\.$/.test(value)
    ? value
    : undefined;
}

export function planningActionError(error: unknown, domain: keyof typeof messages) {
  const { conflict, fallback } = messages[domain];
  if (error instanceof z.ZodError) {
    return guidance(error.issues[0]?.message) ?? "입력값과 최신 저장 자료의 형식을 확인해 주세요.";
  }
  if (!error || typeof error !== "object") return fallback;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (code === "40001") return conflict;
  if (code === "42501") return permissionRequiredMessage(domain);
  if (code === "P0001" || code === "22023" || (code === undefined && error instanceof Error))
    return guidance(message) ?? fallback;
  return fallback;
}
