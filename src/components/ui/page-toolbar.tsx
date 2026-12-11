import { forwardRef, type ComponentProps, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Button } from "./button";

/** Optional semantic layout. Callers own state and behavior; this component owns geometry. */
export type PageToolbarSlots = {
  period?: ReactNode;
  navigation?: ReactNode;
  search?: ReactNode;
  summary?: ReactNode;
  menu?: ReactNode;
  icons?: ReactNode;
  actions?: ReactNode;
  more?: ReactNode;
};

type PageToolbarProps = ComponentPropsWithoutRef<"div"> & { slots?: PageToolbarSlots; trailingLabel?: string };
const hasSlot = (node: ReactNode) => node !== null && node !== undefined && node !== false;

/** Existing children-based toolbars remain unchanged until explicitly migrated to slots. */
export const PageToolbar = forwardRef<HTMLDivElement, PageToolbarProps>(
  function PageToolbar({ className = "", slots, trailingLabel, children, ...props }, ref) {
    const slot = (name: keyof PageToolbarSlots) => hasSlot(slots?.[name]) ? (
      <div className="ep-toolbar-slot" data-toolbar-slot={name}>{slots?.[name]}</div>
    ) : null;
    const hasTrailing = slots && (["menu", "icons", "actions", "more"] as const).some(name => hasSlot(slots[name]));
    return (
      <div {...props} ref={ref} className={["ep-page-toolbar", className].filter(Boolean).join(" ")}
        data-toolbar-layout={slots ? "slots" : undefined}>
        {slots ? <>
          {(hasSlot(slots.period) || hasSlot(slots.navigation)) && <div className="ep-toolbar-leading">{slot("period")}{slot("navigation")}</div>}
          {slot("search")}
          {slot("summary")}
          {hasTrailing && <div className="ep-toolbar-trailing" role={trailingLabel ? "group" : undefined} aria-label={trailingLabel}>{slot("menu")}{slot("icons")}{slot("actions")}{slot("more")}</div>}
        </> : children}
      </div>
    );
  }
);

export function ToolbarGroup({ className = "", ...props }: ComponentPropsWithoutRef<"div">) {
  return <div {...props} className={["ep-page-toolbar-group", className].filter(Boolean).join(" ")} />;
}

/** One neutral background for any number of related icon actions; overflow stays outside. */
export function ToolbarIconGroup({ className = "", ...props }: ComponentPropsWithoutRef<"div"> & { "aria-label": string }) {
  return <div {...props} role="group" className={["ep-toolbar-icon-group", className].filter(Boolean).join(" ")} />;
}

type ToolbarIconButtonProps = Omit<ComponentProps<typeof Button>, "variant" | "size" | "asChild"> & { "aria-label": string };

/** A labelled ghost icon button; its group, not the button, supplies the surface. */
export function ToolbarIconButton({ className = "", type = "button", title, ...props }: ToolbarIconButtonProps) {
  return <Button {...props} type={type} title={title ?? props["aria-label"]} variant="ghost" size="icon"
    className={["ep-toolbar-icon-button", className].filter(Boolean).join(" ")} />;
}
