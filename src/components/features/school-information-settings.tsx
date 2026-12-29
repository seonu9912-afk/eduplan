"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ExternalLink,
  LocateFixed,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  connectNeisSchool,
  searchNeisSchools,
  searchSchoolWeatherLocations,
  setSchoolWeatherLocation,
} from "@/app/actions";
import { Field, InlineNotice, useMutation } from "@/components/common";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useToast } from "@/components/ui/work-toast";
import { dateLabel } from "@/lib/domain";
import { externalUrl } from "@/lib/external-links";
import type { Context } from "@/lib/models";
import type {
  NeisSchool,
  WeatherLocationCandidate,
} from "@/lib/school-public-data-model";
import "./school-extras.css";

export function SchoolInformationSettings({ context: c }: { context: Context }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startSearch] = useTransition();
  const [results, setResults] = useState<NeisSchool[] | null>(null);
  const [error, setError] = useState("");
  const connect = useMutation();

  const school = c.school;
  const connected = !!(school?.neis_school_code && school.neis_office_code);
  const [searchOpen, setSearchOpen] = useState(false);
  const homepage = externalUrl.safeParse(school?.homepage_url);

  const connectSchool = async (
    codes: Pick<NeisSchool, "neis_office_code" | "neis_school_code"> & {
      name?: string;
    },
  ) => {
    const switchingDifferent =
      connected &&
      (school?.neis_office_code !== codes.neis_office_code ||
        school?.neis_school_code !== codes.neis_school_code);
    if (switchingDifferent) {
      const ok = await confirmDialog({
        title: "연결 학교를 변경할까요?",
        description:
          `${codes.name ? `‘${codes.name}’` : "선택한 학교"}로 변경하면 급식, 학교 주소 및 기본 날씨 위치 연동이 새 학교 기준으로 갱신됩니다. 기존 학년도·시간표·일정 자료는 유지됩니다.`,
        confirmLabel: "연결 학교 변경",
      });
      if (!ok) return;
    }

    connect.execute(
      () =>
        connectNeisSchool({
          workspaceId: c.workspace.id,
          neis_office_code: codes.neis_office_code,
          neis_school_code: codes.neis_school_code,
        }),
      () => {
        setResults(null);
        setSearchOpen(false);
        toast.success(
          switchingDifferent
            ? "연결 학교를 변경했습니다."
            : "학교 기본정보를 갱신했습니다.",
        );
        router.refresh();
      },
      "학교 기본정보를 갱신했습니다.",
    );
  };

  return (
    <div className="settings-list" id="school-information">
      {/* Unified settings row: NEIS school connection */}
      <div className="settings-row settings-row-expandable">
        <div className="settings-row-main">
          <div className="settings-row-head">
            <span className="settings-row-title">나이스 학교 연결</span>
            <p className="field-hint">
              급식 정보, 도로명주소, 개교기념일 및 기본 날씨 위치 연동에 사용됩니다.
            </p>
          </div>
          <div className="settings-row-value">
            {c.schoolInfoError ? (
              <p role="alert" className="field-hint">
                학교 기본정보를 불러오지 못했습니다.
              </p>
            ) : connected ? (
              <dl className="school-info-summary">
                <dt>나이스 코드</dt>
                <dd>
                  {school!.neis_office_code} · {school!.neis_school_code}
                </dd>
                {school?.road_address && (
                  <>
                    <dt>도로명주소</dt>
                    <dd>{school.road_address}</dd>
                  </>
                )}
                {homepage.success && (
                  <>
                    <dt>홈페이지</dt>
                    <dd>
                      <a
                        href={homepage.data}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        홈페이지 열기{" "}
                        <ExternalLink size={12} aria-hidden="true" />
                        <span className="sr-only"> (새 창)</span>
                      </a>
                    </dd>
                  </>
                )}
                {school?.foundation_day && (
                  <>
                    <dt>개교기념일</dt>
                    <dd>{dateLabel(school.foundation_day)}</dd>
                  </>
                )}
              </dl>
            ) : (
              <p className="muted">
                연결된 나이스 학교가 없습니다. 학교를 검색해 연결하세요.
              </p>
            )}
          </div>
          {!c.schoolInfoError && (
            <div className="settings-row-actions">
              {connected && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="school-neis-refresh"
                  onClick={() =>
                    void connectSchool({
                      neis_office_code: school!.neis_office_code!,
                      neis_school_code: school!.neis_school_code!,
                    })
                  }
                  disabled={connect.pending}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  정보 갱신
                </Button>
              )}
              {connected && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="school-neis-search-toggle"
                  aria-expanded={searchOpen}
                  aria-controls="school-neis-search"
                  onClick={() => setSearchOpen((open) => !open)}
                >
                  {searchOpen ? "닫기" : "연결 학교 변경"}
                </Button>
              )}
            </div>
          )}
        </div>

        <div
          id="school-neis-search"
          className="school-neis-search settings-row-drawer"
          data-collapsed={
            connected && !c.schoolInfoError && !searchOpen ? "true" : "false"
          }
        >
          <form
            className="form-stack school-neis-search-form"
            onSubmit={(event) => {
              event.preventDefault();
              const query = String(new FormData(event.currentTarget).get("name"));
              setError("");
              setResults(null);
              startSearch(async () => {
                try {
                  const result = await searchNeisSchools(c.workspace.id, query);
                  if (result.ok) setResults(result.data);
                  else setError(result.error);
                } catch {
                  setError(
                    "학교 검색에 실패했습니다. 잠시 후 다시 시도해 주세요.",
                  );
                }
              });
            }}
          >
            <Field label="나이스 학교명" id="settings-neis-school">
              <input
                id="settings-neis-school"
                name="name"
                autoComplete="off"
                enterKeyHint="search"
                maxLength={80}
                minLength={2}
                required
                defaultValue={c.workspace.name.replace(/^\[[^\]]+\]\s*/, "")}
              />
            </Field>
            <Button type="submit" variant="outline" disabled={pending || connect.pending}>
              <Search size={15} aria-hidden="true" />
              {pending ? "검색 중…" : "학교 검색"}
            </Button>
          </form>
          {error && <p role="alert" className="field-hint">{error}</p>}
          {results &&
            (results.length > 0 ? (
              <ul className="school-settings-link-list">
                {results.map((result) => (
                  <li key={result.neis_office_code + result.neis_school_code}>
                    <div>
                      <strong>{result.name}</strong>
                      <small>
                        {[
                          result.type,
                          result.road_address || result.region,
                          result.neis_school_code,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={connect.pending}
                      onClick={() => void connectSchool(result)}
                    >
                      연결
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p role="status" className="field-hint">
                현재 학교급에 해당하는 검색 결과가 없습니다.
              </p>
            ))}
        </div>
        <InlineNotice mutation={connect} />
      </div>

      {/* Unified settings row: School Weather Location */}
      <SchoolWeatherLocation context={c} />
    </div>
  );
}

type WeatherCandidate = WeatherLocationCandidate;

function SchoolWeatherLocation({ context: c }: { context: Context }) {
  const router = useRouter();
  const toast = useToast();
  const m = useMutation();
  const [searching, startSearch] = useTransition();
  const [locating, setLocating] = useState(false);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<WeatherCandidate[] | null>(null);
  const [error, setError] = useState("");
  const school = c.school;
  const linked = !!(
    (school?.neis_office_code && school.neis_school_code) ||
    school?.road_address
  );
  const configured = school?.weather_nx != null && school.weather_ny != null;
  const currentLocationLabel =
    school?.weather_location_address ||
    (configured
      ? school?.road_address || "학교 기본 위치"
      : school?.road_address
        ? `${school.road_address} (적용 필요)`
        : "위치 미설정");
  const statusLabel = !configured
    ? "설정 필요"
    : school?.weather_location_mode === "auto"
      ? "학교 주소 기준"
      : school?.weather_location_mode === "manual"
        ? "직접 선택"
        : "기본 위치";

  const saveSelection = (
    selection:
      | WeatherCandidate["selection"]
      | { source: "geolocation"; latitude: number; longitude: number }
      | null,
    successMessage: string,
  ) => {
    setError("");
    m.execute(
      () =>
        setSchoolWeatherLocation({
          workspaceId: c.workspace.id,
          selection,
        }),
      () => {
        setOpen(false);
        setResults(null);
        setError("");
        toast.success(successMessage);
        router.refresh();
      },
      successMessage,
    );
  };

  const handleUseCurrentLocation = () => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setError("이 브라우저에서는 현재 위치 조회를 지원하지 않습니다. 아래 검색으로 직접 설정해 주세요.");
      return;
    }
    setLocating(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        saveSelection(
          {
            source: "geolocation",
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          },
          "현재 위치 기준으로 날씨 위치를 저장했습니다.",
        );
      },
      (geoError) => {
        setLocating(false);
        if (geoError.code === geoError.PERMISSION_DENIED) {
          setError(
            "브라우저 위치 권한이 거부되었습니다. 학교명 또는 지역명을 검색해 수동으로 설정할 수 있습니다.",
          );
        } else {
          setError(
            "현재 위치를 확인하지 못했습니다. 학교명 또는 지역명을 검색해 직접 선택해 주세요.",
          );
        }
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
    );
  };

  const busy = m.pending || searching || locating;

  return (
    <div className="settings-row settings-row-expandable school-weather-location-settings">
      <div className="settings-row-main">
        <div className="settings-row-head">
          <span className="settings-row-title weather-location-label">
            학교 날씨 위치
            <span
              className="settings-status-tag"
              data-state={configured ? "ok" : "warn"}
            >
              {statusLabel}
            </span>
          </span>
          <p className="field-hint">
            홈 화면 상단 날씨에 표시되는 학교 기준 지역입니다.
          </p>
        </div>

        <div className="settings-row-value">
          <div className="weather-location-current">
            <MapPin size={16} aria-hidden="true" />
            <div>
              <strong>{currentLocationLabel}</strong>
              <p className="field-hint">
                {school?.weather_location_mode === "auto"
                  ? "나이스 등록 학교 주소를 기본 위치로 사용 중입니다."
                  : school?.weather_location_mode === "manual"
                    ? "직접 선택한 위치를 사용 중입니다. 기본 위치 복원으로 학교 주소로 되돌릴 수 있습니다."
                    : configured
                      ? "현재 설정된 위치로 홈 화면 날씨가 표시됩니다."
                      : "학교 주소로 자동 설정하거나 학교명·지역명을 검색해 위치를 설정하세요."}
              </p>
            </div>
          </div>
        </div>

        <div className="settings-row-actions weather-location-actions">
          {linked && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() =>
                saveSelection(null, "나이스 학교 주소 기준으로 기본 날씨 위치를 복원했습니다.")
              }
            >
              <RotateCcw size={14} aria-hidden="true" />
              기본 위치 복원
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            aria-expanded={open}
            aria-controls="school-weather-search"
            onClick={() => {
              setOpen((v) => !v);
              setError("");
            }}
          >
            {open ? "닫기" : "위치 변경"}
          </Button>
        </div>
      </div>

      {open && (
        <div id="school-weather-search" className="weather-location-search settings-row-drawer">
          <form
            className="weather-location-search-form"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const nameQuery = String(form.get("name") ?? "").trim();
              const addrQuery = String(form.get("address") ?? "").trim();
              if (`${nameQuery} ${addrQuery}`.trim().length < 2) {
                setError("학교명 또는 지역명을 두 글자 이상 입력해 주세요.");
                return;
              }
              setResults(null);
              setError("");
              startSearch(async () => {
                try {
                  const result = await searchSchoolWeatherLocations(
                    c.workspace.id,
                    nameQuery,
                    addrQuery,
                  );
                  if (result.ok) setResults(result.data);
                  else setError(result.error);
                } catch {
                  setError("위치 검색에 실패했습니다. 잠시 후 다시 시도해 주세요.");
                }
              });
            }}
          >
            <Field label="학교명" id="settings-weather-school">
              <input
                id="settings-weather-school"
                name="name"
                maxLength={80}
                autoComplete="off"
                enterKeyHint="search"
                placeholder="예: 송정중학교 (지역만 검색 시 비워두기)"
                defaultValue={c.workspace.name.replace(/^\[[^\]]+\]\s*/, "")}
              />
            </Field>
            <Field label="지역·도로명 (선택)" id="settings-weather-address">
              <input
                id="settings-weather-address"
                name="address"
                maxLength={120}
                autoComplete="off"
                placeholder="예: 부산 강서구, 서울 강남구"
              />
            </Field>
            <Button type="submit" variant="outline" disabled={busy}>
              <Search size={15} aria-hidden="true" />
              {searching ? "검색 중…" : "위치 검색"}
            </Button>
          </form>

          <div className="weather-location-extra-actions">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={handleUseCurrentLocation}
            >
              <LocateFixed size={14} aria-hidden="true" />
              {locating ? "현재 위치 확인 중…" : "현재 위치 사용"}
            </Button>
            <span className="field-hint">
              위치 권한이 없어도 학교명이나 시·군·구 지역명으로 수동 설정할 수 있습니다. 나이스 연결 학교나 급식 정보는 변경되지 않습니다.
            </span>
          </div>

          {error && (
            <p role="alert" className="field-hint weather-location-error">
              {error}
            </p>
          )}
          {results &&
            (results.length ? (
              <ul className="school-settings-link-list">
                {results.map((result) => {
                  const key =
                    result.selection.source === "location"
                      ? `loc:${result.selection.schoolId}:${result.selection.address}`
                      : result.selection.source === "region"
                        ? `reg:${result.selection.regionId}`
                        : `neis:${result.selection.neis_office_code}:${result.selection.neis_school_code}`;
                  return (
                    <li key={key}>
                      <div>
                        <strong>
                          {result.name}{" "}
                          <span className="settings-result-kind">
                            {result.selection.source === "region" ? "지역" : "학교"}
                          </span>
                        </strong>
                        <small>{result.address}</small>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          saveSelection(
                            result.selection,
                            `‘${result.name}’ 기준으로 날씨 위치를 저장했습니다.`,
                          )
                        }
                      >
                        선택
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p role="status" className="field-hint">
                일치하는 학교나 지역을 찾지 못했습니다. 다른 학교명이나 시·군·구 이름으로 검색해 주세요.
              </p>
            ))}
        </div>
      )}
      <InlineNotice mutation={m} />
    </div>
  );
}
