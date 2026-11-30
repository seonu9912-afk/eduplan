/** Presentational placeholders only: callers own loading state and data. */
export function ContentSkeleton({label="자료를 불러오는 중…",rows=3,route=false}:{label?:string;rows?:number;route?:boolean}) {
 return <section className={`ep-loading${route?" ep-loading-route":""}`} aria-label={label}>
   {route&&<span className="ep-loading-brand">EduPlan</span>}
   <p className="ep-loading-label" role="status">{label}</p>
   <div className="ep-skeleton-layout" aria-busy="true" aria-hidden="true">
     <div className="ep-skeleton-toolbar"><span className="ep-skeleton-line ep-skeleton-title"/><span className="ep-skeleton-line ep-skeleton-action"/></div>
     <div className="ep-skeleton-card">
       {Array.from({length:rows},(_,index)=><div className="ep-skeleton-row" key={index}><div><span className="ep-skeleton-line ep-skeleton-short"/><span className="ep-skeleton-line ep-skeleton-medium"/></div><span className="ep-skeleton-line"/></div>)}
     </div>
   </div>
 </section>;
}
