"use client";
import {
  cloneElement,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Printer, X, Inbox } from "lucide-react";
import { SheetHandle } from "@/components/ui/sheet-handle";
import { useToast, type ToastTone } from "@/components/ui/work-toast";
import {
  ConfirmDialog,
  confirmDialog,
  type DialogTone,
} from "@/components/ui/feedback-dialog";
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
  Drawer,
  FormSavedContext,
  useModalFormSaved,
  type DrawerProps,
  type DrawerSize,
} from "@/components/ui/drawer";
import { useEditGuard } from "@/lib/device-session";
import { sanitizeFeedbackMessage } from "@/lib/toast-store";
import type { Result } from "@/lib/models";

export { Drawer, useModalFormSaved, type DrawerProps, type DrawerSize };

const DESTRUCTIVE_CONFIRM_HINT = /삭제|제거|취소|폐기|초기화|해제|철회|버리고/;

export function Notice({
  message,
  error = false,
  toasted = false,
  inline = false,
  tone,
}: {
  message: string;
  error?: boolean;
  toasted?: boolean;
  inline?: boolean;
  tone?: ToastTone;
}) {
  const toastApi = useToast();
  const lastToasted = useRef<string>("");
  const cleaned = sanitizeFeedbackMessage(message);
  const shouldToast = Boolean(cleaned) && !inline && !toasted;

  useEffect(() => {
    if (!shouldToast || !cleaned) {
      if (!cleaned) lastToasted.current = "";
      return;
    }
    const sig = `${error ? "err" : (tone ?? "ok")}:${cleaned}`;
    if (lastToasted.current === sig) return;
    lastToasted.current = sig;
    toastApi.show({
      message: cleaned,
      tone: tone ?? (error ? "error" : "success"),
    });
  }, [cleaned, error, shouldToast, toastApi, tone]);

  if (!cleaned) return null;
  if (toasted || shouldToast) return null;
  return (
    <div
      className={`notice ${error ? "notice-error" : "notice-success"}`}
      role={error ? "alert" : "status"}
    >
      {error ? <AlertCircle size={17} /> : <CheckCircle2 size={17} />}
      <span>{cleaned}</span>
    </div>
  );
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

export function ModalHeader({ title, description, closeBlocked, headerAction }: {
  headerAction?:ReactNode;
  title: string;
  description: ReactNode;
  closeBlocked?: boolean;
}) {
  const close = useRef<HTMLButtonElement>(null);
  return (
    <DialogHeader>
      {!closeBlocked && <SheetHandle onDismiss={() => close.current?.click()} />}
      <DialogTitle>{title}</DialogTitle>
      {headerAction}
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
  headerAction,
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
  trackFormChanges = true,
}: {
  headerAction?:ReactNode;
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
  trackFormChanges?: boolean;
}) {
  const [formDirty, setFormDirty] = useState(false),
    key = useId();
  const confirmOpenRef = useRef(false);
  useEditGuard(`modal:${key}`, open && (formDirty || dirty));
  if (!open && formDirty) setFormDirty(false);
  return (
    <FormSavedContext.Provider value={() => setFormDirty(false)}>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!value && closeBlocked) return;
          if (!value && (formDirty || dirty)) {
            if (confirmOpenRef.current) return;
            confirmOpenRef.current = true;
            void confirmDialog({
              title: "작성 중인 내용을 닫을까요?",
              description: "저장하지 않은 입력 내용은 사라집니다.",
              confirmLabel: "닫기",
              cancelLabel: "취소",
              tone: "destructive",
            }).then((confirmed) => {
              confirmOpenRef.current = false;
              if (!confirmed) return;
              setFormDirty(false);
              onOpenChange(false);
            });
            return;
          }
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
          onPointerDownOutside={(event) => {
            const target = event.target instanceof Element ? event.target : null;
            if (target?.closest('[data-slot="drawer-content"],[data-slot="drawer-overlay"]')) {
              event.preventDefault();
            }
          }}
          onInteractOutside={(event) => {
            const target = event.target instanceof Element ? event.target : null;
            if (target?.closest('[data-slot="drawer-content"],[data-slot="drawer-overlay"]')) {
              event.preventDefault();
            }
          }}
          onEscapeKeyDown={(event) => {
            if (document.querySelector('[data-slot="drawer-content"]')) {
              event.preventDefault();
            }
          }}
          onChangeCapture={(event) => {
            if (!trackFormChanges) return;
            const target = event.target instanceof Element ? event.target : null;
            if (target?.closest('[data-slot="drawer-content"]')) return;
            setFormDirty(true);
          }}
        >
          <ModalHeader
            headerAction={headerAction}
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
  tone,
  confirmLabel = "확인",
  cancelLabel = "취소",
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description: string;
  onConfirm: () => void;
  pending?: boolean;
  tone?: DialogTone;
  confirmLabel?: string;
  cancelLabel?: string;
}) {
  const resolvedTone: DialogTone =
    tone ?? (DESTRUCTIVE_CONFIRM_HINT.test(title) ? "destructive" : "default");
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      onConfirm={onConfirm}
      pending={pending}
      tone={resolvedTone}
      confirmLabel={confirmLabel}
      cancelLabel={cancelLabel}
    />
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
    <Button type="submit" loading={pending}>
      {children}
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
  const toastApi = useToast();
  const formSaved = useContext(FormSavedContext);
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);
  const mutationKey = useId();
  useEditGuard(`mutation:${mutationKey}`, pending);
  const [notice, setNotice] = useState<{message:string;error:boolean;toasted?:boolean;inline?:boolean}>({ message: "", error: false });
  const router = useRouter();
  function execute<T>(
    task: () => Promise<Result<T>>,
    onSuccess?: (data: T) => void,
    message = "저장되었습니다.",
  ) {
    if (pending || inFlight.current) return;
    if (!navigator.onLine) {
      const offlineMsg =
        "오프라인 상태에서는 저장할 수 없습니다. 입력 내용은 유지되며 연결 복구 후 다시 시도해 주세요.";
      const toasted = feedback === "toast";
      setNotice({ message: offlineMsg, error: true, toasted, inline: feedback === "inline" });
      if (toasted) toastApi.error(offlineMsg);
      return;
    }
    inFlight.current = true;
    setNotice({ message: "", error: false });
    startTransition(async () => {
      try {
        const result = await task();
        if (!result.ok) {
          const errorMessage = sanitizeFeedbackMessage(result.error) || "요청을 처리하지 못했습니다.";
          const toasted = feedback === "toast";
          setNotice({ message: errorMessage, error: true, toasted, inline: feedback === "inline" });
          if (toasted) toastApi.error(errorMessage);
          return;
        }
        const cleanMessage = sanitizeFeedbackMessage(message);
        const toasted = feedback === "toast" && Boolean(cleanMessage);
        setNotice({ message: cleanMessage, error: false, toasted, inline: feedback === "inline" });
        if (toasted) toastApi.success(cleanMessage);
        formSaved();
        router.refresh();
        onSuccess?.(result.data);
      } catch {
        const errorMessage = "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.";
        const toasted = feedback === "toast";
        setNotice({ message: errorMessage, error: true, toasted, inline: feedback === "inline" });
        if (toasted) toastApi.error(errorMessage);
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
