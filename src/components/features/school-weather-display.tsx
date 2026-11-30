import type { ReactNode } from "react";
import type { SchoolWeather, HourlySchoolWeather } from "@/lib/school-public-data-model";

function WeatherArt({condition,hour}:{condition:string|null;hour?:number}){
 const night=hour!==undefined&&(hour<6||hour>=18);
 const snow=!!condition&&/눈/.test(condition),rain=!!condition&&/비|소나기|빗방울/.test(condition);
 const clear=condition==="맑음",partly=condition==="구름 많음";
 return <svg className="weather-art" viewBox="0 0 48 48" role="img" aria-label={condition??"예보 없음"}>
  {!condition?<><circle cx="24" cy="24" r="15" fill="#a3afbf" opacity=".18"/><text x="24" y="30" textAnchor="middle" fontSize="19" fill="currentColor">?</text></>:<>
   {(clear||partly)&& (night?<><path d="M30 5a17 17 0 1 1-19 24A15 15 0 0 0 30 5Z" fill="#73a9ee"/><path d="m12 6 1.7 4.3L18 12l-4.3 1.7L12 18l-1.7-4.3L6 12l4.3-1.7Z" fill="#f4c854"/></>:<><circle cx={partly?17:24} cy={partly?16:24} r={partly?10:12} fill="#f4c44c"/><path d={partly?"M17 2v3M3 16h3M7 6l2 2M28 6l-2 2":"M24 3v5M24 40v5M3 24h5M40 24h5M9 9l4 4M35 35l4 4M39 9l-4 4M13 35l-4 4"} stroke="#eab845" strokeWidth="2" strokeLinecap="round"/></>)}
   {!clear&&<><path d="M9 34a8 8 0 0 1-1-16 13 13 0 0 1 25-3 10 10 0 0 1 2 19Z" fill={rain||snow?"#8d9caf":"#a9b4c1"}/><path d="M25 38a6 6 0 0 1-1-12 9 9 0 0 1 17 0 6 6 0 0 1 0 12Z" fill="#d3dbe3"/></>}
   {rain&&<path d="m12 38-2 5m12-5-2 5m12-5-2 5" stroke="#5e9de8" strokeWidth="2.4" strokeLinecap="round"/>}
   {snow&&<g fill="#82b9e9"><circle cx="13" cy="42" r="2"/><circle cx="25" cy="44" r="2"/><circle cx="36" cy="42" r="2"/></g>}
  </>}
 </svg>;
}
function HourlyTrend({hours}:{hours:HourlySchoolWeather[]}){
 const values=hours.flatMap(h=>h.temperature===null?[]:[h.temperature]);
 const low=values.length?Math.min(...values):0,high=values.length?Math.max(...values):0;
 const spread=Math.max(4,high-low);
 const mid=(high+low)/2, n=Math.max(1,hours.length);
 const x=(i:number)=>(i+.5)*300/n;
 const y=(value:number)=>35-(value-mid)*36/spread;
 const segments:string[][]=[];
 hours.forEach((h,i)=>{if(h.temperature===null)return;const point=x(i)+","+y(h.temperature);if(i===0||hours[i-1].temperature===null)segments.push([point]);else segments[segments.length-1].push(point);});
 return <div className="school-weather-trend" aria-label="앞으로 6시간 날씨 예보">
  <svg className="weather-trend-plot" viewBox="0 0 300 64" role="img" aria-label="시간별 기온 변화" >
   {segments.map((seg,i)=><polyline key={i} points={seg.join(" ")} fill="none" stroke="var(--weather-trend)" strokeWidth="1.7" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>)}
   {hours.map((h,i)=>h.temperature===null?<text key={h.date+h.hour} x={x(i)} y="27" textAnchor="middle" fontSize="11" fill="currentColor">—</text>:<g key={h.date+h.hour}><line x1={x(i)} y1={y(h.temperature)+4} x2={x(i)} y2="63" stroke="var(--border)" strokeDasharray="2 3"/><circle cx={x(i)} cy={y(h.temperature)} r="2.5" fill="var(--weather-trend)"/><text x={x(i)} y={y(h.temperature)-7} textAnchor="middle" fontSize="12" fill="currentColor">{h.temperature}°</text></g>)}
  </svg>
  <div className="weather-trend-hours" style={{gridTemplateColumns:"repeat("+n+", minmax(0,1fr))"}}>
   {hours.map(h=><div key={h.date+h.hour} className="weather-trend-hour" title={h.date+" "+h.hour+"시 · "+(h.condition??"예보 없음")}><span className="sr-only">{h.temperature===null?"기온 정보 없음":h.temperature+"도"}</span><WeatherArt condition={h.condition} hour={Number(h.hour)}/><b>{Number(h.hour)}시</b><small aria-label={h.precipitation===null?"강수확률 정보 없음":"강수확률 "+h.precipitation+"%"}>{h.precipitation===null?"—":h.precipitation+"%"}</small></div>)}
  </div>
 </div>;
}
export function SchoolWeatherDisplay({weather,air,source="기상청"}:{weather:SchoolWeather;air?:ReactNode;source?:string}){
 const currentHour=weather.forecastHour??weather.observedAt?.replace("어제 ","");
 return <>
  <div className="school-weather-visual">
   <div className="weather-current-group">
    <div className="weather-current-main"><WeatherArt condition={weather.condition} hour={currentHour?Number(currentHour.slice(0,2)):undefined}/><div><strong title={weather.observedAt?weather.observedAt+" 관측":"관측 기온 확인 불가"}>{weather.temperature===null?"—":weather.temperature+"°"}</strong><b title={weather.forecastHour?weather.forecastHour+" 예보":undefined}>{weather.condition??"날씨 확인 불가"}</b><div className="weather-high-low"><span title="최저 기온">최저 {weather.low===null?"—":weather.low+"°"}</span><span title="최고 기온">최고 {weather.high===null?"—":weather.high+"°"}</span></div></div></div>
    {air}
   </div>
   <HourlyTrend hours={weather.hourly}/>
  </div>
  <p className="public-data-source">{source}</p>
 </>;
}
