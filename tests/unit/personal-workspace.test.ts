import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PERSONAL_WORKSPACE_MAX_FAVORITES,
  formatTeacherDisplayName,
  formatTeacherSubtitle,
  listSelectableFavoriteFeatures,
  personalWorkspaceSaveSchema,
  resolvePersonalFavorites,
  type UserWorkspaceFavoriteRecord,
} from "../../src/lib/personal-workspace";
import type { Context } from "../../src/lib/models";

const id = (n: number) => `18900000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [teacherA, teacherA2, adminB] = [1, 2, 3].map(id);
const [schoolA, schoolB] = [10, 11].map(id);

function makeContext(overrides: Partial<Context> = {}): Context {
  return {
    userId: teacherA,
    email: "teacher@example.test",
    profile: {
      id: teacherA,
      display_name: "유선우",
      default_workspace_id: schoolA,
    } as Context["profile"],
    workspace: {
      id: schoolA,
      name: "에듀중학교",
      kind: "school",
      school_type: "중학교",
      created_at: "2026-01-01T00:00:00Z",
      owner_id: teacherA,
      hidden_menus: [],
    },
    workspaces: [],
    role: "viewer",
    access: {
      curriculum: false,
      calendar: false,
      timetable: false,
      assessment: false,
      staffing: false,
      plans: false,
    },
    schoolType: "중학교",
    grades: [1, 2, 3],
    years: [],
    year: { id: id(90), year: 2027 } as Context["year"],
    annual: null,
    semesters: [],
    classes: [],
    events: [],
    activities: [],
    groups: [],
    subjects: [],
    plans: [],
    hours: [],
    members: [],
    invitations: [],
    ...overrides,
  };
}

describe("personal workspace domain helpers and validation", () => {
  it("formats teacher display names and optional subject/department without defaults", () => {
    expect(formatTeacherDisplayName("유선우")).toBe("유선우 선생님");
    expect(formatTeacherDisplayName("유선우 선생님")).toBe("유선우 선생님");
    expect(formatTeacherDisplayName("   ")).toBe("선생님");

    expect(formatTeacherSubtitle("국어", "교무지원부")).toBe("국어 · 교무지원부");
    expect(formatTeacherSubtitle("수학", "")).toBe("수학");
    expect(formatTeacherSubtitle("", "연구부")).toBe("연구부");
    expect(formatTeacherSubtitle("  ", "  ")).toBe("");
  });

  it("validates up to 6 favorites and rejects unsafe URLs or extra items", () => {
    const valid = personalWorkspaceSaveSchema.safeParse({
      workspaceId: schoolA,
      subjectLabel: "국어",
      departmentLabel: "교무지원부",
      favorites: [
        { itemType: "feature", featureId: "plans", label: "업무계획" },
        {
          itemType: "external_link",
          label: "나이스",
          url: "https://www.neis.go.kr",
        },
      ],
    });
    expect(valid.success).toBe(true);

    const tooMany = personalWorkspaceSaveSchema.safeParse({
      workspaceId: schoolA,
      subjectLabel: "",
      departmentLabel: "",
      favorites: Array.from({ length: PERSONAL_WORKSPACE_MAX_FAVORITES + 1 }, (_, i) => ({
        itemType: "external_link" as const,
        label: `링크 ${i + 1}`,
        url: `https://example.com/${i + 1}`,
      })),
    });
    expect(tooMany.success).toBe(false);

    const unsafeUrl = personalWorkspaceSaveSchema.safeParse({
      workspaceId: schoolA,
      subjectLabel: "",
      departmentLabel: "",
      favorites: [
        { itemType: "external_link", label: "위험", url: "javascript:alert(1)" },
      ],
    });
    expect(unsafeUrl.success).toBe(false);
  });

  it("filters favorite internal features by current user permissions", () => {
    const viewerCtx = makeContext({ role: "viewer" });
    const selectable = listSelectableFavoriteFeatures(viewerCtx).map((f) => f.id);
    expect(selectable).toContain("plans");
    expect(selectable).not.toContain("settings");
    expect(selectable).not.toContain("curriculum-manage");

    const rows: UserWorkspaceFavoriteRecord[] = [
      {
        id: id(101),
        workspace_id: schoolA,
        owner_user_id: teacherA,
        item_type: "feature",
        feature_id: "settings",
        label: "학교 설정",
        url: null,
        sort_order: 0,
      },
      {
        id: id(102),
        workspace_id: schoolA,
        owner_user_id: teacherA,
        item_type: "feature",
        feature_id: "plans",
        label: "주간 업무계획",
        url: null,
        sort_order: 10,
      },
      {
        id: id(103),
        workspace_id: schoolA,
        owner_user_id: teacherA,
        item_type: "external_link",
        feature_id: null,
        label: "교육청",
        url: "https://www.pen.go.kr",
        sort_order: 20,
      },
    ];

    const resolved = resolvePersonalFavorites(viewerCtx, rows);
    expect(resolved).toEqual([
      {
        id: id(102),
        itemType: "feature",
        featureId: "plans",
        label: "주간 업무계획",
        href: `/app/${schoolA}/plans?year=2027`,
        external: false,
      },
      {
        id: id(103),
        itemType: "external_link",
        label: "교육청",
        href: "https://www.pen.go.kr",
        external: true,
      },
    ]);
  });
});

