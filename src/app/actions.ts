"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  academicSchema,
  gradesForSchoolType,
  schoolTypeSchema,
  eventSchema,
  hourSchema,
  schoolYearSchema,
  uuid,
} from "@/lib/domain";
import { curriculumDraft, curriculumSource } from "@/lib/curriculum-draft";
import {
  middleRevisionForCohort,
  middleCurriculumCatalog,
  type MiddleRevision,
} from "@/lib/middle-curriculum";
import { subjectIsUsedInDesign, subjectIsUsedInSnapshotHours } from "@/lib/curriculum-subject-removal";
import type { Result, Role } from "@/lib/models";
import { requirePlanPermission } from "@/lib/plan-permissions.server";
import type { PlanningDomain } from "@/lib/planning-completion";
import { neisSchoolCode, schoolLinkFields, weatherGrid } from "@/lib/external-links";
import { findNeisSchools, findNeisLocationSchools, matchesNeisSchoolLevel, readNeisSchool, readNeisClassPreview } from "@/lib/neis";
import { resolveSchoolWeatherLocation, filterWeatherLocationSchools } from "@/lib/weather-location";
import { findLiveSchoolLocations, readLiveSchoolLocation, resolveLatestSchoolWeatherLocation } from "@/lib/school-location-api";
import { villageForecastGrid } from "@/lib/school-location";
import {
  findNearestKoreaWeatherRegion,
  getKoreaWeatherRegionById,
  resolveRegionWeatherFromAddress,
  searchKoreaWeatherRegions,
} from "@/lib/korea-weather-regions";
import type { WeatherLocationCandidate } from "@/lib/school-public-data-model";

