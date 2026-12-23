"use client";

import { useCallback, useRef, useSyncExternalStore } from "react";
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
import {
  alertDialog,
  confirmDialog,
  dialogStore,
  type AlertDialogOptions,
  type ConfirmDialogOptions,
  type DialogTone,
} from "@/lib/dialog-store";

export { alertDialog, confirmDialog, dialogStore };
export type { AlertDialogOptions, ConfirmDialogOptions, DialogTone };

export function useConfirm() {
  return useCallback(
    (input: ConfirmDialogOptions | string) => confirmDialog(input),
    [],
  );
}

export function useAlert() {
  return useCallback(
    (input: AlertDialogOptions | string) => alertDialog(input),
    [],
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  onCancel,
  confirmLabel,
  cancelLabel = "취소",
  tone = "default",
  pending = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  onConfirm: () => void;
  onCancel?: () => void;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: DialogTone;
  pending?: boolean;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const resolvedConfirmLabel =
    confirmLabel ?? (tone === "destructive" ? "삭제" : "확인");

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && pending) return;
        if (!next) onCancel?.();
        onOpenChange(next);
      }}
    >
      <AlertDialogContent
        className="edu-alert-dialog"
        data-tone={tone}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (tone === "destructive") {
            cancelRef.current?.focus();
          } else {
            confirmRef.current?.focus();
          }
        }}
        onEscapeKeyDown={(event) => {
          if (pending) {
            event.preventDefault();
            return;
          }
          onCancel?.();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? (
            <AlertDialogDescription>{description}</AlertDialogDescription>
          ) : (
            <AlertDialogDescription className="sr-only">
              {title}
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter data-actions="two">
          <AlertDialogCancel
            ref={cancelRef}
            variant="secondary"
            disabled={pending}
            onClick={() => onCancel?.()}
          >
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            ref={confirmRef}
            variant={tone === "destructive" ? "destructive" : "default"}
            loading={pending}
            onClick={(event) => {
              event.preventDefault();
              if (!pending) onConfirm();
            }}
          >
            {resolvedConfirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function AlertDialogBox({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "확인",
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  onConfirm?: () => void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onConfirm?.();
        onOpenChange(next);
      }}
    >
      <AlertDialogContent
        className="edu-alert-dialog"
        data-kind="alert"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          confirmRef.current?.focus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? (
            <AlertDialogDescription>{description}</AlertDialogDescription>
          ) : (
            <AlertDialogDescription className="sr-only">
              {title}
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter data-actions="one">
          <AlertDialogAction
            ref={confirmRef}
            variant="default"
            onClick={(event) => {
              event.preventDefault();
              onConfirm?.();
              onOpenChange(false);
            }}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * Single root host for imperative confirmDialog() and alertDialog() calls.
 * Mounted once in RootLayout so overlays sit outside page overflow containers.
 */
export function FeedbackDialogHost() {
  const snapshot = useSyncExternalStore(
    dialogStore.subscribe,
    dialogStore.getSnapshot,
    () => null,
  );

  if (!snapshot) return null;

  const { request, open } = snapshot;

  if (request.kind === "alert") {
    return (
      <AlertDialogBox
        open={open}
        title={request.title}
        description={request.description}
        confirmLabel={request.confirmLabel}
        onConfirm={() => dialogStore.settle(true)}
        onOpenChange={(next) => {
          if (!next) dialogStore.settle(true);
        }}
      />
    );
  }

  return (
    <ConfirmDialog
      open={open}
      title={request.title}
      description={request.description}
      confirmLabel={request.confirmLabel}
      cancelLabel={request.cancelLabel}
      tone={request.tone}
      onConfirm={() => dialogStore.settle(true)}
      onCancel={() => dialogStore.settle(false)}
      onOpenChange={(next) => {
        if (!next) dialogStore.settle(false);
      }}
    />
  );
}
