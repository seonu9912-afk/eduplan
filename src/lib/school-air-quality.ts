import "server-only";
import {unstable_cache} from "next/cache";
import {villageForecastGrid} from "./school-location";
import type {PublicDataResult,SchoolAirQuality} from "./school-public-data-model";
import type {Row} from "./models";
type Grid=NonNullable<ReturnType<typeof villageForecastGrid>>;
type Measurement={name:string;at:string;pm10:number|null;pm25:number|null};
type Station={name:string;grid:Grid;distance:number};
const regionNames:Record<string,string>={"서울특별시":"서울","서울":"서울","부산광역시":"부산","부산":"부산","대구광역시":"대구","대구":"대구","인천광역시":"인천","인천":"인천","광주광역시":"광주","광주":"광주","대전광역시":"대전","대전":"대전","울산광역시":"울산","울산":"울산","세종특별자치시":"세종","세종":"세종","경기도":"경기","경기":"경기","강원특별자치도":"강원","강원도":"강원","강원":"강원","충청북도":"충북","충북":"충북","충청남도":"충남","충남":"충남","전북특별자치도":"전북","전라북도":"전북","전북":"전북","전라남도":"전남","전남":"전남","경상북도":"경북","경북":"경북","경상남도":"경남","경남":"경남","제주특별자치도":"제주","제주도":"제주","제주":"제주"};
export function airRegion(address:string){const first=address.trim().split(/\s+/)[0];return Object.hasOwn(regionNames,first)?regionNames[first]:null;}
export function dustGrade(kind:"pm10"|"pm25",value:number|null){
 if(value===null||!Number.isFinite(value)||value<0)return "정보 없음";
 const thresholds=kind==="pm10"?[30,80,150]:[15,35,75];
 return value<=thresholds[0]?"좋음":value<=thresholds[1]?"보통":value<=thresholds[2]?"나쁨":"매우 나쁨";
}
const text=(v:unknown)=>typeof v==="string"?v.trim():"";
function number(v:unknown){if(typeof v!=="number"&&(typeof v!=="string"||!v.trim()))return null;const n=Number(v);return Number.isFinite(n)&&n>=0?n:null;}
class AirApiError extends Error {
 constructor(readonly reason:string,readonly retryable=false){super("대기질 API 응답 오류");}
}
const safeCode=(value:unknown)=>/^\d{1,4}$/.test(String(value))?String(value):"unknown";
function rowsOf(value:unknown){
 const data=value as {response?:{header?:{resultCode?:unknown};body?:{items?:unknown;totalCount?:unknown}};OpenAPI_ServiceResponse?:{cmmMsgHeader?:{returnReasonCode?:unknown}}};
 const root=data?.response;
 const code=safeCode(root?.header?.resultCode??data?.OpenAPI_ServiceResponse?.cmmMsgHeader?.returnReasonCode);
 if(code==="03"||code==="3")return {rows:[],total:0};
 if(code!=="00"&&code!=="0")throw new AirApiError("api-"+code,["01","02","04","05","1","2","4","5"].includes(code));
 const items=root?.body?.items;
 const list=Array.isArray(items)?items:items&&typeof items==="object"&&"item" in items?Array.isArray(items.item)?items.item:[items.item]:items==null||items===""?[]:null;
 if(!list)throw new AirApiError("invalid-items");
 const total=Number(root?.body?.totalCount??list.length);
 if(!Number.isSafeInteger(total)||total<list.length||total<0||(!list.length&&total>0))throw new AirApiError("invalid-total");
 const rows=list.filter((v):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v));
 if(rows.length!==list.length)throw new AirApiError("invalid-row");
 return {rows,total};
}
function timestamp(at:string){
 if(!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(at))return NaN;
 // AirKorea may report the final hour of a day as 24:00.
 return Date.parse(at.replace(" ","T")+":00+09:00");
}
export function recentMeasurements(rows:Record<string,unknown>[],now:Date):Measurement[]{
 const latest=new Map<string,Measurement>();
 for(const row of rows){
  const name=text(row.stationName),at=text(row.dataTime),time=timestamp(at);
  if(!name||!Number.isFinite(time)||now.getTime()-time>3*3600000||time-now.getTime()>5*60000)continue;
  const pm10=text(row.pm10Flag)?null:number(row.pm10Value),pm25=text(row.pm25Flag)?null:number(row.pm25Value);
  if(pm10===null&&pm25===null)continue;
  const old=latest.get(name);
  if(!old||timestamp(old.at)<time)latest.set(name,{name,at,pm10,pm25});
 }
 return [...latest.values()];
}
export function selectAirQuality(measurements:Measurement[],stations:Station[],region:string):SchoolAirQuality|null{
 // Only use a nearby urban station with current measurements. Grid distance is approximate (5km cells).
 const local=stations.filter(s=>s.distance<=3).sort((a,b)=>a.distance-b.distance||a.name.localeCompare(b.name,"ko")).map(s=>measurements.find(m=>m.name===s.name)).find(m=>m!==undefined&&m.pm10!==null&&m.pm25!==null);
 if(local)return {pm10:local.pm10,pm25:local.pm25,label:local.name+" 측정소",observedAt:local.at,scope:"station"};
 if(!measurements.length)return null;
 const latest=measurements.reduce((at,m)=>timestamp(m.at)>timestamp(at)?m.at:at,measurements[0].at);
 const same=measurements.filter(m=>m.at===latest);
 const average=(kind:"pm10"|"pm25")=>{const values=same.flatMap(m=>m[kind]===null?[]:[m[kind]!]);return values.length?Math.round(values.reduce((a,b)=>a+b,0)/values.length):null;};
 return {pm10:average("pm10"),pm25:average("pm25"),label:region+" 측정소 평균",observedAt:latest,scope:"region"};
}
const base="https://apis.data.go.kr/B552584/";
function normalizeKey(key:string){
 const clean=key.trim();
 try{return /%[0-9a-f]{2}/i.test(clean)?decodeURIComponent(clean):clean;}catch{return clean;}
}
async function readPage(path:string,params:Record<string,string>,key:string,page:number){
 const url=new URL(base+path);
 url.search=new URLSearchParams({serviceKey:normalizeKey(key),returnType:"json",pageNo:String(page),numOfRows:"100",...params}).toString();
 for(let attempt=0;attempt<2;attempt++){
  try{
   const response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(8000)});
   const raw=await response.text();
   let data:unknown;
   try{data=JSON.parse(raw);}catch{
    const code=raw.match(/<returnReasonCode>\s*(\d{1,4})\s*<\/returnReasonCode>/)?.[1];
    if(code)throw new AirApiError("api-"+code,["01","02","04","05"].includes(code));
    throw new AirApiError("http-"+response.status,response.status>=500);
   }
   if(!response.ok){
    // Prefer a structured gateway code; never log response text or a credential-bearing URL.
    try{rowsOf(data);}catch(error){if(error instanceof AirApiError&&error.reason.startsWith("api-")&&error.reason!=="api-unknown")throw error;}
    throw new AirApiError("http-"+response.status,response.status>=500);
   }
   return rowsOf(data);
  }catch(error){
   const failure=error instanceof AirApiError?error:new AirApiError("network-or-timeout",true);
   if(attempt===1||!failure.retryable)throw failure;
  }
 }
 throw new AirApiError("network-or-timeout");
}
async function read(path:string,params:Record<string,string>,key:string){
 const rows:Record<string,unknown>[]=[];
 for(let page=1;page<=10;page++){
  const result=await readPage(path,params,key,page);
  rows.push(...result.rows);
  if(rows.length>=result.total)return rows;
  if(!result.rows.length)throw new AirApiError("incomplete-pages");
 }
 throw new AirApiError("page-limit");
}
function reportAirFailure(stage:"regional"|"stations"|"station-measurements",error:unknown){
 console.warn("[school-air-quality]",stage,error instanceof AirApiError?error.reason:"unexpected");
}
const readRegional=unstable_cache(async(region:string)=>{
 const key=process.env.AIRKOREA_API_KEY;if(!key)throw Error("대기질 인증키 없음");
 return read("ArpltnInforInqireSvc/getCtprvnRltmMesureDnsty",{sidoName:region,ver:"1.0"},key);
},["school-air-regional-v2"],{revalidate:600});
const readStationMeasurements=unstable_cache(async(name:string)=>{
 const key=process.env.AIRKOREA_API_KEY;if(!key)throw Error("대기질 인증키 없음");
 const result=await readPage("ArpltnInforInqireSvc/getMsrstnAcctoRltmMesureDnsty",{stationName:name,dataTerm:"DAILY",ver:"1.0"},key,1);
 // Station-specific responses may omit stationName; the requested station is authoritative.
 const rows=result.rows.map(row=>({...row,stationName:name}));
 if(!rows.length)throw new AirApiError("station-empty");
 return rows;
},["school-air-station-measurements-v1"],{revalidate:600});
const readStationLocations=unstable_cache(async(region:string)=>{
 const key=process.env.AIRKOREA_STATION_API_KEY||process.env.AIRKOREA_API_KEY;
 if(!key)throw Error("측정소 인증키 없음");
  const rows=await read("MsrstnInfoInqireSvc/getMsrstnList",{addr:region},key);
  return rows.flatMap(row=>{
   const name=text(row.stationName),address=text(row.addr);
   // dmX is latitude, dmY is longitude in the station-list response.
   const lat=number(row.dmX),lon=number(row.dmY);
   const grid=lat===null||lon===null?null:villageForecastGrid(lat,lon);
   return name&&airRegion(address)===region&&text(row.mangName)==="도시대기"&&grid?[{name,grid}]:[];
  });
},["school-air-stations-v3"],{revalidate:3600});
export async function getSchoolAirQuality(school?:Row<"schools">|null,now=new Date()):Promise<PublicDataResult<SchoolAirQuality>>{
 // Never infer a region from NEIS address when a manually selected weather location may differ.
 const address=school?.weather_location_address;
 const region=address?airRegion(address):null;
 if(!region||school?.weather_nx==null||school.weather_ny==null)return {status:"unlinked"};
 if(!process.env.AIRKOREA_API_KEY)return {status:"unconfigured"};
 const [regional,locations]=await Promise.all([
  readRegional(region).then(rows=>({ok:true as const,rows})).catch(error=>{reportAirFailure("regional",error);return {ok:false as const,rows:[]};}),
  readStationLocations(region).catch(error=>{reportAirFailure("stations",error);return [];}),
 ]);
 const stations=locations.map(s=>({...s,distance:Math.hypot(s.grid.weather_nx-school.weather_nx!,s.grid.weather_ny-school.weather_ny!)}));
 const value=selectAirQuality(recentMeasurements(regional.rows,now),stations,region);
 if(value&&value.pm10!==null&&value.pm25!==null)return {status:"available",value};
 // A second endpoint can recover a failed regional request or incomplete readings.
 // Limit requests to the two closest verified urban stations; never substitute a distant station.
 const nearby=stations.filter(s=>s.distance<=3).sort((a,b)=>a.distance-b.distance||a.name.localeCompare(b.name,"ko")).slice(0,2);
 const alternatives=await Promise.all(nearby.map(async station=>{
  try{
   const measurement=recentMeasurements(await readStationMeasurements(station.name),now)[0];
   return measurement?{pm10:measurement.pm10,pm25:measurement.pm25,label:station.name+" 측정소",observedAt:measurement.at,scope:"station" as const}:null;
  }catch(error){reportAirFailure("station-measurements",error);return null;}
 }));
 const fallback=alternatives.find(v=>v&&v.pm10!==null&&v.pm25!==null)??value??alternatives.find(v=>v!==null);
 return fallback?{status:"available",value:fallback}:{status:regional.ok?"missing":"error"};
}