function userError(error: unknown): string {
  if (error instanceof z.ZodError)
    return error.issues[0]?.message || "입력값을 확인해 주세요.";
  const e = error as { code?: string; message?: string };
  if (e.code === "23505")
    return "이미 등록된 항목입니다. 이름이나 학년도를 확인해 주세요.";
  if (e.code === "23503")
    return "연결된 자료의 범위를 확인해 주세요. 참조 중인 자료를 삭제하려면 먼저 연결을 해제해야 합니다.";
  if (e.code === "23514") return "입력값이 허용 범위를 벗어났습니다.";
  if (e.code === "42501")
    return "접근 권한이 없습니다. 작업공간과 역할을 확인해 주세요.";
  if (e.code === "invalid_credentials")
    return "이메일 또는 비밀번호를 확인해 주세요.";
  if (e.code === "email_not_confirmed")
    return "이메일 인증 후 로그인해 주세요.";
  if (e.code === "over_email_send_rate_limit")
    return "이메일 전송 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.";
  if (e.message && /[가-힣]/.test(e.message)) return e.message;
  return "요청을 처리하지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.";
}
async function run<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    return { ok: false, error: userError(error) };
  }
}
async function authenticated() {
  const db = await createClient();
  const { data, error } = await db.auth.getUser();
  if (error || !data.user)
    throw new Error("로그인이 만료되었습니다. 다시 로그인해 주세요.");
  return { db, user: data.user };
}
async function authorized(id: string, allowed: Role[] | PlanningDomain = "curriculum") {
  uuid.parse(id);
  const { db, user } = await authenticated();
  const { data, error } = await db
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", id)
    .eq("user_id", user.id)
    .single();
  if (error || !data || (Array.isArray(allowed) && !allowed.includes(data.role as Role)))
    throw new Error("이 작업을 수행할 권한이 없습니다.");
  if (typeof allowed === "string") await requirePlanPermission(db, id, allowed);
  return { db, user };
}
function refresh() {
  revalidatePath("/app", "layout");
}
function siteUrl() {
  const deploymentHost =
    process.env.VERCEL_ENV === "preview"
      ? process.env.VERCEL_URL
      : process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const value =
    process.env.NEXT_PUBLIC_SITE_URL ||
    (deploymentHost ? `https://${deploymentHost}` : undefined);
  if (!value) throw new Error("인증 주소 설정이 필요합니다.");
  return value.replace(/\/$/, "");
}
export async function login(input: unknown) {
  return run(async () => {
    const value = z
      .object({
        email: z.email("이메일 형식을 확인해 주세요."),
        password: z.string().min(1),
      })
      .parse(input);
    const db = await createClient();
    const { error } = await db.auth.signInWithPassword(value);
    if (error) throw error;
    refresh();
    return undefined;
  });
}
export async function signup(input: unknown) {
  return run(async () => {
    const value = z
      .object({
        email: z.email(),
        password: z
          .string()
          .min(10, "비밀번호는 10자 이상으로 설정해 주세요.")
          .max(128),
        display_name: z.string().trim().min(1).max(40),
      })
      .parse(input);
    const db = await createClient();
    const { data, error } = await db.auth.signUp({
      email: value.email,
      password: value.password,
      options: {
        data: { display_name: value.display_name },
        emailRedirectTo: `${siteUrl()}/auth/callback`,
      },
    });
    if (error) throw error;
    return { signedIn: !!data.session };
  });
}
export async function logout(
  deviceId: string | null = null,
  endpoint: string | null = null,
) {
  return run(async () => {
    const db = await createClient();
    if (deviceId) z.uuid().parse(deviceId);
    if (endpoint) z.url().max(2048).parse(endpoint);
    if (deviceId || endpoint) {
      const disconnected = await db.rpc("disconnect_push_device", {
        device: deviceId,
        endpoint_value: endpoint,
      });
      if (disconnected.error)
        throw Error(
          "기기 알림 연결을 해제하지 못했습니다. 연결 상태를 확인한 후 다시 로그아웃하세요.",
        );
    }
    const { error } = await db.auth.signOut({ scope: "local" });
    if (error) throw error;
    refresh();
  });
}
export async function requestPasswordReset(email: string) {
  return run(async () => {
    z.email().parse(email);
    const db = await createClient();
    const { error } = await db.auth.resetPasswordForEmail(email, {
      redirectTo: `${siteUrl()}/auth/callback?next=/reset-password`,
    });
    if (error) throw error;
  });
}
export async function updatePassword(password: string) {
  return run(async () => {
    z.string()
      .min(10, "비밀번호는 10자 이상으로 설정해 주세요.")
      .max(128)
      .parse(password);
    const { db } = await authenticated();
    const { error } = await db.auth.updateUser({ password });
    if (error) throw error;
  });
}
export async function saveProfile(input: unknown) {
  return run(async () => {
    const value = z
      .object({
        display_name: z.string().trim().min(1).max(40),
        default_workspace_id: uuid,
      })
      .parse(input);
    const { db, user } = await authenticated();
    const { error } = await db
      .from("profiles")
      .update(value)
      .eq("id", user.id)
      .select("id")
      .single();
    if (error) throw error;
    refresh();
  });
}
export async function createSchool(input: unknown) {
  return run(async () => {
    const value = z
      .object({
        school_name: z
          .string()
          .trim()
          .min(1, "학교명을 입력해 주세요.")
          .max(80),
        school_region: z.string().trim().min(1, "지역을 입력해 주세요.").max(40),
        school_type: schoolTypeSchema,
      })
      .parse(input);
    const { db } = await authenticated();
    const { data, error } = await db.rpc("create_school", value);
    if (error) throw error;
    refresh();
    return data;
  });
}
export async function saveSchoolLink(input: unknown) {
  return run(async () => {
    const { workspaceId, id, ...fields } = schoolLinkFields.extend({
      workspaceId: uuid, id: uuid.optional(),
    }).parse(input);
    const { db } = await authorized(workspaceId, ["admin"]);
    const write = id
      ? db.from("school_links").update(fields).eq("workspace_id", workspaceId).eq("id", id)
      : db.from("school_links").insert({ ...fields, workspace_id: workspaceId });
    const result = await write.select("id").maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) throw Error("바로가기가 이미 변경되었거나 삭제되었습니다.");
    refresh();
  });
}
export async function deleteSchoolLink(workspaceId: string, id: string) {
  return run(async () => {
    const { db } = await authorized(workspaceId, ["admin"]);
    const result = await db.from("school_links").delete()
      .eq("workspace_id", workspaceId).eq("id", uuid.parse(id)).select("id").maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) throw Error("바로가기가 이미 삭제되었습니다.");
    refresh();
  });
}
export async function searchNeisSchools(workspaceId: string, query: string) {
  return run(async () => {
    const name = z.string().trim().min(2, "학교명을 두 글자 이상 입력하세요.").max(80).parse(query);
    const { db } = await authorized(workspaceId, ["admin"]);
    const { data, error } = await db.from("schools").select("school_type").eq("id", workspaceId).single();
    if (error) throw error;
    return findNeisSchools(name, data.school_type);
  });
}
export async function connectNeisSchool(input: unknown) {
  return run(async () => {
    const { workspaceId, neis_office_code, neis_school_code } = neisSchoolCode.extend({ workspaceId: uuid }).parse(input);
    const { db } = await authorized(workspaceId, ["admin"]);
    const { data, error } = await db.from("schools").select("*").eq("id", workspaceId).single();
    if (error) throw error;
    const official = await readNeisSchool(neis_office_code, neis_school_code);
    if (!official || !matchesNeisSchoolLevel(official.type, data.school_type))
      throw Error("이 작업공간의 교육과정 단계에 맞는 나이스 학교를 선택해 주세요.");
    const sameSchool = data.neis_office_code === neis_office_code && data.neis_school_code === neis_school_code && data.road_address === official.road_address;
    const automatic = sameSchool && data.weather_location_mode === "manual" ? null : await resolveLatestSchoolWeatherLocation(official);
    const location = sameSchool && data.weather_location_mode === "manual" ? {
      weather_nx: data.weather_nx, weather_ny: data.weather_ny, weather_location_address: data.weather_location_address, weather_location_mode: data.weather_location_mode,
    } : automatic ? {...automatic, weather_location_mode: "auto"} : sameSchool ? {
      weather_nx: data.weather_nx, weather_ny: data.weather_ny, weather_location_address: data.weather_location_address, weather_location_mode: data.weather_location_mode,
    } : {weather_nx:null, weather_ny:null, weather_location_address:null, weather_location_mode:null};
    const result = await db.from("schools").update({
      neis_office_code, neis_school_code, road_address: official.road_address,
      homepage_url: official.homepage_url, foundation_day: official.foundation_day,
      ...location,
    }).eq("id", workspaceId).eq("school_type", data.school_type).select("id").single();
    if (result.error) throw result.error;
    revalidatePath(`/app/${workspaceId}`, "layout");
    refresh();
  });
}
export async function searchSchoolWeatherLocations(workspaceId: string, query: string, address: string) {
  return run(async () => {
    const name = z.string().trim().max(80).parse(query);
    const filter = z.string().trim().max(120).parse(address);
    const combined = `${name} ${filter}`.trim();
    if (combined.length < 2) {
      throw Error("학교명 또는 지역명을 두 글자 이상 입력해 주세요.");
    }
    await authorized(workspaceId, ["admin"]);
    const candidates: WeatherLocationCandidate[] = [];
    if (name.length >= 2) {
      let live: Awaited<ReturnType<typeof findLiveSchoolLocations>> = [];
      try { live = await findLiveSchoolLocations(name, filter); } catch { /* Existing school index and regions remain available. */ }
      for (const school of live) {
        candidates.push({
          name: school.name,
          address: school.address,
          selection: { source: "location", schoolId: school.id, address: school.address },
        });
      }
      try {
        const legacy = filterWeatherLocationSchools(await findNeisLocationSchools(name), filter);
        for (const school of legacy) {
          if (candidates.some((row) => row.name === school.name && row.address.replace(/\s/g, "") === school.road_address!.replace(/\s/g, ""))) continue;
          candidates.push({
            name: school.name,
            address: school.road_address!,
            selection: { source: "neis", neis_office_code: school.neis_office_code, neis_school_code: school.neis_school_code },
          });
        }
      } catch {
        /* Region directory fallback remains available even if NEIS lookup fails. */
      }
    }
    const regionMatches = searchKoreaWeatherRegions(combined, 12);
    for (const region of regionMatches) {
      candidates.push({
        name: region.label,
        address: "대한민국 행정구역 기상청 기준 위치",
        selection: { source: "region", regionId: region.id },
      });
    }
    return candidates.slice(0, 30);
  });
}
export async function setSchoolWeatherLocation(input: unknown) {
  return run(async () => {
    const selectionSchema = z.discriminatedUnion("source", [
      neisSchoolCode.extend({ source: z.literal("neis") }),
      z.object({
        source: z.literal("location"),
        schoolId: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
        address: z.string().trim().min(1).max(240),
      }),
      z.object({
        source: z.literal("region"),
        regionId: z.string().regex(/^kr-[0-9]{1,4}$/),
      }),
      z.object({
        source: z.literal("geolocation"),
        latitude: z.number().min(32).max(39),
        longitude: z.number().min(123).max(133),
      }),
    ]);
    const value = z.object({ workspaceId: uuid, selection: selectionSchema.nullable() }).parse(input);
    const { db } = await authorized(value.workspaceId, ["admin"]);
    const { data: school, error } = await db.from("schools").select("*").eq("id", value.workspaceId).single();
    if (error) throw error;
    const codes = value.selection?.source === "neis" ? value.selection : neisSchoolCode.safeParse(school).data;
    let location: ReturnType<typeof resolveSchoolWeatherLocation> = null;
    if (value.selection?.source === "location") {
      const chosen = await readLiveSchoolLocation(value.selection.schoolId, value.selection.address);
      if (chosen) location = { ...chosen.grid, weather_location_address: chosen.address };
    } else if (value.selection?.source === "region") {
      const region = getKoreaWeatherRegionById(value.selection.regionId);
      if (region) {
        location = { weather_nx: region.nx, weather_ny: region.ny, weather_location_address: region.label };
      }
    } else if (value.selection?.source === "geolocation") {
      const grid = villageForecastGrid(value.selection.latitude, value.selection.longitude);
      if (!grid) {
        throw Error("대한민국 기상청 예보 구역 내의 위치만 설정할 수 있습니다.");
      }
      const nearest = findNearestKoreaWeatherRegion(value.selection.latitude, value.selection.longitude);
      location = {
        ...grid,
        weather_location_address: nearest ? `${nearest.label} (현재 위치)` : "현재 위치 기준",
      };
    } else {
      if (codes) {
        try {
          const official = await readNeisSchool(codes.neis_office_code, codes.neis_school_code);
          if (official) location = await resolveLatestSchoolWeatherLocation(official);
        } catch {
          /* Fall back to stored school road_address if live NEIS lookup is temporarily unreachable. */
        }
      }
      if (!location && !value.selection && school.road_address) {
        location = resolveRegionWeatherFromAddress(school.road_address);
      }
      if (!location && !codes && !school.road_address) {
        throw Error("나이스 학교를 먼저 연결하거나 학교명·지역명을 검색해 위치를 선택해 주세요.");
      }
    }
    if (!location) {
      throw Error("해당 위치의 기상청 좌표를 확인할 수 없습니다. 지역명 또는 가까운 학교명으로 검색해 주세요.");
    }
    let write = db
      .from("schools")
      .update({ ...location, weather_location_mode: value.selection ? "manual" : "auto" })
      .eq("id", value.workspaceId);
    if (!value.selection && codes) {
      write = write.eq("neis_office_code", codes.neis_office_code).eq("neis_school_code", codes.neis_school_code);
    }
    const saved = await write.select("id").single();
    if (saved.error) throw saved.error;
    revalidatePath(`/app/${value.workspaceId}`, "layout");
    refresh();
  });
}
export async function saveSchoolWeatherGrid(input: unknown) {
  return run(async () => {
    const { workspaceId, grid } = z.object({ workspaceId: uuid, grid: weatherGrid.nullable() }).parse(input);
    const { db } = await authorized(workspaceId, ["admin"]);
    const result = await db.from("schools").update({...(grid ?? { weather_nx: null, weather_ny: null }),weather_location_mode:null,weather_location_address:null})
      .eq("id", workspaceId).select("id").single();
    if (result.error) throw result.error;
    refresh();
  });
}
export async function previewNeisClassCounts(workspaceId:string,year:number){
 return run(async()=>{
  const selected=schoolYearSchema.parse(year);
  const {db}=await authorized(workspaceId,["admin"]);
  const {data:school,error}=await db.from("schools").select("school_type,neis_office_code,neis_school_code").eq("id",workspaceId).single();
  if(error)throw error;
  const codes=neisSchoolCode.safeParse(school);
  if(!codes.success)throw Error("학교 정보에서 나이스 학교를 먼저 연결해 주세요.");
  const type=schoolTypeSchema.parse(school.school_type);
  const result=await readNeisClassPreview(codes.data.neis_office_code,codes.data.neis_school_code,selected,gradesForSchoolType(type),type);
  if(!result)throw Error("선택한 학년도의 공개 학급정보가 없습니다. 학급 수를 직접 입력해 주세요.");
  return result;
 });
}
export async function saveYear(input: unknown) {
  return run(async () => {
    const value = academicSchema.parse(input);
    const { db } = await authorized(value.target, ["admin"]);
    const { data, error } = await db.rpc("save_academic_year", value);
    if (error) throw error;
    refresh();
    return data;
  });
}
export async function saveEvent(input: unknown) {
  return run(async () => {
    const { id, version, ...value } = eventSchema.parse(input);
    const { db } = await authorized(value.workspace_id, "calendar");
    const result = id
      ? await db
          .from("events")
          .update(value)
          .eq("id", id)
          .eq("workspace_id", value.workspace_id)
          .eq("version", version ?? -1)
          .select("id")
          .maybeSingle()
      : await db.from("events").insert(value).select("id").single();
    if (result.error) throw result.error;
    if (!result.data)
      throw new Error(
        "일정이 변경되었거나 삭제되었습니다. 새로고침 후 다시 시도해 주세요.",
      );
    refresh();
    return result.data.id;
  });
}
export async function deleteEvent(
  id: string,
  workspaceId: string,
  version: number,
) {
  return run(async () => {
    uuid.parse(id);
    z.number().int().positive().parse(version);
    const { db } = await authorized(workspaceId, "calendar");
    const { data, error } = await db
      .from("events")
      .delete()
      .eq("id", id)
      .eq("workspace_id", workspaceId)
      .eq("version", version)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data)
      throw new Error(
        "일정이 변경되었거나 이미 삭제되었습니다. 새로고침해 주세요.",
      );
    refresh();
  });
}
export async function addSubject(input: unknown) {
  return run(async () => {
    const v = z
      .object({
        workspace_id: uuid,
        group_id: uuid,
        name: z.string().trim().min(1).max(60),
      })
      .parse(input);
    const { db } = await authorized(v.workspace_id);
    const { data, error } = await db.from("subjects").insert(v).select("id").single();
    if (error) throw error;
    refresh();
    return data.id;
  });
}
export async function addGroup(workspaceId: string, name: string) {
  return run(async () => {
    z.string().trim().min(1).max(60).parse(name);
    const { db } = await authorized(workspaceId);
    const { data, error } = await db
      .from("subject_groups")
      .insert({ workspace_id: workspaceId, name: name.trim() }).select("id").single();
    if (error) throw error;
    refresh();
    return data.id;
  });
}
/** Merge national subject/creative defaults into one school's editable catalog.
 * Existing rows and their linked hours are left as-is. No backfilling of hours.
 * The current schema shares subjects across all cohort years, so we only add rows.
 */
