import { readFileSync } from "node:fs";
import { test } from "@playwright/test";
import { z } from "zod";

type FixtureVariable = "EDUPLAN_TASK_FIXTURES" | "EDUPLAN_SCHOOL_REFORM_FIXTURES";

function missingFixture(name: string): never {
  const message = `격리된 Supabase 가상 학교의 인증 검증 자료 ${name}가 필요합니다.`;
  if (process.env.EDUPLAN_REQUIRE_AUTH_E2E !== "1") test.skip(true, message);
  throw new Error(message);
}

// Only call inside a test. Listing tests and running public scenarios must not read accounts.
function readAcceptanceFixture(variable?: FixtureVariable): unknown {
  const path = variable ? process.env[variable] : ".test-secrets.json";
  if (!path) return missingFixture(variable ?? ".test-secrets.json");
  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch (error) {
    // A path explicitly supplied by the operator must resolve.
    if (!variable && (error as NodeJS.ErrnoException).code === "ENOENT") return missingFixture(path);
    throw error;
  }
  try {
    return JSON.parse(raw);
  } catch {
    // JSON.parse errors can include fragments of a password.
    throw new Error(`${variable ?? path} 인증 검증 자료의 JSON 형식을 확인해 주세요.`);
  }
}

const credentials = z.object({ email: z.email(), password: z.string().min(1) });
const accounts = z.object({
  users: z.array(credentials.extend({ role: z.string() })),
});
const taskScenario = z.object({
  workspace: z.uuid(),
  year: z.number().int(),
  sender: credentials,
  recipient: credentials,
  second: credentials,
  administrator: credentials,
  sourceId: z.string().min(1).optional(),
  sourceTitle: z.string().min(1).optional(),
});

export function acceptanceTaskScenario() {
  const parsed = taskScenario.safeParse(readAcceptanceFixture("EDUPLAN_TASK_FIXTURES"));
  if (!parsed.success) throw new Error("EDUPLAN_TASK_FIXTURES의 학교, 학년도와 가상 계정을 확인해 주세요.");
  return parsed.data;
}

export function acceptanceAccount(role: "admin" | "invitee", variable?: "EDUPLAN_SCHOOL_REFORM_FIXTURES") {
  const parsed = accounts.safeParse(readAcceptanceFixture(variable));
  const matches = parsed.data?.users.filter(user => user.role === role);
  if (matches?.length !== 1) throw new Error(`인증 검증 자료의 ${role} 계정과 필수 항목을 확인해 주세요.`);
  return matches[0];
}