describe("personal workspace migration, atomic RPC, and owner/school RLS isolation", () => {
  const db = new PGlite();
  const q = <T = Record<string, unknown>>(sql: string, ...params: unknown[]) =>
    db.query<T>(sql, params);
  const as = (actor: string) =>
    q("select set_config('request.jwt.claim.sub',$1,false)", actor);

  beforeAll(async () => {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema extensions; create schema vault;
      create table vault.decrypted_secrets(id uuid,decrypted_secret text);
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function auth.role() returns text language sql stable as $$select 'service_role'::text$$;
      create function extensions.jsonb_matches_schema(json,jsonb) returns boolean language sql immutable as $$select true$$;
      create function extensions.digest(text,text) returns bytea language sql immutable as $$select decode(md5($1),'hex')$$;
      grant usage on schema auth,extensions to authenticated,anon;
      grant execute on function auth.uid() to authenticated,anon;
    `);
    const sanitize = (sql: string) =>
      sql
        .replace(/create extension if not exists (pgcrypto|pg_jsonschema|pg_net) with schema extensions;/g, "")
        .replace("create extension if not exists pg_cron;", "");
    const files = readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort();
    const targetMigration = "20261223140000_personal_workspace_home.sql";
    for (const file of files) {
      if (file >= targetMigration) continue;
      await db.exec(sanitize(readFileSync(`supabase/migrations/${file}`, "utf8")));
    }

    for (const [uid, email] of [
      [teacherA, "teacher-a@test.kr"],
      [teacherA2, "teacher-a2@test.kr"],
      [adminB, "admin-b@test.kr"],
    ] as const) {
      await q(
        "insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",
        uid,
        email,
      );
    }
    await q(
      "insert into public.workspaces(id,kind,owner_id,name,school_type) values($1,'school',$2,'가나중학교','중학교'),($3,'school',$4,'다라고등학교','고등학교')",
      schoolA,
      teacherA,
      schoolB,
      adminB,
    );
    await q(
      "insert into public.schools(id,region) values($1,'서울'),($2,'부산')",
      schoolA,
      schoolB,
    );
    await q(
      "insert into public.workspace_members(workspace_id,user_id,role) values($1,$2,'viewer'),($1,$3,'admin'),($4,$5,'admin')",
      schoolA,
      teacherA,
      teacherA2,
      schoolB,
      adminB,
    );

    const migrationSql = sanitize(
      readFileSync(`supabase/migrations/${targetMigration}`, "utf8"),
    );
    await db.exec(migrationSql);
    // Re-apply to verify idempotency.
    await db.exec(migrationSql);

    for (const file of files) {
      if (file <= targetMigration) continue;
      await db.exec(sanitize(readFileSync(`supabase/migrations/${file}`, "utf8")));
    }

    await db.exec("set role authenticated");
  });

  afterAll(async () => {
    await db.close();
  });

  it("saves preferences and favorites atomically and isolates them per user and school", async () => {
    await as(teacherA);
    const saved = await q<{ res: { subjectLabel: string; departmentLabel: string; favorites: UserWorkspaceFavoriteRecord[] } }>(
      "select public.save_personal_workspace_settings($1,$2,$3,$4::jsonb) as res",
      schoolA,
      "국어",
      "교무지원부",
      JSON.stringify([
        { itemType: "feature", featureId: "plans", label: "업무계획" },
        { itemType: "external_link", label: "나이스", url: "https://www.neis.go.kr" },
      ]),
    );
    expect(saved.rows[0].res.subjectLabel).toBe("국어");
    expect(saved.rows[0].res.departmentLabel).toBe("교무지원부");
    expect(saved.rows[0].res.favorites).toHaveLength(2);
    expect(saved.rows[0].res.favorites.map((f) => f.label)).toEqual(["업무계획", "나이스"]);

    // Another member in the SAME school (even admin!) cannot see teacherA's preferences or favorites.
    await as(teacherA2);
    const otherPrefs = await q(
      "select * from public.user_workspace_preferences where workspace_id=$1",
      schoolA,
    );
    const otherFavs = await q(
      "select * from public.user_workspace_favorites where workspace_id=$1",
      schoolA,
    );
    expect(otherPrefs.rows).toHaveLength(0);
    expect(otherFavs.rows).toHaveLength(0);

    // Non-member from schoolB cannot save into schoolA.
    await as(adminB);
    await expect(
      q(
        "select public.save_personal_workspace_settings($1,$2,$3,$4::jsonb)",
        schoolA,
        "수학",
        "교무부",
        "[]",
      ),
    ).rejects.toThrow();

    // Reject > 6 favorites and javascript: URLs at DB RPC layer too.
    await as(teacherA);
    await expect(
      q(
        "select public.save_personal_workspace_settings($1,$2,$3,$4::jsonb)",
        schoolA,
        "국어",
        "교무지원부",
        JSON.stringify(
          Array.from({ length: 7 }, (_, i) => ({
            itemType: "external_link",
            label: `링크${i}`,
            url: `https://example.com/${i}`,
          })),
        ),
      ),
    ).rejects.toThrow();

    await expect(
      q(
        "select public.save_personal_workspace_settings($1,$2,$3,$4::jsonb)",
        schoolA,
        "국어",
        "교무지원부",
        JSON.stringify([
          { itemType: "external_link", label: "XSS", url: "javascript:alert(1)" },
        ]),
      ),
    ).rejects.toThrow();
  });

  it("persists home widget layouts per user and blocks cross-school or non-object writes", async () => {
    await as(teacherA);
    const payload = {
      pc: [{ instanceId: "w1", type: "today-lessons", size: "2x6", x: 0, y: 0 }],
      mobile: [{ instanceId: "m1", type: "today-meal", size: "4x2", x: 0, y: 0 }],
    };
    const saved = await q<{ res: typeof payload }>(
      "select public.save_home_widget_layouts($1, $2::jsonb) as res",
      schoolA,
      JSON.stringify(payload),
    );
    expect(saved.rows[0].res.pc).toHaveLength(1);
    expect(saved.rows[0].res.mobile).toHaveLength(1);

    // Another member in the same school cannot read teacherA's home_layouts via RLS.
    await as(teacherA2);
    const other = await q(
      "select home_layouts from public.user_workspace_preferences where workspace_id=$1",
      schoolA,
    );
    expect(other.rows).toHaveLength(0);

    // Non-member from another school cannot write home_layouts into schoolA.
    await as(adminB);
    await expect(
      q("select public.save_home_widget_layouts($1, $2::jsonb)", schoolA, JSON.stringify(payload)),
    ).rejects.toThrow();

    // Non-object JSON is rejected at DB boundary.
    await as(teacherA);
    await expect(
      q("select public.save_home_widget_layouts($1, $2::jsonb)", schoolA, JSON.stringify([1, 2, 3])),
    ).rejects.toThrow();
  });
});