async function mergeMiddleCurriculumDefaults(
  db: Awaited<ReturnType<typeof createClient>>,
  workspaceId: string,
  revision: MiddleRevision,
) {
  const { data: groups, error: groupsError } = await db
    .from("subject_groups")
    .select("id,name")
    .eq("workspace_id", workspaceId);
  if (groupsError) throw groupsError;
  const { data: subjects, error: subjectsError } = await db
    .from("subjects")
    .select("group_id,name")
    .eq("workspace_id", workspaceId);
  if (subjectsError) throw subjectsError;
  const knownGroups = [...(groups ?? [])];
  const knownSubjects = [...(subjects ?? [])];
  let addedGroups = 0,
    addedSubjects = 0;
  const catalog = middleCurriculumCatalog(revision);
  for (const template of [...catalog.groups, catalog.creative]) {
    let groupId = knownGroups.find((row) => row.name === template.name)?.id;
    if (!groupId) {
      const { data, error } = await db
        .from("subject_groups")
        .insert({ workspace_id: workspaceId, name: template.name })
        .select("id,name")
        .single();
      if (error) throw error;
      if (!data) throw Error("교과군 추가 결과를 확인하지 못했습니다.");
      groupId = data.id;
      knownGroups.push({ id: data.id, name: data.name });
      addedGroups++;
    }
    const id = groupId;
    const missing = template.subjects.filter(
      (name) =>
        !knownSubjects.some((row) => row.group_id === id && row.name === name),
    );
    if (missing.length) {
      const rows = missing.map((name) => ({
        workspace_id: workspaceId,
        group_id: id,
        name,
      }));
      const { error } = await db.from("subjects").insert(rows);
      if (error) throw error;
      knownSubjects.push(...rows);
      addedSubjects += rows.length;
    }
  }
  return { addedGroups, addedSubjects };
}

