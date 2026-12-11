import type { ComponentPropsWithoutRef } from "react";

/** Common page tools. Feature components supply controls, not toolbar geometry. */
export function PageToolbar({ className = "", ...props }: ComponentPropsWithoutRef<"div">) {
  return <div {...props} className={["ep-page-toolbar",className].filter(Boolean).join(" ")} />;
}

export function ToolbarGroup({ className = "", ...props }: ComponentPropsWithoutRef<"div">) {
  return <div {...props} className={["ep-page-toolbar-group",className].filter(Boolean).join(" ")} />;
}
