import { forwardRef, type ComponentPropsWithoutRef } from "react";

/** Common page tools. Feature components supply controls, not toolbar geometry. */
export const PageToolbar = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<"div">>(
  function PageToolbar({ className = "", ...props }, ref) {
    return <div {...props} ref={ref} className={["ep-page-toolbar",className].filter(Boolean).join(" ")} />;
  }
);

export function ToolbarGroup({ className = "", ...props }: ComponentPropsWithoutRef<"div">) {
  return <div {...props} className={["ep-page-toolbar-group",className].filter(Boolean).join(" ")} />;
}