export async function importMiddleCurriculumDefaults(input: unknown) {
  return run(async () => {
    const v = z
      .object({
        workspaceId: uuid,
        revision: z.enum(["2015", "2022"]),
      })
      .parse(input);
    const { db } = await authorized(v.workspaceId);
    const { data: workspace, error } = await db
      .from("workspaces")
      .select("school_type")
      .eq("id", v.workspaceId)
      .single();
    if (error) throw error;
    if (workspace.school_type !== "중학교")
      throw Error("중학교 작업공간에서만 기본 편제를 불러올 수 있습니다.");
    const added = await mergeMiddleCurriculumDefaults(
      db,
      v.workspaceId,
      v.revision,
    );
    refresh();
    return added;
  });
}

// History can exceed PostgREST's row limit. Release each batch as soon as it
// has been checked, including older revisions of other cohorts.
async function checkSubjectHistory(
  db: Awaited<ReturnType<typeof createClient>>,
  workspaceId: string,
  subjectId: string,
) {
  const pageSize = 25;
  for (const table of [
    "curriculum_design_documents",
    "curriculum_design_snapshots",
    "curriculum_design_revisions",
  ] as const) {
    let start = 0;
    let total: number | null = null;
    do {
      // Read the row count once. A server-side cap may be lower than pageSize.
      const options = start === 0 ? { count: "exact" as const } : {};
      const page = await (table === "curriculum_design_snapshots"
        ? db.from(table).select("document,hours", options).order("id")
        : db.from(table).select("document", options)
            .order(table === "curriculum_design_documents" ? "plan_id" : "id")
      ).eq("workspace_id", workspaceId).range(start, start + pageSize - 1);
      total ??= page.count;
      if (page.error || !page.data || total == null || (!page.data.length && start < total))
        throw Error("편성 이력을 확인할 수 없어 과목을 삭제하지 않았습니다. 다시 시도해 주세요.");
      const used = page.data.some(row =>
        subjectIsUsedInDesign(row.document, subjectId) ||
        (table === "curriculum_design_snapshots" &&
          (!("hours" in row) || subjectIsUsedInSnapshotHours(row.hours, subjectId))),
      );
      if (used)
        throw Error("편성표 또는 저장·확정 이력에 시수나 선택과목군이 연결되어 있어 삭제하지 않았습니다.");
      start += page.data.length;
    } while (start < total);
  }
}

