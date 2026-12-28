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
import { dynamicDraftTableSchema } from "@/lib/dynamic-teaching-draft";
import { toast } from "@/lib/toast-store";
import { z } from "zod";
const lessonSchema = z.object({
  semester: z.union([z.literal(1), z.literal(2)]),
  table: dynamicDraftTableSchema,
});
export type RecoveryLesson = z.infer<typeof lessonSchema>;
const recoverySchema = teachingDocumentSchema.extend({
  lessonDraft: lessonSchema.optional(),
});
type RecoveryDocument = z.infer<typeof recoverySchema>;

const DRAFT_SAVED_TOAST_KEY = "local-draft-saved";
const DRAFT_RECOVERY_TOAST_KEY = "local-draft-recovery";
const DRAFT_ERROR_TOAST_KEY = "local-draft-error";

export function RecoveryDraft({
  userId,
  workspaceId,
  courseId,
  version,
  document: plan,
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
  onRestore: (doc: TeachingDocument, lesson?: RecoveryLesson) => void;
}) {
  const document = useMemo(
    () => (lesson ? { ...plan, lessonDraft: lesson } : plan),
    [plan, lesson],
  );
  const key = `${userId}:${workspaceId}:${courseId}`;
  const [recovery, setRecovery] = useState<LocalDraft<RecoveryDocument> | null>();
  const [discarding, setDiscarding] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<LocalDraft | null>(null);
  const [compare, setCompare] = useState(false);
  // A server save can only remove a copy written or restored by this editor.
  const owned = useRef<LocalDraft | null>(null);
  const chain = useRef(Promise.resolve());
  const localSaveAcknowledgedRef = useRef(false);

  useEffect(() => {
    let active = true;
    void readDraft<RecoveryDocument>(key, userId)
      .then((d) => {
        if (active) setRecovery(d);
      })
      .catch(() => {
        if (active) {
          setError(
            "기기 임시 저장을 사용할 수 없습니다. 연결 중에 서버 저장을 이용하세요.",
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
          owned.current = await writeDraft(
            {
              key,
              userId,
              workspaceId,
              baseVersion: version,
              document,
            },
            owned.current,
          );
          if (active) {
            setError("");
            setSaved(owned.current);
          }
        })
        .catch((reason) => {
          if (active)
            setError(
              reason instanceof DraftConflict
                ? "기기 임시 저장본이나 로그인 계정이 변경되어 기기 저장을 중지했습니다. 화면을 닫기 전에 서버 저장을 확인하세요."
                : "기기 임시 저장 실패 · 화면을 닫기 전에 서버에 저장해 주세요.",
            );
        });
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [key, userId, workspaceId, version, document, dirty, editable, recovery]);

  const wasDirty = useRef(dirty);
  useEffect(() => {
    if (!dirty) {
      localSaveAcknowledgedRef.current = false;
      toast.dismissByKey(DRAFT_SAVED_TOAST_KEY);
    }
    if (wasDirty.current && !dirty) {
      chain.current = chain.current
        .then(async () => {
          if (!owned.current) return;
          await removeDraft(owned.current);
          owned.current = null;
          setError("");
          setSaved(null);
        })
        .catch(() =>
          setError(
            "기기 임시 저장본을 정리하지 못했습니다. 서버 저장본과 비교해 주세요.",
          ),
        );
    }
    wasDirty.current = dirty;
  }, [dirty, key]);

  const valid = useMemo(
    () => recovery && recoverySchema.safeParse(recovery.document).success,
    [recovery],
  );
  const conflict = recovery && recovery.baseVersion !== version;

  // Unified capsule toast for local device temp-save status (never implies server save).
  useEffect(() => {
    if (error) {
      toast.show({
        key: DRAFT_ERROR_TOAST_KEY,
        message: error,
        tone: "error",
        persist: true,
        confirmLabel: "확인",
      });
    } else {
      toast.dismissByKey(DRAFT_ERROR_TOAST_KEY);
    }
  }, [error]);

  useEffect(() => {
    if (
      dirty &&
      !error &&
      !recovery &&
      saved &&
      saved.baseVersion === version &&
      !localSaveAcknowledgedRef.current
    ) {
      toast.show({
        key: DRAFT_SAVED_TOAST_KEY,
        message:
          "이 기기에 임시 저장됨(최대 4시간 보관) · 서버 저장과 별도입니다.",
        tone: "info",
        persist: true,
        confirmLabel: "확인",
        onConfirm: () => {
          // Confirming only dismisses this reminder; it never triggers server save.
          localSaveAcknowledgedRef.current = true;
        },
      });
    }
  }, [dirty, error, recovery, saved, version]);

  useEffect(() => {
    if (recovery) {
      const savedAtLabel = new Date(recovery.savedAt).toLocaleString("ko-KR");
      toast.show({
        key: DRAFT_RECOVERY_TOAST_KEY,
        message: `${savedAtLabel} 기기 임시 저장본(최대 4시간 보관 · 서버 미반영)이 있습니다.`,
        tone: "warning",
        persist: true,
        confirmLabel: "확인",
        action: {
          label: "비교·복원",
          onClick: () => setCompare(true),
        },
      });
    } else {
      toast.dismissByKey(DRAFT_RECOVERY_TOAST_KEY);
    }
  }, [recovery]);

  useEffect(
    () => () => {
      toast.dismissByKey(DRAFT_SAVED_TOAST_KEY);
      toast.dismissByKey(DRAFT_RECOVERY_TOAST_KEY);
      toast.dismissByKey(DRAFT_ERROR_TOAST_KEY);
    },
    [],
  );

  const discard = async () => {
    if (!recovery) return;
    setDiscarding(true);
    try {
      await removeDraft(recovery);
      setRecovery(null);
      setCompare(false);
      setError("");
    } catch (reason) {
      setError(
        reason instanceof DraftConflict
          ? "기기 임시 저장본이나 로그인 계정이 변경되어 삭제하지 않았습니다. 문서를 다시 열어 확인하세요."
          : "기기 임시 저장본을 정리하지 못했습니다.",
      );
    } finally {
      setDiscarding(false);
    }
  };

  if (!recovery) return null;

  return (
    <Modal
      open={compare}
      onOpenChange={setCompare}
      title="기기 임시 저장본 비교"
      description="기기 내 임시 저장(최대 4시간 보관)은 서버 저장과 별개입니다. 복원 후 서버에 직접 저장해 주세요."
      wide
    >
      <p>
        {!valid
          ? "임시 저장본 형식이 달라 비교만 가능합니다."
          : conflict
            ? "서버 버전이 달라 자동 복원하지 않습니다. 비교 화면에서 필요한 내용을 복사하세요."
            : "복원은 이 편집 화면에만 적용되며 서버에는 자동 저장되지 않습니다."}
      </p>
      <div className="mobile-view-toolbar">
        <Button
          disabled={!editable || !!conflict || dirty || discarding || !valid}
          onClick={() => {
            owned.current = recovery;
            const { lessonDraft, ...restoredDoc } = recoverySchema.parse(
              recovery.document,
            );
            onRestore(restoredDoc, lessonDraft);
            setRecovery(null);
            setCompare(false);
          }}
        >
          임시 저장본 복원
        </Button>
        <Button
          variant="outline"
          disabled={discarding}
          onClick={() => void discard()}
        >
          기기 임시 저장본 버리기
        </Button>
      </div>
      <div className="mobile-recovery-diff">
        <section>
          <h3>현재 편집본 · v{version}</h3>
          <pre>{JSON.stringify(document, null, 2)}</pre>
        </section>
        <section>
          <h3>기기 임시 저장본 · 기준 v{recovery.baseVersion}</h3>
          <pre>{JSON.stringify(recovery.document, null, 2)}</pre>
        </section>
      </div>
    </Modal>
  );
}
