import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildDefaultSchoolMenuConfig,
  canAccessMenuFeature,
  getUnplacedMenuFeatures,
  menuConfigSaveSchema,
  removeGroupSafelyFromDraft,
  resolveSchoolNavigation,
  SCHOOL_MENU_FEATURES,
  SCHOOL_MENU_FEATURE_MAP,
  type MenuDraftGroup,
} from "../../src/lib/school-menu";
import type { Context } from "../../src/lib/models";

const id = (n: number) => `17800000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [adminA, teacherA, teacherA2, adminB] = [1, 2, 3, 4].map(id);
const [schoolA, schoolB] = [10, 11].map(id);
const [legacyLink1, legacyLink2] = [30, 31].map(id);

function makeMockContext(overrides: Partial<Context> = {}): Context {
  return {
    userId: teacherA,
    email: "teacher@example.test",
    profile: { id: teacherA, display_name: "교사", default_workspace_id: schoolA } as Context["profile"],
    workspace: {
      id: schoolA,
      name: "에듀중학교",
      kind: "school",
      school_type: "중학교",
      created_at: "2026-01-01T00:00:00Z",
      owner_id: adminA,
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
    year: { id: id(90), year: 2026 } as Context["year"],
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

describe("school menu registry, permissions, and protection rules", () => {
  it("resolves default 4-group structure with tasks first in 학교 업무 and hides assigned features from unauthorized users", () => {
    const viewerCtx = makeMockContext({ role: "viewer" });
    const viewerNav = resolveSchoolNavigation({
      context: viewerCtx,
      section: "tasks",
      management: false,
      teachingManage: false,
    });

    expect(viewerNav.groups.map((g) => g.name)).toEqual([
      "교무·학사",
      "교육과정",
      "수업·평가",
      "학교 업무",
    ]);
    // Viewer sees non-assigned items only, NEVER assigned items or school settings.
    const viewerFeatures = viewerNav.groups.flatMap((g) =>
      g.items.filter((i) => i.itemType === "feature").map((i) => i.featureId),
    );
    expect(viewerFeatures).toEqual([
      "calendar",
      "plans",
      "curriculum",
      "timetable",
      "teaching",
      "tasks",
    ]);
    expect(viewerNav.groups[3].items[0]?.featureId).toBe("tasks");
    expect(viewerNav.groups[3].active).toBe(true);

    // Teacher with curriculum planning permission sees ONLY curriculum-manage among assigned items.
    const plannerCtx = makeMockContext({
      role: "viewer",
      access: {
        curriculum: true,
        calendar: false,
        timetable: false,
        assessment: false,
        staffing: false,
        plans: false,
      },
    });
    const plannerNav = resolveSchoolNavigation({
      context: plannerCtx,
      section: "curriculum",
      management: true,
      teachingManage: false,
    });
    const currGroup = plannerNav.groups[1];
    expect(currGroup.items.map((i) => ({ id: i.featureId, assigned: i.isAssigned, active: i.active }))).toEqual([
      { id: "curriculum", assigned: false, active: false },
      { id: "timetable", assigned: false, active: false },
      { id: "curriculum-manage", assigned: true, active: true },
    ]);

    // Admin sees all assigned features including settings.
    const adminCtx = makeMockContext({ role: "admin" });
    expect(
      SCHOOL_MENU_FEATURES.every((f) => canAccessMenuFeature(adminCtx, f)),
    ).toBe(true);
  });

  it("validates settings protection, blocks unsafe URL schemes, and reports unplaced features", () => {
    const missingSettings = menuConfigSaveSchema.safeParse({
      workspaceId: schoolA,
      groups: [
        {
          name: "학교 업무",
          items: [{ item_type: "feature", feature_id: "tasks" }],
        },
      ],
    });
    expect(missingSettings.success).toBe(false);

    const unsafeUrl = menuConfigSaveSchema.safeParse({
      workspaceId: schoolA,
      groups: [
        {
          name: "학교 업무",
          items: [
            { item_type: "feature", feature_id: "settings" },
            { item_type: "external_link", label: "위험", url: "javascript:alert(1)" },
          ],
        },
      ],
    });
    expect(unsafeUrl.success).toBe(false);

    const draft: MenuDraftGroup[] = [
      {
        clientId: "g1",
        slug: "academic-affairs",
        name: "교무·학사",
        items: [{ clientId: "i1", item_type: "feature", feature_id: "calendar" }],
      },
      {
        clientId: "g2",
        slug: "school-work",
        name: "학교 업무",
        items: [{ clientId: "i2", item_type: "feature", feature_id: "settings" }],
      },
    ];
    const unplaced = getUnplacedMenuFeatures(draft);
    expect(unplaced.some((f) => f.id === "tasks")).toBe(true);
    expect(unplaced.some((f) => f.id === "settings")).toBe(false);

    const removed = removeGroupSafelyFromDraft(draft, "g2");
    expect(removed.ok).toBe(true);
    if (removed.ok) {
      expect(removed.settingsMovedTo).toBe("교무·학사");
      expect(
        removed.groups[0].items.some(
          (i) => i.item_type === "feature" && i.feature_id === "settings",
        ),
      ).toBe(true);
    }

    const blockedLast = removeGroupSafelyFromDraft([draft[1]], "g2");
    expect(blockedLast.ok).toBe(false);
  });

  it("maps legacy school_links into 학교 업무 during pre-migration fallback without data loss", () => {
    const config = buildDefaultSchoolMenuConfig({
      workspaceId: schoolA,
      legacyLinks: [
        {
          id: legacyLink1,
          workspace_id: schoolA,
          name: "업무포털",
          url: "https://portal.example.kr",
          category: "common",
          icon: "globe",
          position: 10,
        },
      ],
    });
    const workGroup = config.groups.find((g) => g.slug === "school-work")!;
    const migrated = config.items.find((i) => i.legacy_school_link_id === legacyLink1);
    expect(migrated).toMatchObject({
      group_id: workGroup.id,
      item_type: "external_link",
      label: "업무포털",
      url: "https://portal.example.kr",
    });
    expect(SCHOOL_MENU_FEATURE_MAP.get("settings")?.protected).toBe(true);
  });
});

describe("school online staffroom menu database migration, RLS, and isolation", () => {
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
    // Apply all migrations BEFORE our new one, seed pre-existing schools + legacy school_links,
    // then apply our new migration to verify real legacy data migration + idempotency!
    const targetMigration = "20261223080000_school_online_staffroom_menus.sql";
    for (const file of files) {
      if (file >= targetMigration) continue;
      await db.exec(sanitize(readFileSync(`supabase/migrations/${file}`, "utf8")));
    }

    // Seed two isolated schools + 4 users + 2 legacy school_links in schoolA BEFORE applying migration.
    for (const [uid, email] of [
      [adminA, "admin-a@test.kr"],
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
      adminA,
      schoolB,
      adminB,
    );
    await q(
      "insert into public.schools(id,region) values($1,'서울'),($2,'부산')",
      schoolA,
      schoolB,
    );
    await q(
      "insert into public.workspace_members(workspace_id,user_id,role) values($1,$2,'admin'),($1,$3,'viewer'),($1,$4,'editor'),($5,$6,'admin')",
      schoolA,
      adminA,
      teacherA,
      teacherA2,
      schoolB,
      adminB,
    );
    await q(
      `insert into public.school_links(id,workspace_id,name,url,category,icon,position)
       values ($1,$3,'업무포털','https://portal.school.kr','common','globe',10),
              ($2,$3,'가정통신문 대장','https://docs.school.kr/letters','documents','clipboard',20)`,
      legacyLink1,
      legacyLink2,
      schoolA,
    );

    // Apply our new migration AND re-apply it once more to verify idempotency & zero duplicate rows.
    const migrationSql = sanitize(
      readFileSync(`supabase/migrations/${targetMigration}`, "utf8"),
    );
    await db.exec(migrationSql);
    await db.exec(migrationSql);

    // Apply all subsequent migrations in chronological order (including safeupdate fixes).
    for (const file of files) {
      if (file <= targetMigration) continue;
      await db.exec(sanitize(readFileSync(`supabase/migrations/${file}`, "utf8")));
    }

    await db.exec("set role authenticated");
  });

  afterAll(async () => {
    await db.close();
  });

  it("migrates existing public.school_links idempotently without deleting legacy rows", async () => {
    await as(adminA);
    const legacyRows = await q(
      "select id, name from public.school_links where workspace_id=$1 order by position",
      schoolA,
    );
    expect(legacyRows.rows).toHaveLength(2);

    const groups = await q<{ id: string; slug: string; name: string }>(
      "select id, slug, name from public.school_menu_groups where workspace_id=$1 order by sort_order",
      schoolA,
    );
    expect(groups.rows.map((r) => r.name)).toEqual([
      "교무·학사",
      "교육과정",
      "수업·평가",
      "학교 업무",
    ]);

    const migratedLinks = await q<{ label: string; url: string; legacy_school_link_id: string }>(
      "select label, url, legacy_school_link_id from public.school_menu_items where workspace_id=$1 and item_type='external_link' order by sort_order",
      schoolA,
    );
    expect(migratedLinks.rows).toEqual([
      {
        label: "업무포털",
        url: "https://portal.school.kr",
        legacy_school_link_id: legacyLink1,
      },
      {
        label: "가정통신문 대장",
        url: "https://docs.school.kr/letters",
        legacy_school_link_id: legacyLink2,
      },
    ]);
  });

  it("enforces school isolation, admin-only menu editing, settings protection, and personal link isolation", async () => {
    // 1. School B admin cannot read School A menu groups/items via RLS.
    await as(adminB);
    const crossRead = await q(
      "select id from public.school_menu_groups where workspace_id=$1",
      schoolA,
    );
    expect(crossRead.rows).toHaveLength(0);

    // 2. Non-admin member in School A cannot edit School A menu config.
    await as(teacherA);
    await expect(
      q(
        "select public.save_school_menu_config($1, $2::jsonb)",
        schoolA,
        JSON.stringify([
          {
            name: "무단 변경",
            items: [{ item_type: "feature", feature_id: "settings" }],
          },
        ]),
      ),
    ).rejects.toThrow(/관리자/);

    // 3. School A admin cannot omit 'settings' feature.
    await as(adminA);
    await expect(
      q(
        "select public.save_school_menu_config($1, $2::jsonb)",
        schoolA,
        JSON.stringify([
          {
            name: "학교 업무",
            items: [{ item_type: "feature", feature_id: "tasks" }],
          },
        ]),
      ),
    ).rejects.toThrow(/학교 설정/);

    // 4. School A admin adds custom top menu '학생생활' while keeping existing groups & settings.
    const currentGroups = await q<{ id: string; slug: string; name: string }>(
      "select id, slug, name from public.school_menu_groups where workspace_id=$1 order by sort_order",
      schoolA,
    );
    const workGroup = currentGroups.rows.find((g) => g.slug === "school-work")!;
    const existingLinks = await q<{ id: string; label: string; url: string }>(
      "select id, label, url from public.school_menu_items where workspace_id=$1 and item_type='external_link' order by sort_order",
      schoolA,
    );

    await q(
      "select public.save_school_menu_config($1, $2::jsonb)",
      schoolA,
      JSON.stringify([
        {
          id: workGroup.id,
          slug: workGroup.slug,
          name: workGroup.name,
          items: [
            { item_type: "feature", feature_id: "tasks" },
            { item_type: "feature", feature_id: "settings" },
            ...existingLinks.rows.map((l) => ({
              id: l.id,
              item_type: "external_link",
              label: l.label,
              url: l.url,
            })),
          ],
        },
        {
          name: "학생생활",
          items: [
            {
              item_type: "external_link",
              label: "생활지도 양식",
              url: "https://life.school.kr",
            },
          ],
        },
      ]),
    );

    const afterCustom = await q<{ id: string; name: string }>(
      "select id, name from public.school_menu_groups where workspace_id=$1 order by sort_order",
      schoolA,
    );
    const lifeGroup = afterCustom.rows.find((g) => g.name === "학생생활")!;
    expect(lifeGroup).toBeDefined();

    // 5. Teacher A creates personal links in '학생생활' and '학교 업무'; Teacher A2 & Admin B cannot see or edit them.
    await as(teacherA);
    const pLinkLife = (
      await q<{ id: string }>(
        "select public.save_user_menu_link($1, null, $2, '내 담임 상담표', 'https://my.school.kr/counsel') as id",
        schoolA,
        lifeGroup.id,
      )
    ).rows[0].id;
    const pLinkWork = (
      await q<{ id: string }>(
        "select public.save_user_menu_link($1, null, $2, '개인 업무 메모', 'https://my.school.kr/memo') as id",
        schoolA,
        workGroup.id,
      )
    ).rows[0].id;

    // Unsafe personal URL blocked at DB.
    await expect(
      q(
        "select public.save_user_menu_link($1, null, $2, '위험', 'javascript:alert(1)')",
        schoolA,
        workGroup.id,
      ),
    ).rejects.toThrow(/유효한 주소/);

    // Same-school second user cannot see or mutate teacherA's personal links.
    await as(teacherA2);
    const seenByPeer = await q(
      "select id from public.user_menu_links where workspace_id=$1",
      schoolA,
    );
    expect(seenByPeer.rows).toHaveLength(0);
    await expect(
      q(
        "select public.save_user_menu_link($1, $2, $3, '탈취', 'https://evil.example')",
        schoolA,
        pLinkLife,
        workGroup.id,
      ),
    ).rejects.toThrow(/권한/);

    // Other school admin cannot add personal link into School A.
    await as(adminB);
    await expect(
      q(
        "select public.save_user_menu_link($1, null, null, '침입', 'https://evil.example')",
        schoolA,
      ),
    ).rejects.toThrow(/권한/);

    // 6. Admin A resets School A menu to defaults:
    //    - All 3 school external links (2 migrated + 1 from deleted '학생생활') MUST survive!
    //    - Teacher A's personal link in deleted '학생생활' MUST survive as group_id IS NULL (unplaced)!
    //    - Teacher A's personal link in surviving '학교 업무' stays attached to workGroup!
    await as(adminA);
    await q("select public.reset_school_menu_config($1)", schoolA);

    const extAfterReset = await q<{ label: string }>(
      "select label from public.school_menu_items where workspace_id=$1 and item_type='external_link' order by sort_order",
      schoolA,
    );
    expect(extAfterReset.rows.map((r) => r.label)).toEqual([
      "업무포털",
      "가정통신문 대장",
      "생활지도 양식",
    ]);

    await as(teacherA);
    const personalAfterReset = await q<{ id: string; group_id: string | null; label: string }>(
      "select id, group_id, label from public.user_menu_links where workspace_id=$1 order by label",
      schoolA,
    );
    expect(personalAfterReset.rows).toEqual([
      { id: pLinkWork, group_id: workGroup.id, label: "개인 업무 메모" },
      { id: pLinkLife, group_id: null, label: "내 담임 상담표" },
    ]);
  });

  it("keeps menu save/reset RPCs pg-safeupdate compatible and preserves legacy link IDs across edits", async () => {
    // Verify deployed function bodies contain neither pg_temp tables nor unqualified DELETE/UPDATE statements
    // (Supabase's PostgREST authenticator role preloads pg-safeupdate, rejecting DELETE/UPDATE without WHERE).
    const defs = await q<{ proname: string; def: string }>(
      `select p.proname, pg_get_functiondef(p.oid) as def
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'private'
         and p.proname in ('save_school_menu_config', 'reset_school_menu_config')
       order by p.proname`,
    );
    expect(defs.rows).toHaveLength(2);
    for (const row of defs.rows) {
      expect(row.def.toLowerCase()).not.toContain("pg_temp");
      for (const stmt of row.def.split(";")) {
        const clean = stmt.replace(/--[^\n]*/g, "").replace(/\s+/g, " ").trim().toLowerCase();
        if (/\bdelete\s+from\b/.test(clean)) {
          expect(clean).toMatch(/\bwhere\b/);
        }
        if (/(^|\s)update\s+(public\.|private\.)?[a-z_][a-z0-9_.]*\s+set\b/.test(clean) && !clean.includes("on conflict")) {
          expect(clean).toMatch(/\bwhere\b/);
        }
      }
    }

    // Verify legacy_school_link_id survives edits and foreign/unknown item IDs cannot trigger PK collisions.
    await as(adminA);
    const groups = await q<{ id: string; slug: string | null; name: string }>(
      "select id, slug, name from public.school_menu_groups where workspace_id=$1 order by sort_order",
      schoolA,
    );
    const workGroup = groups.rows.find((g) => g.slug === "school-work")!;
    const extItems = await q<{ id: string; label: string; url: string; legacy_school_link_id: string | null }>(
      "select id, label, url, legacy_school_link_id from public.school_menu_items where workspace_id=$1 and item_type='external_link' order by sort_order",
      schoolA,
    );
    const legacyRow = extItems.rows.find((r) => r.legacy_school_link_id === legacyLink1)!;
    expect(legacyRow).toBeDefined();

    await q(
      "select public.save_school_menu_config($1, $2::jsonb)",
      schoolA,
      JSON.stringify([
        {
          id: workGroup.id,
          slug: workGroup.slug,
          name: "학교 공통 업무",
          items: [
            { item_type: "feature", feature_id: "settings" },
            {
              id: legacyRow.id,
              item_type: "external_link",
              label: "업무포털(수정)",
              url: legacyRow.url,
            },
            {
              id: id(999), // unknown external UUID must be assigned a fresh ID cleanly
              item_type: "external_link",
              label: "신규 포털",
              url: "https://new.school.kr",
            },
          ],
        },
      ]),
    );

    const afterSave = await q<{ id: string; label: string; legacy_school_link_id: string | null }>(
      "select id, label, legacy_school_link_id from public.school_menu_items where workspace_id=$1 and item_type='external_link' order by sort_order",
      schoolA,
    );
    expect(afterSave.rows).toHaveLength(2);
    expect(afterSave.rows[0]).toEqual({
      id: legacyRow.id,
      label: "업무포털(수정)",
      legacy_school_link_id: legacyLink1,
    });
    expect(afterSave.rows[1].label).toBe("신규 포털");
    expect(afterSave.rows[1].id).not.toBe(id(999));
  });

  it("seeds approved school metadata once, respecting deleted links and cross-school isolation", async () => {
    await as(adminB);
    await q("update public.schools set neis_office_code='C10',neis_school_code='1234567',homepage_url='https://school.example.org' where id=$1",schoolB);
    const contents=async ()=>(await q(`select coalesce(i.label,i.feature_id) name from public.school_menu_items i
      join public.school_menu_groups g on g.id=i.group_id where g.slug='school-work' and i.workspace_id=$1 order by i.sort_order`,schoolB)).rows;
    expect(await contents()).toEqual(["tasks","settings","업무포털","EVPN","부산광역시교육청","학교 홈페이지"].map(name=>({name})));
    await db.exec("reset role");
    await q("delete from public.school_menu_items where workspace_id=$1 and label='EVPN'",schoolB);
    await db.exec("set role authenticated");
    await q("update public.schools set homepage_url='https://updated.example.org' where id=$1",schoolB);
    expect(await contents()).toHaveLength(5);
    await as(adminA);
    expect(await contents()).toHaveLength(0);
    await expect(q("select private.seed_regional_links($1)",schoolB)).rejects.toMatchObject({code:"42501"});
  });

  it("adds three links on insert with no homepage and uses the Gyeongbuk EVPN address",async()=>{
    await db.exec("reset role");
    const school=id(880);
    await q("insert into public.workspaces(id,kind,owner_id,name,school_type) values($1,'school',$2,'테스트중학교','중학교')",school,adminB);
    await q("insert into public.schools(id,region,neis_office_code,neis_school_code) values($1,'경북','R10','2222222')",school);
    const result=await q("select url from public.school_menu_items where workspace_id=$1 and item_type='external_link' order by sort_order",school);
    expect(result.rows).toEqual(["https://gbe.eduptl.kr","https://evpn.gbe.kr","https://www.gbe.kr"].map(url=>({url})));
    await db.exec("set role authenticated");
  });

  it("seeds the correct regional URLs for all 17 codes without mixing school spaces", async()=>{
    const codes="BCDEFGHIJKMNPQRST";
    const names="sen pen dge ice gen dje use sje goe gwe cbe cne jbe jne gbe gne jje".split(" ");
    await db.exec("reset role");
    try{
      for(const [index,abbr] of names.entries()){
        const school=id(9000+index);
        const suffix=abbr==="gbe"?"gbe.kr":abbr+".go.kr";
        await q("insert into workspaces(id,kind,owner_id,name,school_type) values($1,'school',$2,$3,'중학교')",school,adminB,"확인학교"+index);
        await q("insert into schools(id,region,neis_office_code,neis_school_code) values($1,$2,$3,$4)",school,"지역"+index,codes[index]+"10",String(7000000+index));
        await q("select private.seed_regional_links($1)",school);
        const links=await q(`select i.url from public.school_menu_items i join public.school_menu_groups g on g.id=i.group_id
          where i.workspace_id=$1 and g.workspace_id=$1 and g.slug='school-work' and i.item_type='external_link' order by i.sort_order`,school);
        expect(links.rows).toEqual([`https://${abbr}.eduptl.kr`,`https://evpn.${suffix}`,`https://www.${suffix}`].map(url=>({url})));
      }
    }finally{await db.exec("set role authenticated");}
  },30000);
});