export async function deleteSubject(input: unknown) {
  return run(async () => {
    const v = z.object({
      target: uuid,
      target_subject: uuid.toLowerCase(),
      expected_plans: z.array(z.object({ id: uuid, version: z.number().int().positive() })).max(101),
    }).parse(input);
    const { db } = await authorized(v.target);
    const [hours, courses] = await Promise.all([
      db.from("curriculum_hours").select("hours").eq("workspace_id", v.target)
        .eq("subject_id", v.target_subject).gt("hours", 0).limit(1),
      db.from("teaching_courses").select("id").eq("workspace_id", v.target)
        .eq("subject_id", v.target_subject).limit(1),
    ]);
    if (hours.error || courses.error || !hours.data || !courses.data)
      throw Error("과목의 시수와 수업 연결을 확인할 수 없어 삭제하지 않았습니다. 다시 시도해 주세요.");
    if (hours.data.length || courses.data.length)
      throw Error("이 학교의 교육과정 시수나 수업 계획에 연결된 과목입니다. 기존 자료를 보호하기 위해 삭제하지 않았습니다.");

    await checkSubjectHistory(db, v.target, v.target_subject);
    // Only the versions the user saw may be compared under the workspace lock.
    // Never substitute fresher versions fetched during the preflight checks.
    const { error } = await db.rpc("delete_subject", v);
    if (error) throw error;
    refresh();
  });
}

export async function createPlan(workspaceId: string, cohortYear: number) {
  return run(async () => {
    schoolYearSchema.parse(cohortYear);
    const { db } = await authorized(workspaceId);
    const { data: workspace, error: workspaceError } = await db
      .from("workspaces")
      .select("school_type")
      .eq("id", workspaceId)
      .single();
    if (workspaceError) throw workspaceError;
    if (workspace.school_type === "중학교")
      await mergeMiddleCurriculumDefaults(
        db,
        workspaceId,
        middleRevisionForCohort(cohortYear),
      );
    const { data, error } = await db
      .from("curriculum_plans")
      .insert({ workspace_id: workspaceId, cohort_year: cohortYear })
      .select("id")
      .single();
    if (error) throw error;
    refresh();
    return data.id;
  });
}
export async function saveCurriculum(input: unknown) {
  return run(async () => {
    const v = z
      .object({
        workspaceId: uuid,
        target_plan: uuid,
        expected_version: z.number().int().positive(),
        entries: z
          .array(
            z.object({
              subject_id: uuid,
              grade: z.number().int().min(1).max(6),
              semester: z.number().int().min(1).max(2),
              hours: hourSchema,
            }),
          )
          .max(3600),
      })
      .parse(input);
    const { db } = await authorized(v.workspaceId);
    const { data, error } = await db.rpc("save_curriculum", {
      target_plan: v.target_plan,
      expected_version: v.expected_version,
      entries: v.entries,
    });
    if (error) throw error;
    refresh();
    return data;
  });
}
export async function createInvitation(input: unknown) {
  return run(async () => {
    const v = z
      .object({
        target: uuid,
        recipient: z.email(),
        member_role: z.enum(["editor", "viewer"]),
      })
      .parse(input);
    const { db } = await authorized(v.target, ["admin"]);
    const { data, error } = await db.rpc("create_invitation", v);
    if (error) throw error;
    refresh();
    return data as { id: string; token: string };
  });
}
export async function acceptInvitation(token: string) {
  return run(async () => {
    z.string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(token);
    const { db } = await authenticated();
    const { data, error } = await db.rpc("accept_invitation", { token });
    if (error) throw error;
    refresh();
    return data;
  });
}
export async function revokeInvitation(workspaceId: string, inviteId: string) {
  return run(async () => {
    uuid.parse(inviteId);
    const { db } = await authorized(workspaceId, ["admin"]);
    const { error } = await db.rpc("revoke_invitation", {
      invite_id: inviteId,
    });
    if (error) throw error;
    refresh();
  });
}
export async function manageMember(
  workspaceId: string,
  memberId: string,
  role: Role | null,
) {
  return run(async () => {
    uuid.parse(memberId);
    z.enum(["admin", "editor", "viewer"]).nullable().parse(role);
    const { db } = await authorized(workspaceId, ["admin"]);
    const { error } = await db.rpc("manage_member", {
      target: workspaceId,
      member_id: memberId,
      new_role: role as string,
    });
    if (error) throw error;
    refresh();
  });
}

