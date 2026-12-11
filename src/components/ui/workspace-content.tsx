import type { ComponentPropsWithoutRef, ReactNode, CSSProperties } from "react";

type StatusTone = "neutral" | "success" | "warning" | "danger" | "progress";

export function StatusText({tone="neutral",className="",visuallyHidden=false,...props}: ComponentPropsWithoutRef<"span"> & {tone?:StatusTone;visuallyHidden?:boolean}) {
  return <span role="status" {...props} className={[visuallyHidden?"sr-only":"ep-status",className].filter(Boolean).join(" ")} data-tone={tone}/>;
}

export type SummaryMetric = {label:string;value:ReactNode;emphasis?:boolean};
export function SummaryMetrics({label,items,layout="stack",className=""}:{label:string;items:readonly SummaryMetric[];layout?:"stack"|"inline";className?:string}) {
  return <section aria-label={label} className={["ep-summary-metrics",className].filter(Boolean).join(" ")} data-layout={layout} style={{"--ep-metric-count":Math.max(1,items.length)} as CSSProperties}>
    {items.map(item=><div key={item.label}><span className="ep-summary-label">{item.label}</span><strong className="ep-summary-value" data-emphasis={item.emphasis?"":undefined}>{item.value}</strong></div>)}
  </section>;
}

/** Only independent records use list-table styling; matrix editors retain their grid. */
export function ListTable({className="",...props}:ComponentPropsWithoutRef<"table">) {
  return <table {...props} className={["ep-list-table",className].filter(Boolean).join(" ")}/>;
}
export function ListTableSurface({className="",...props}:ComponentPropsWithoutRef<"div">) {
  return <div {...props} className={["ep-page-surface","ep-list-surface",className].filter(Boolean).join(" ")}/>;
}

/** Shared surface geometry; feature-specific navigation and visibility stay with the caller. */
export function WorkspaceSidebar({className="",...props}:ComponentPropsWithoutRef<"aside">) {
  return <aside {...props} className={["ep-workspace-sidebar",className].filter(Boolean).join(" ")}/>;
}
