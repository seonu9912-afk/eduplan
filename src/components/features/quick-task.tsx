"use client";

import { useRef, useState } from "react";
import { CalendarPlus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveSharedTask, type TaskScope } from "@/lib/task-client-store";
import { toast } from "@/lib/toast-store";

export function QuickTask({ scope, listId }: { scope: TaskScope; listId: string | null }) {
  const [title, setTitle] = useState("");
  const [more, setMore] = useState(false);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [description, setDescription] = useState("");
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);
  const composingRef = useRef(false);
  const idRef = useRef<string | null>(null);

  async function submitTask() {
    if (submittingRef.current) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    submittingRef.current = true;
    setPending(true);
    try {
      idRef.current ??= crypto.randomUUID();
      const trimmedUrl = url.trim();
      const result = await saveSharedTask(
        scope,
        {
          workspace: scope.workspace,
          year: scope.year,
          id: idRef.current,
          version: 0,
          kind: "personal",
          list_id: listId,
          title: trimmedTitle,
          description: description.trim(),
          department: "",
          due_date: date.trim() || null,
          due_time: time.trim() || null,
          resources: trimmedUrl ? [{ name: "관련 링크", url: trimmedUrl }] : [],
          submission_url: null,
          source_business_id: null,
          deadline_from_source: false,
        },
        null,
      );
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      idRef.current = null;
      setTitle("");
      setDate("");
      setTime("");
      setDescription("");
      setUrl("");
      setMore(false);
      toast.success("할 일을 추가했습니다.");
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    } catch {
      toast.error("저장에 실패했습니다. 입력 내용을 확인한 뒤 다시 시도해 주세요.");
    } finally {
      submittingRef.current = false;
      setPending(false);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }

  return (
    <form
      className="ep-quick-task"
      onSubmit={(event) => {
        event.preventDefault();
        if (composingRef.current) return;
        void submitTask();
      }}
    >
      <div className="ep-quick-task-row">
        <input
          ref={inputRef}
          name="title"
          type="text"
          aria-label="새 할 일"
          maxLength={200}
          placeholder="할 일 추가"
          enterKeyHint="done"
          autoComplete="off"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            if (composingRef.current || event.nativeEvent.isComposing || event.keyCode === 229) {
              return;
            }
            event.preventDefault();
            void submitTask();
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ep-quick-task-desktop-only ep-quick-task-date-btn"
          aria-label="기한과 세부 내용"
          title="기한과 세부 내용"
          aria-expanded={more}
          disabled={pending}
          onClick={() => setMore((prev) => !prev)}
        >
          <CalendarPlus size={17} aria-hidden="true" />
        </Button>
        <Button
          type="submit"
          size="icon"
          className="ep-quick-task-desktop-only ep-quick-task-add-btn"
          aria-label="할 일 추가"
          title="할 일 추가"
          loading={pending}
          disabled={pending}
        >
          <Plus size={18} aria-hidden="true" />
        </Button>
      </div>
      <div className="ep-quick-task-details ep-quick-task-desktop-only" hidden={!more}>
        <input
          type="date"
          name="date"
          aria-label="마감일"
          disabled={pending}
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
        <input
          type="time"
          name="time"
          aria-label="마감 시간"
          disabled={pending}
          value={time}
          onChange={(event) => setTime(event.target.value)}
        />
        <input
          name="description"
          placeholder="세부 내용"
          aria-label="세부 내용"
          maxLength={4000}
          disabled={pending}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <input
          type="url"
          name="url"
          placeholder="관련 링크"
          aria-label="관련 링크"
          disabled={pending}
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
      </div>
    </form>
  );
}
