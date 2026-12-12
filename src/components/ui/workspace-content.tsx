import type { ComponentPropsWithoutRef, ReactNode, CSSProperties } from "react";

type StatusTone = "neutral" | "success" | "warning" | "danger" | "progress";

export function StatusText({tone="neutral",className="",visuallyHidden=false,...props}: ComponentPropsWithoutRef<"span"> & {tone?:StatusTone;visuallyHidden?:boolean}) {
  return <span role="status" {...props} className={[visuallyHidden?"sr-only":"ep-status",className].filter(Boolean).join(" ")} data-tone={tone}/>;
}

export type SummaryMetric = {label:string;value:ReactNode;emphasis?:boolean;muted?:boolean};
export function SummaryMetrics({label,items,layout="stack",columns,className=""}:{label:string;items:readonly SummaryMetric[];layout?:"stack"|"inline"|"tiles";columns?:number;className?:string}) {
  return <section aria-label={label} className={["ep-summary-metrics",className].filter(Boolean).join(" ")} data-layout={layout} style={{"--ep-metric-count":Math.max(1,columns??items.length)} as CSSProperties}>
    {items.map(item=><div key={item.label}><span className="ep-summary-label">{item.label}</span><strong className="ep-summary-value" data-emphasis={item.emphasis?"":undefined} data-muted={item.muted?"":undefined}>{item.value}</strong></div>)}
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

/** A persistent desktop rail that becomes an optional panel on narrow screens. */
export function WorkspaceSplit({sidebar,children,mobileOpen=false,sidebarWidth="340px",className=""}:{sidebar:ReactNode;children:ReactNode;mobileOpen?:boolean;sidebarWidth?:string;className?:string}) {
  return <div className={["ep-workspace-split",className].filter(Boolean).join(" ")} data-sidebar-open={mobileOpen?"true":"false"} style={{"--ep-sidebar-width":sidebarWidth} as CSSProperties}>
    <div className="ep-workspace-split-rail">{sidebar}</div>
    <div className="ep-workspace-split-main">{children}</div>
  </div>;
}
export function SidebarSection({title,detail,children}:{title:string;detail?:ReactNode;children:ReactNode}) {
  return <section className="ep-sidebar-section"><header className="ep-sidebar-section-heading"><h3>{title}</h3>{detail&&<small>{detail}</small>}</header>{children}</section>;
}
export function PropertyRow({label,icon,children}:{label:string;icon?:ReactNode;children:ReactNode}) {
  return <div className="ep-property-row"><span className="ep-property-label">{icon}{label}</span><div className="ep-property-value">{children}</div></div>;
}
export function MiniBarChart({label,total,items,max}:{label:string;total?:ReactNode;items:readonly {label:string;value:number}[];max:number}) {
  const scale=Math.max(1,max,...items.map(i=>i.value));
  return <section className="ep-mini-chart" aria-label={label}><header><strong>{label}</strong>{total&&<small>{total}</small>}</header><div className="ep-mini-chart-bars" style={{"--ep-chart-count":items.length} as CSSProperties}>
    {items.map(i=><div key={i.label} className="ep-mini-chart-column"><div className="ep-mini-chart-plot"><span className="ep-mini-chart-mark" style={{"--ep-bar-size":(i.value/scale*100)+"%"} as CSSProperties}><span>{i.value}</span></span></div><span className="ep-mini-chart-label">{i.label}</span></div>)}
  </div></section>;
}