export async function saveSchoolMenuVisibility(input: unknown) {
  return run(async () => {
    const { hiddenSchoolMenus } = await import("@/lib/school-menu-visibility");
    const v = z.object({workspaceId:uuid,hidden:z.array(z.string()).max(7),previous:z.array(z.string()).max(7)}).parse(input);
    const hidden=hiddenSchoolMenus(v.hidden), previous=hiddenSchoolMenus(v.previous);
    if(hidden.length!==new Set(v.hidden).size||previous.length!==new Set(v.previous).size)throw Error("메뉴 항목을 확인하세요.");
    const {db}=await authorized(v.workspaceId,["admin"]);
    const current=await db.from("workspaces").select("*").eq("id",v.workspaceId).eq("kind","school").single();
    if(current.error)throw current.error;
    if(!Array.isArray(current.data.hidden_menus))throw Error("학교 메뉴 저장 기능을 아직 사용할 수 없습니다. 데이터베이스 업데이트가 필요합니다.");
    if(JSON.stringify(hiddenSchoolMenus(current.data.hidden_menus))!==JSON.stringify(previous))throw Error("학교 메뉴 설정이 변경되었습니다. 새로고침 후 다시 시도하세요.");
    const {data,error}=await db.from("workspaces").update({hidden_menus:hidden}).eq("id",v.workspaceId).eq("kind","school").filter("hidden_menus","eq","{"+current.data.hidden_menus.join(",")+"}").select("id").maybeSingle();
    if(error)throw error;
    if(!data)throw Error("학교 메뉴 설정이 변경되었습니다. 새로고침 후 다시 시도하세요.");
    refresh();
    return hidden;
  });
}

export async function renameSchool(input: unknown) {
  return run(async () => {
    const { workspaceId, name, previousName } = z.object({
      workspaceId: uuid,
      name: z.string().trim().min(1, "학교명을 입력해 주세요.").max(80, "학교명은 80자 이내로 입력해 주세요."),
      previousName: z.string().min(1).max(80),
    }).parse(input);
    const { db } = await authorized(workspaceId, ["admin"]);
    const { data, error } = await db.from("workspaces")
      .update({name}).eq("id", workspaceId).eq("kind", "school")
      .eq("name", previousName).select("id,name").maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("학교 정보가 변경되었거나 접근할 수 없습니다. 새로고침 후 다시 시도해 주세요.");
    refresh();
    return data.name;
  });
}

export async function setSchoolType(workspaceId: string, schoolType: string) {
  return run(async () => {
    const value = schoolTypeSchema.parse(schoolType);
    const { db } = await authorized(workspaceId, ["admin"]);
    const { error } = await db.rpc("set_school_type", {
      target: workspaceId,
      new_school_type: value,
    });
    if (error) throw error;
    refresh();
  });
}

