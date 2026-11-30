import type { ReactNode } from "react";
import { Sun, MoonStar, Cloud, CloudSun, CloudMoon, CloudRain, CloudSnow, CircleHelp } from "lucide-react";
import type { SchoolWeather, HourlySchoolWeather } from "@/lib/school-public-data-model";

function WeatherArt({condition,hour}:{condition:string|null;hour?:number}){
 const night=hour!==undefined&&(hour<6||hour>=18);
 const snow=!!condition&&/눈/.test(condition),rain=!!condition&&/비|소나기|빗방울/.test(condition);
 const clear=condition==="맑음",partly=condition==="구름 많음";
 const Icon=!condition?CircleHelp:snow?CloudSnow:rain?CloudRain:clear?(night?MoonStar:Sun):partly?(night?CloudMoon:CloudSun):Cloud;
 const tone=!condition?"unknown":snow?"snow":rain?"rain":clear?(night?"night":"sun"):partly?(night?"night":"partly"):"cloud";
 return <Icon className="weather-art" data-tone={tone} strokeWidth={1.8} role="img" aria-label={condition??"예보 없음"}/>;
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
  <div className="weather-trend-plot" role="group" aria-label="시간별 기온 변화"><svg viewBox="0 0 300 64" preserveAspectRatio="none" aria-hidden="true">
   {segments.map((seg,i)=><polyline key={i} points={seg.join(" ")} fill="none" stroke="var(--weather-trend)" strokeWidth="1.7" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>)}
   {hours.map((h,i)=>h.temperature===null?null:<circle key={h.date+h.hour} cx={x(i)} cy={y(h.temperature)} r="2.2" fill="var(--weather-trend)"/>)}
  </svg>
  {hours.map((h,i)=><span className="weather-trend-label" key={h.date+h.hour} style={{left:(x(i)/3)+"%",top:((h.temperature===null?27:y(h.temperature)-9)/64*100)+"%"}}>{h.temperature===null?"—":h.temperature+"°"}</span>)}
  </div>
  <div className="weather-trend-hours" style={{gridTemplateColumns:"repeat("+n+", minmax(0,1fr))"}}>
   {hours.map(h=><div key={h.date+h.hour} className="weather-trend-hour" title={h.date+" "+h.hour+"시 · "+(h.condition??"예보 없음")}><span className="sr-only">{h.temperature===null?"기온 정보 없음":h.temperature+"도"}</span><WeatherArt condition={h.condition} hour={Number(h.hour)}/><b>{Number(h.hour)}시</b><small aria-label={h.precipitation===null?"강수확률 정보 없음":"강수확률 "+h.precipitation+"%"}>{h.precipitation===null?"—":h.precipitation+"%"}</small></div>)}
  </div>
 </div>;
}
export function SchoolWeatherDisplay({weather,air,source="기상청"}:{weather:SchoolWeather;air?:ReactNode;source?:string}){
 const currentHour=weather.forecastHour??weather.observedAt?.replace("어제 ","");
 return <>
  <div className="school-weather-visual">
   <div className="weather-current-main">
    <strong title={weather.observedAt?weather.observedAt+" 관측":"관측 기온 확인 불가"}>{weather.temperature===null?"—":weather.temperature+"°"}</strong>
    <div className="weather-current-details"><b title={weather.forecastHour?weather.forecastHour+" 예보":undefined}>{weather.condition??"날씨 확인 불가"}</b><div className="weather-high-low"><span title="최저 기온">최저 {weather.low===null?"—":weather.low+"°"}</span><span title="최고 기온">최고 {weather.high===null?"—":weather.high+"°"}</span></div></div>
    <WeatherArt condition={weather.condition} hour={currentHour?Number(currentHour.slice(0,2)):undefined}/>
   </div>
   <HourlyTrend hours={weather.hourly}/>
   {air}
  </div>
  <p className="public-data-source">{source}</p>
 </>;
}
