"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useEditGuard } from "@/lib/device-session";
import { cn } from "@/lib/utils";

export const FormSavedContext = createContext<() => void>(() => {});

export function useModalFormSaved() {
  return useContext(FormSavedContext);
}

/**
 * Single-drawer coordination: opening a new right-side Drawer asks any other
 * currently open clean Drawer to close so drawers never stack on top of each other.
 */
type DrawerCloseListener = (openedId: string) => void;
const activeDrawerListeners = new Map<string, DrawerCloseListener>();

function announceDrawerOpen(openedId: string) {
  for (const [id, listener] of activeDrawerListeners) {
    if (id !== openedId) listener(openedId);
  }
}

export type DrawerSize = "sm" | "md" | "lg";

export interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  headerAction?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  size?: DrawerSize;
  /** Desktop default is false so the spreadsheet/table remains clearly readable. */
  backdrop?: boolean;
  /** Allow dismissing by clicking outside when backdrop is shown. Defaults to true when backdrop is true, false otherwise. */
  dismissOnOutsideClick?: boolean;
  dirty?: boolean;
  /** Track native input/select/textarea changes inside the drawer as unsaved form edits. Set false for live-applying or self-guarded drawers. */
  trackFormChanges?: boolean;
  closeBlocked?: boolean;
  className?: string;
  onOpenAutoFocus?: (event: Event) => void;
  onCloseAutoFocus?: (event: Event) => void;
}

export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  headerAction,
  footer,
  children,
  size = "md",
  backdrop = false,
  dismissOnOutsideClick,
  dirty = false,
  trackFormChanges = true,
  closeBlocked = false,
  className,
  onOpenAutoFocus,
  onCloseAutoFocus,
}: DrawerProps) {
  const [formDirty, setFormDirty] = useState(false);
  const id = useId();
  const confirmOpenRef = useRef(false);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const effectiveDirty = (trackFormChanges && formDirty) || dirty;
  const allowOutsideDismiss = dismissOnOutsideClick ?? backdrop;
  const latestRef = useRef({ effectiveDirty, closeBlocked, onOpenChange });
  useEffect(() => {
    latestRef.current = { effectiveDirty, closeBlocked, onOpenChange };
  });

  useEditGuard(`drawer:${id}`, open && effectiveDirty);

  if (!open && formDirty) setFormDirty(false);

  const requestClose = useCallback(() => {
    if (closeBlocked) return;
    if (effectiveDirty) {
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
    onOpenChange(false);
  }, [closeBlocked, effectiveDirty, onOpenChange]);

  // Coordinate single-drawer visibility only on open transitions so editing inside
  // the drawer never overwrites previousFocusRef or re-announces opening.
  useEffect(() => {
    if (!open) return;
    announceDrawerOpen(id);
    activeDrawerListeners.set(id, () => {
      const current = latestRef.current;
      if (!current.effectiveDirty && !current.closeBlocked) {
        setFormDirty(false);
        current.onOpenChange(false);
      }
    });
    return () => {
      activeDrawerListeners.delete(id);
    };
  }, [open, id]);

  const isOverlayElement = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.closest(
        '[data-slot="alert-dialog-content"],[data-slot="alert-dialog-overlay"],[data-slot="toast"],[data-dt-menu],[data-dt-flyout],[data-slot="dialog-content"]',
      ),
    );
  };

  return (
    <FormSavedContext.Provider value={() => setFormDirty(false)}>
      <DialogPrimitive.Root
        open={open}
        modal={backdrop}
        onOpenChange={(next) => {
          if (next) {
            onOpenChange(true);
            return;
          }
          requestClose();
        }}
      >
        <DialogPrimitive.Portal>
          {backdrop && (
            <DialogPrimitive.Overlay
              data-slot="drawer-overlay"
              className="ep-drawer-overlay"
            />
          )}
          <DialogPrimitive.Content
            ref={contentRef}
            data-slot="drawer-content"
            data-size={size}
            data-backdrop={backdrop ? "true" : "false"}
            className={cn("ep-drawer", className)}
            onChangeCapture={trackFormChanges ? () => setFormDirty(true) : undefined}
            onEscapeKeyDown={(event) => {
              // Let active alert-dialog / flyout handle Escape first.
              if (
                document.querySelector(
                  '[data-slot="alert-dialog-content"],[data-dt-menu],[data-dt-flyout]',
                )
              ) {
                event.preventDefault();
                return;
              }
              event.preventDefault();
              requestClose();
            }}
            onPointerDownOutside={(event) => {
              if (!allowOutsideDismiss || isOverlayElement(event.target)) {
                event.preventDefault();
              }
            }}
            onInteractOutside={(event) => {
              if (!allowOutsideDismiss || isOverlayElement(event.target)) {
                event.preventDefault();
              }
            }}
            onOpenAutoFocus={(event) => {
              const active = document.activeElement;
              if (
                active instanceof HTMLElement &&
                (!contentRef.current || !contentRef.current.contains(active))
              ) {
                previousFocusRef.current = active;
              }
              onOpenAutoFocus?.(event);
            }}
            onCloseAutoFocus={(event) => {
              if (onCloseAutoFocus) {
                onCloseAutoFocus(event);
                return;
              }
              event.preventDefault();
              const prev = previousFocusRef.current;
              if (prev && prev.isConnected) {
                prev.focus({ preventScroll: true });
              }
            }}
          >
            <header className="ep-drawer-header" data-slot="drawer-header">
              <div className="ep-drawer-title-group">
                <DialogPrimitive.Title className="ep-drawer-title" data-slot="drawer-title">
                  {title}
                </DialogPrimitive.Title>
                {description ? (
                  <DialogPrimitive.Description
                    className="ep-drawer-description"
                    data-slot="drawer-description"
                  >
                    {description}
                  </DialogPrimitive.Description>
                ) : (
                  <DialogPrimitive.Description className="sr-only">
                    {title} 세부 설정
                  </DialogPrimitive.Description>
                )}
              </div>
              <div className="ep-drawer-header-actions">
                {headerAction}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="닫기"
                  disabled={closeBlocked}
                  onClick={requestClose}
                >
                  <X size={18} aria-hidden="true" />
                </Button>
              </div>
            </header>
            <div className="ep-drawer-body" data-slot="drawer-body">
              {children}
            </div>
            {footer ? (
              <footer className="ep-drawer-footer" data-slot="drawer-footer">
                {footer}
              </footer>
            ) : null}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </FormSavedContext.Provider>
  );
}