export async function saveAnnual(input: unknown) {
  return run(async () => {
    const { annualSchema, defaultAnnual } = await import("@/lib/academic");
    const v = z
      .object({
        workspaceId: uuid,
        yearId: uuid,
        version: z.number().int().min(0),
        document: annualSchema,
        workPlans: z.boolean().default(false),
      })
      .parse(input);
    const { db } = await authorized(
      v.workspaceId,
      v.workPlans ? "plans" : "calendar",
    );
    const shared=await db.rpc("shared_work_year",{target:v.workspaceId,year_id:v.yearId});
    if(shared.error)throw shared.error;
    if(shared.data && v.workPlans)throw Error("통합 업무 계획에서 저장해 주세요.");
    if (v.workPlans || shared.data) {
      const existing = await db
        .from("annual_academic_plans")
        .select("document")
        .eq("workspace_id", v.workspaceId)
        .eq("academic_year_id", v.yearId)
        .maybeSingle();
      if (existing.error) throw existing.error;
      const { data: school, error: schoolError } = await db.from("workspaces").select("school_type").eq("id", v.workspaceId).single();
      if (schoolError) throw schoolError;
      const plan = existing.data ? annualSchema.parse(existing.data.document) :
        defaultAnnual(school.school_type === "초등학교" ? [1, 2, 3, 4, 5, 6] : [1, 2, 3]);
      if(shared.data) v.document={...v.document,business:plan.business,departments:plan.departments,workSettings:plan.workSettings};
      else v.document = {
        ...plan,
        business: v.document.business,
        departments: v.document.departments,
        workSettings: v.document.workSettings,
      };
    }
    const { data: year } = await db
      .from("academic_years")
      .select("year")
      .eq("id", v.yearId)
      .eq("workspace_id", v.workspaceId)
      .single();
    if (!year) throw new Error("학년도를 확인해 주세요.");
    const start = `${year.year}-03-01`,
      end = `${year.year + 1}-03-01`;
    const dates = [
      ...Object.keys(v.document.days),
      ...Object.keys(v.document.holidays),
      ...v.document.allocations.map((a) => a.date),
      ...v.document.business.map((a) => a.date),
      ...v.document.vacations.flatMap((a) => [a.start, a.end]),
      ...v.document.recurring.flatMap((a) => a.exclude),
    ];
    if (dates.some((d) => d < start || d >= end))
      throw new Error("모든 날짜를 해당 학년도 안에서 선택해 주세요.");
    if (v.document.vacations.some((a) => a.start > a.end))
      throw new Error("방학 시작일이 종료일보다 늦을 수 없습니다.");
    if (v.document.recurring.some((a) => a.start > a.end))
      throw new Error("정기 활동 시작일이 종료일보다 늦을 수 없습니다.");
    const { data, error } = await db.rpc("save_annual_plan", {
      target: v.workspaceId,
      year_id: v.yearId,
      expected_version: v.version,
      payload: v.document,
    });
    if (error) throw error;
    refresh();
    return data;
  });
}
export async function confirmAcademicCalendar(input: unknown) {
  return publishSchoolPlan(input, "calendar");
}

export async function publishWorkPlan(input: unknown) {
  return publishSchoolPlan(input, "plans");
}

export async function previousWorkPlan(workspaceId: string, year: number) {
  return run(async () => {
    schoolYearSchema.parse(year);
    const { db } = await authorized(workspaceId, "plans");
    const lookup = await db.from("academic_years").select("id").eq("workspace_id", workspaceId)
      .eq("year", year - 1).maybeSingle();
    if (lookup.error) throw lookup.error;
    if (!lookup.data) return [];
    const plan = await db.from("annual_academic_plans").select("document").eq("workspace_id", workspaceId)
      .eq("academic_year_id", lookup.data.id).maybeSingle();
    if (plan.error) throw plan.error;
    const { annualSchema } = await import("@/lib/academic");
    return plan.data ? annualSchema.parse(plan.data.document).business : [];
  });
}

async function publishSchoolPlan(input: unknown, domain: "calendar" | "plans") {
  return run(async () => {
    const v = z
      .object({
        workspaceId: uuid,
        yearId: uuid,
        version: z.number().int().positive(),
        startsOn: z.iso.date(),
        note: z.string().trim().max(500).default(""),
      })
      .parse(input);
    const { db } = await authorized(v.workspaceId, domain);
    const { data, error } = await db.rpc("publish_school_plan", {
      target: v.workspaceId,
      year_id: v.yearId,
      expected_version: v.version,
      plan_domain: domain,
      effective_date: v.startsOn,
      note: v.note,
    });
    if (error) throw error;
    refresh();
    return data;
  });
}

export async function loadCalendarState(workspaceId: string, yearId: string) {
  return run(async () => {
    uuid.parse(yearId);
    const { db } = await authorized(workspaceId, ["admin", "editor", "viewer"]);
    const results = await Promise.all([
      db
        .from("annual_academic_plans")
        .select("*")
        .eq("workspace_id", workspaceId)
        .eq("academic_year_id", yearId)
        .maybeSingle(),
      db
        .from("events")
        .select("*")
        .eq("workspace_id", workspaceId)
        .eq("academic_year_id", yearId)
        .order("start_date"),
      db
        .from("calendar_item_history")
        .select("*")
        .eq("workspace_id", workspaceId)
        .eq("academic_year_id", yearId)
        .order("id", { ascending: false })
        .limit(200),
    ]);
    for (const result of results) if (result.error) throw result.error;
    return {
      annual: results[0].data,
      events: results[1].data ?? [],
      history: results[2].data ?? [],
    };
  });
}

export async function saveCalendarChanges(input: unknown) {
  return run(async () => {
    const { calendarChangeSchema } = await import("@/lib/academic-calendar");
    const { defaultAnnual } = await import("@/lib/academic");
    const v = z
      .object({
        workspaceId: uuid,
        yearId: uuid,
        changes: z.array(calendarChangeSchema).min(1).max(366),
        operation: z.string().max(40).default("수정"),
      })
      .parse(input);
    const { db } = await authorized(v.workspaceId, "calendar");
    const { data: school } = await db
      .from("workspaces")
      .select("school_type")
      .eq("id", v.workspaceId)
      .maybeSingle();
    const initialGrades =
      school?.school_type === "초등학교" ? [1, 2, 3, 4, 5, 6] : [1, 2, 3];
    const { data, error } = await db.rpc("save_calendar_changes", {
      target: v.workspaceId,
      year_id: v.yearId,
      changes: v.changes,
      initial_document: defaultAnnual(initialGrades),
      operation: v.operation,
    });
    if (error) throw error;
    const result =
      data as unknown as import("@/lib/academic-calendar").CalendarSaveResult;
    const state = await loadCalendarState(v.workspaceId, v.yearId);
    if (state.ok) result.state = state.data;
    // A successful commit stays successful even if the refresh connection fails.
    if (result.ok) refresh();
    return result;
  });
}

