"use client";
import {
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useId,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, Printer, X, Inbox } from "lucide-react";
import { SheetHandle } from "@/components/ui/sheet-handle";
import { useWorkToast } from "@/components/ui/work-toast";
import { StatusText } from "@/components/ui/workspace-content";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogClose,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useEditGuard } from "@/lib/device-session";
import type { Result } from "@/lib/models";

const FormSavedContext = createContext<() => void>(() => {});
export function Notice({
  message,
  error = false,
  toasted = false,
}: {
  message: string;
  error?: boolean;
  toasted?: boolean;
}) {
  return message && (!toasted || error) ? (
    <div
      className={`notice ${error ? "notice-error" : "notice-success"}`}
      role={error ? "alert" : "status"}
    >
      {error ? <AlertCircle size={17} /> : <CheckCircle2 size={17} />}
      <span>{message}</span>
    </div>
  ) : null;
}
export function Field({
  label,
  children,
  hint,
  id,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  id: string;
}) {
  const hintId = `${id}-hint`;
  // Retain existing error descriptions and leave compound controls untouched.
  const control = hint && isValidElement<{ id?: string; "aria-describedby"?: string }>(children)
    && children.props.id === id
    ? cloneElement(children, {
        "aria-describedby": [children.props["aria-describedby"], hintId].filter(Boolean).join(" "),
      })
    : children;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {control}
      {hint ? <p id={hintId} className="field-hint">{hint}</p> : null}
    </div>
  );
}
export function ModalHeader({ title, description, closeBlocked }: {
  title: string;
  description: ReactNode;
  closeBlocked?: boolean;
}) {
  const close = useRef<HTMLButtonElement>(null);
  return (
    <DialogHeader>
      {!closeBlocked && <SheetHandle onDismiss={() => close.current?.click()} />}
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{description}</DialogDescription>
      <DialogClose asChild>
        <Button ref={close} type="button" variant="ghost" size="icon" aria-label="닫기" disabled={closeBlocked}>
          <X />
        </Button>
      </DialogClose>
    </DialogHeader>
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  wide = false,
  presentation = "form",
  onOpenAutoFocus,
  onCloseAutoFocus,
  dirty = false,
  closeBlocked = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  wide?: boolean;
  presentation?: "form" | "sheet";
  onOpenAutoFocus?: (event: Event) => void;
  onCloseAutoFocus?: (event: Event) => void;
  dirty?: boolean;
  closeBlocked?: boolean;
}) {
  const [formDirty, setFormDirty] = useState(false),
    key = useId();
  useEditGuard(`modal:${key}`, open && (formDirty || dirty));
  if (!open && formDirty) setFormDirty(false);
  return (
    <FormSavedContext.Provider value={() => setFormDirty(false)}>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!value && closeBlocked) return;
          if (
            !value &&
            (formDirty || dirty) &&
            !window.confirm("저장하지 않은 입력을 버리고 닫을까요?")
          )
            return;
          setFormDirty(false);
          onOpenChange(value);
        }}
      >
        <DialogContent
          className={`edu-dialog ${wide ? "edu-dialog-wide" : ""}`}
          data-presentation={presentation}
          showCloseButton={false}
          onOpenAutoFocus={onOpenAutoFocus}
          onCloseAutoFocus={onCloseAutoFocus}
          onChangeCapture={() => setFormDirty(true)}
        >
          <ModalHeader
            title={title}
            description={description ?? "필요한 정보를 입력하고 저장해 주세요."}
            closeBlocked={closeBlocked}
          />
          <div className="edu-dialog-body">{children}</div>
        </DialogContent>
      </Dialog>
    </FormSavedContext.Provider>
  );
}
export function Confirm({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  pending = false,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description: string;
  onConfirm: () => void;
  pending?: boolean;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>취소</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            onClick={(e) => {
              e.preventDefault();
              onConfirm();
            }}
          >
            {pending ? "처리 중…" : "확인"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
export function SubmitButton({
  pending,
  children = "저장하기",
}: {
  pending: boolean;
  children?: ReactNode;
}) {
  return (
    <Button type="submit" disabled={pending} aria-busy={pending}>
      {pending ? (
        <>
          <Loader2 className="spin" aria-hidden="true" />
          저장 중…
        </>
      ) : (
        children
      )}
    </Button>
  );
}
export function PrintButton() {
  return (
    <Button
      variant="outline"
      onClick={() => window.print()}
      className="no-print"
    >
      <Printer />
      인쇄 / PDF
    </Button>
  );
}
export function Empty({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon" aria-hidden="true">{icon ?? <Inbox />}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
export function SaveStatus({
  state,
  children,
}: {
  state: "draft" | "dirty" | "saving" | "saved" | "error" | "conflict";
  children: ReactNode;
}) {
  return (
    <StatusText className="save-status" data-state={state} tone={state==="saved"?"success":state==="dirty"?"warning":state==="saving"?"progress":state==="error"||state==="conflict"?"danger":"neutral"}>
      {children}
    </StatusText>
  );
}

export function useMutation({feedback="toast"}:{feedback?:"toast"|"inline"}={}) {
  const publishToast=useWorkToast();
  const formSaved = useContext(FormSavedContext);
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);
  const mutationKey = useId();
  useEditGuard(`mutation:${mutationKey}`, pending);
  const [notice, setNotice] = useState<{message:string;error:boolean;toasted?:boolean}>({ message: "", error: false });
  const router = useRouter();
  function execute<T>(
    task: () => Promise<Result<T>>,
    onSuccess?: (data: T) => void,
    message = "저장되었습니다.",
  ) {
    if (pending || inFlight.current) return;
    if (!navigator.onLine) {
      setNotice({
        message:
          "오프라인에서는 서버에 저장할 수 없습니다. 입력을 유지했으니 연결 복구 후 다시 시도하세요.",
        error: true,
      });
      return;
    }
    inFlight.current = true;
    setNotice({ message: "", error: false });
    startTransition(async () => {
      try {
        const result = await task();
        if (!result.ok) {
          setNotice({ message: result.error, error: true });
          return;
        }
        const toasted=!!publishToast&&feedback==="toast"&&!!message.trim();
        setNotice({ message, error: false, toasted });
        if(toasted)publishToast?.(message);
        formSaved();
        router.refresh();
        onSuccess?.(result.data);
      } catch {
        setNotice({
          message:
            "서버에 연결하지 못했습니다. 입력 내용은 유지됩니다. 다시 시도해 주세요.",
          error: true,
        });
      } finally {
        inFlight.current = false;
      }
    });
  }
  return {
    pending,
    isInFlight: () => inFlight.current,
    refresh: () => router.refresh(),
    execute,
    notice,
    setNotice,
  };
}
export function InlineNotice({
  mutation,
}: {
  mutation: ReturnType<typeof useMutation>;
}) {
  return <Notice {...mutation.notice} />;
}
