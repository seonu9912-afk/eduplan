"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/common";
import {
  DraftConflict,
  readDraft,
  writeDraft,
  removeDraft,
  type LocalDraft,
} from "@/lib/draft-storage";
import { teachingDocumentSchema, type TeachingDocument } from "@/lib/teaching";
import {dynamicDraftTableSchema} from "@/lib/dynamic-teaching-draft";
import {z} from "zod";
const lessonSchema=z.object({semester:z.union([z.literal(1),z.literal(2)]),table:dynamicDraftTableSchema});
export type RecoveryLesson=z.infer<typeof lessonSchema>;
const recoverySchema=teachingDocumentSchema.extend({lessonDraft:lessonSchema.optional()});
type RecoveryDocument=z.infer<typeof recoverySchema>;
export function RecoveryDraft({
  userId,
  workspaceId,
  courseId,
  version,
  document:plan,
  lesson,
  dirty,
  editable,
  onRestore,
}: {
  userId: string;
  workspaceId: string;
  courseId: string;
  version: number;
  document: TeachingDocument;
  lesson?: RecoveryLesson;
  dirty: boolean;
  editable: boolean;
  onRestore: (doc: TeachingDocument,lesson?:RecoveryLesson) => void;
}) {
  const document=useMemo(()=>lesson?{...plan,lessonDraft:lesson}:plan,[plan,lesson]);
  const key = `${userId}:${workspaceId}:${courseId}`,
    [recovery, setRecovery] = useState<LocalDraft<RecoveryDocument> | null>(),
    [discarding, setDiscarding] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState<LocalDraft | null>(null),
    [compare, setCompare] = useState(false),
    // A server save can only remove a copy written or restored by this editor.
    owned = useRef<LocalDraft | null>(null),
    chain = useRef(Promise.resolve());
  useEffect(() => {
    let active = true;
    void readDraft<RecoveryDocument>(key, userId)
      .then((d) => {
        if (active) setRecovery(d);
      })
      .catch(() => {
        if (active) {
          setError(
            "기기 임시 보존을 사용할 수 없습니다. 연결 중에 서버 저장을 이용하세요.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [key, userId]);
  useEffect(() => {
    if (!dirty || !editable || recovery !== null) return;
    let active = true;
    const timer = setTimeout(() => {
      chain.current = chain.current
        .then(async () => {
          owned.current = await writeDraft({
            key,
            userId,
            workspaceId,
            baseVersion: version,
            document,
          }, owned.current);
          if (active) {
            setError("");
            setSaved(owned.current);
          }
        })
        .catch((reason) => {
          if (active)
            setError(reason instanceof DraftConflict
              ? "기기 초안이나 로그인 계정이 변경되어 임시 보존을 중지했습니다. 화면을 닫기 전에 서버 저장을 확인하세요."
              : "임시 보존 실패 · 화면을 닫기 전에 서버에 저장해 주세요.");
        });
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [key, userId, workspaceId, version, document, dirty, editable, recovery]);
  const wasDirty = useRef(dirty);
  useEffect(() => {
    if (wasDirty.current && !dirty) {
      chain.current = chain.current
        .then(async () => {
          if (!owned.current) return;
          await removeDraft(owned.current);
          owned.current = null;
          setError("");
          setSaved(null);
        })
        .catch(() => setError("기기 초안을 정리하지 못했습니다. 서버 저장본과 비교해 주세요."));
    }
    wasDirty.current = dirty;
  }, [dirty, key]);
  const valid = useMemo(
    () => recovery && recoverySchema.safeParse(recovery.document).success,
    [recovery],
  );
  if (!recovery && !dirty && !error) return null;
  const conflict = recovery && recovery.baseVersion !== version;
  const discard = async () => {
    if (!recovery) return;
    setDiscarding(true);
    try {
      await removeDraft(recovery);
      setRecovery(null);
      setError("");
    } catch (reason) {
      setError(reason instanceof DraftConflict
        ? "기기 초안이나 로그인 계정이 변경되어 삭제하지 않았습니다. 문서를 다시 열어 확인하세요."
        : "임시 초안을 정리하지 못했습니다.");
    } finally {
      setDiscarding(false);
    }
  };
  return (
    <aside className="mobile-draft-notice no-print" role="status">
      {error && <p role="alert">{error}</p>}
      {dirty && !error && <p>{recovery
        ? "이전 초안을 보존하고 있습니다. 현재 입력은 서버에 저장해 주세요."
        : saved?.document === document && saved.baseVersion === version
          ? "기기에 임시 보존됨 · 서버 저장과 별도 · 최대 4시간"
          : "기기 임시 보존 준비 중…"}</p>}
      {recovery && (
        <>
          <p>
            {new Date(recovery.savedAt).toLocaleString("ko-KR")}의 미저장 초안이
            있습니다.{" "}
            {!valid
              ? "초안 형식이 달라 비교만 가능합니다."
              : conflict
              ? "서버 버전이 달라 자동 복원하지 않습니다. 비교 화면에서 필요한 내용을 복사하세요."
              : "복원은 이 편집 화면에만 적용됩니다."}
          </p>
          <div className="mobile-view-toolbar">
            <Button variant="outline" onClick={() => setCompare(true)}>
              현재 계획과 비교
            </Button>
            <Button
              disabled={!editable || !!conflict || dirty || discarding || !valid}
              onClick={() => {
                owned.current = recovery;
                const {lessonDraft,...document}=recoverySchema.parse(recovery.document);
                onRestore(document,lessonDraft);
                setRecovery(null);
              }}
            >
              초안 복원
            </Button>
            <Button
              variant="outline"
              disabled={discarding}
              onClick={discard}
            >
              임시 초안 버리기
            </Button>
          </div>
        </>
      )}
      <Modal
        open={compare}
        onOpenChange={setCompare}
        title="미저장 초안 비교"
        wide
      >
        <p>
          초안의 내용을 복사해 현재 주차·평가 항목에 입력하세요. 공식 확정
          상태는 복원하지 않습니다.
        </p>
        <div className="mobile-recovery-diff">
          <section>
            <h3>현재 편집본 · v{version}</h3>
            <pre>{JSON.stringify(document, null, 2)}</pre>
          </section>
          <section>
            <h3>기기 초안 · 기준 v{recovery?.baseVersion}</h3>
            <pre>{JSON.stringify(recovery?.document, null, 2)}</pre>
          </section>
        </div>
      </Modal>
    </aside>
  );
}