export async function previewHolidays(workspaceId: string, year: number) {
  return run(async () => {
    await authorized(workspaceId, "calendar");
    schoolYearSchema.parse(year);
    const { getHolidays } = await import("@/lib/public-data");
    const { academicHolidayImport } = await import("@/lib/academic");
    const responses = await Promise.all([year, year + 1].map(getHolidays));
    return {
      ...academicHolidayImport(year, responses),
      responses: responses.map((r) => ({
        ok: r.ok,
        http: r.http,
        resultCode: r.resultCode,
        resultMsg: r.resultMsg,
        returnReasonCode: r.returnReasonCode,
      })),
    };
  });
}
export async function previewWeather(workspaceId: string, settings: unknown, includeMedium = true) {
  return run(async () => {
    await authorized(workspaceId, ["admin", "editor", "viewer"]);
    const { annualSchema } = await import("@/lib/academic");
    const v = annualSchema.shape.weather.parse(settings);
    const { getForecast } = await import("@/lib/public-data");
    return await getForecast(v.nx, v.ny, v.landCode, v.tempCode, z.boolean().parse(includeMedium));
  });
}

export async function saveSemesters(input: unknown) {
  return run(async () => {
    const value = academicSchema.parse(input);
    const { db } = await authorized(value.target, "calendar");
    const { data: year, error: readError } = await db
      .from("academic_years")
      .select("id")
      .eq("workspace_id", value.target)
      .eq("year", value.school_year)
      .single();
    if (readError) throw readError;
    const { data, error } = await db.rpc("save_semesters", {
      target: value.target,
      year_id: year.id,
      expected_version: value.expected_version,
      terms: value.terms,
    });
    if (error) throw error;
    refresh();
    return data;
  });
}
export async function createCurriculumDraft(
  workspaceId: string,
  cohort: number,
  vocational: boolean,
) {
  return run(async () => {
    schoolYearSchema.parse(cohort);
    z.boolean().parse(vocational);
    const { db } = await authorized(workspaceId);
    const { data: w, error: readError } = await db
      .from("workspaces")
      .select("school_type")
      .eq("id", workspaceId)
      .single();
    if (readError) throw readError;
    const type = schoolTypeSchema.parse(w.school_type),
      draft = curriculumDraft(type, vocational);
    if (cohort < draft.minCohort)
      throw new Error("총론의 시행 시점에 맞는 입학년도를 선택해 주세요.");
    const { data, error } = await db.rpc("create_curriculum_draft", {
      target: workspaceId,
      cohort,
      draft_rows: draft.rows,
      draft_unit: draft.unit === "학점" ? "credits" : "hours",
      draft_source: `${curriculumSource} ${draft.page}쪽${type === "고등학교" ? (vocational ? " 특성화고 기준" : " 일반고 기준") : ""}`,
    });
    if (error) throw error;
    refresh();
    return data;
  });
}

export async function publishedCalendarSource(workspaceId:string, year:number) {
  return run(async()=>{
    const {db}=await authorized(workspaceId,"calendar");
    const scope=await db.from("academic_years").select("id").eq("workspace_id",workspaceId)
      .eq("year",z.number().int().min(1999).max(2100).parse(year)).maybeSingle();
    if(scope.error||!scope.data)throw Error("전년도 학사일정이 없습니다.");
    const record=await db.from("school_plan_publications").select("payload")
      .eq("workspace_id",workspaceId).eq("academic_year_id",scope.data.id).eq("domain","calendar")
      .order("published_at",{ascending:false}).order("source_version",{ascending:false}).limit(1).maybeSingle();
    if(record.error||!record.data)throw Error("전년도 공개 학사일정이 없습니다.");
    const {annualSchema,defaultAnnual}=await import("@/lib/academic");
    const payload=z.object({
      document:z.record(z.string(),z.unknown()),
      semesters:z.array(z.object({number:z.number().int(),start_date:z.iso.date(),end_date:z.iso.date()})),
      events:z.array(z.object({id:uuid,title:z.string(),start_date:z.iso.date(),end_date:z.iso.date()}).passthrough()),
    }).parse(record.data.payload);
    return {year,plan:annualSchema.parse({...defaultAnnual(),...payload.document}),terms:payload.semesters,
      events:payload.events as unknown as import("@/lib/academic-calendar").CalendarEvent[]};
  });
}

export async function mySchoolOptions() {
  return run(async () => {
    const { db } = await authenticated();
    const {data,error}=await db.rpc("my_school_options");
    if (error) throw error;
    return data;
  });
}

export async function linkMySchool(workspaceId:string) {
  return run(async () => {
    const { db } = await authenticated();
    const {data,error}=await db.rpc("link_my_school",{target:uuid.parse(workspaceId)});
    if (error) throw error;
    refresh();
    return data;
  });
}

export async function transferSchoolOwner(workspaceId:string,successor:string) {
  return run(async () => {
    const { db } = await authorized(uuid.parse(workspaceId),["admin"]);
    const {error}=await db.rpc("transfer_school_owner",{target:workspaceId,successor:uuid.parse(successor)});
    if (error) throw error;
    refresh();
  });
}
