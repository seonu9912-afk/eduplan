import type {RubricElement} from "./teaching";
const valid=(n:number|null|undefined):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=10000;
const round=(n:number)=>Number(n.toFixed(6));
const close=(a:number,b:number)=>Math.abs(a-b)<=0.000001;
export function minimumLevelTotal(value: readonly RubricElement[]): number | null {
  let sum = 0;
  for (const r of value) {
    const scores = r.levels.map(level => level.points);
    if (!scores.length || !scores.every(valid)) return null;
    sum += Math.min(...scores);
  }
  return value.length ? round(sum) : null;
}

export function rubricSummary(value:readonly RubricElement[],expected:number|null|undefined,weighted:boolean){
 const total=weighted?round(value.reduce((n,r)=>n+(valid(r.points)?r.points:0),0)):null;
 const missing=weighted?value.filter(r=>r.points===null).length:0;
 const invalid=weighted?value.filter(r=>r.points!==null&&!valid(r.points)).length:0;
 const state:"descriptive"|"empty"|"invalid"|"incomplete"|"unconfigured"|"complete"|"over"|"under"=!weighted?"descriptive":!value.length?"empty":invalid?"invalid":missing?"incomplete":!valid(expected)?"unconfigured":close(total!,expected)?"complete":total!>expected?"over":"under";
 const rows=value.map(r=>{
  const scores=r.levels.map(l=>l.points);
  const complete=weighted&&scores.length>0&&scores.every(valid);
  const max=complete?Math.max(...scores as number[]):null;
  const min=complete?Math.min(...scores as number[]):null;
  return {id:r.id,missingLevels:r.levels.filter(l=>!l.label.trim()||!l.description.trim()).length,missingScores:weighted?scores.filter(x=>x===null).length:0,invalidScores:weighted?scores.filter(x=>x!==null&&(!valid(x)||valid(r.points)&&x>r.points)).length:0,maxMismatch:weighted&&max!==null&&valid(r.points)&&!close(max,r.points),max,min};
 });
 return {total,missing,invalid,state,rows};
}
export function rubricTemplateTargets(value:readonly RubricElement[],sourceId:string,withPoints:boolean,weighted:boolean){
 const source=value.find(r=>r.id===sourceId);
 if(!source||!source.levels.length||source.levels.length>50||source.levels.some(l=>!l.label.trim())||new Set(source.levels.map(l=>l.label.trim())).size!==source.levels.length)return [];
 if(withPoints&&(!weighted||!valid(source.points)||source.levels.some(l=>!valid(l.points)||l.points>source.points!)))return [];
 return value.filter(r=>r.id!==sourceId&&r.levels.length===0&&(!withPoints||valid(r.points)&&close(r.points,source.points!)));
}
/** Copy only structure into completely empty level lists; never copy another
 * element's judgment text, never overwrite existing levels or element scores. */
export function applyRubricLevelTemplate(value:RubricElement[],sourceId:string,targetIds:readonly string[],withPoints:boolean,weighted:boolean,makeId=()=>crypto.randomUUID()):RubricElement[]{
 const source=value.find(r=>r.id===sourceId);
 const eligible=new Set(rubricTemplateTargets(value,sourceId,withPoints,weighted).map(r=>r.id));
 if(!source||!targetIds.some(id=>eligible.has(id)))return value;
 return value.map(r=>eligible.has(r.id)&&targetIds.includes(r.id)?{...r,levels:source.levels.map(l=>({id:makeId(),label:l.label,description:"",points:withPoints?l.points:null}))}:r);
}

export const maxRubricLevels = 50;
type Levels = RubricElement["levels"];
type ScorePlan = { scores: number[]; points: number } | { error: string };

// Score order is the order of the teacher's judgments, not a sort key.
export function planRubricScores(input: string, points: number | null, existingCount: number): ScorePlan {
  if (!input.trim()) return { error: "수준별 점수를 입력하세요." };
  const tokens = input.trim().split(/\s*[,/·]\s*|\s+/);
  if (tokens.length > maxRubricLevels) return { error: "한 요소에 최대 50개 수준까지 입력할 수 있습니다." };
  if (tokens.some(token => !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(token) || !valid(Number(token)))) {
    return { error: "각 점수에 0부터 10,000까지의 숫자를 입력하세요. 빈 칸이나 구분 기호를 확인하세요." };
  }
  if (tokens.length < existingCount) {
    return { error: `기존 판단 기준 ${existingCount}개를 유지합니다. 수준을 줄이려면 채점표에서 먼저 병합하거나 삭제하세요.` };
  }
  const scores = tokens.map(Number);
  const highest = Math.max(...scores);
  if (points !== null && !valid(points)) return { error: "요소 배점은 0부터 10,000까지 입력하세요." };
  if (points !== null && highest > points) return { error: `최고점 ${highest}점이 요소 배점 ${points}점을 초과합니다.` };
  return { scores, points: points ?? highest };
}

export function spacedRubricScores(points: number | null, count: number, interval: number): ScorePlan {
  if (!valid(points)) return { error: "먼저 요소 배점을 입력하세요." };
  if (!Number.isInteger(count) || count < 2 || count > maxRubricLevels) {
    return { error: "수준 수는 2부터 50까지의 정수로 입력하세요." };
  }
  if (!valid(interval) || interval <= 0) return { error: "점수 간격은 0보다 커야 합니다." };
  if (round(points) !== points || round(interval) !== interval) {
    return { error: "자동 계산은 소수 여섯째 자리까지 지원합니다. 세부 배점에 직접 입력하세요." };
  }
  // Integer arithmetic keeps e.g. 0.3 - 3 × 0.1 exactly zero.
  const scale = 1_000_000;
  const start = Math.round(points * scale);
  const step = Math.round(interval * scale);
  if (start < (count - 1) * step) return { error: "최하점이 음수입니다. 수준 수나 간격을 줄이세요." };
  return { scores: Array.from({length: count}, (_, i) => (start - i * step) / scale), points };
}

export function scoreLevels(levels: Levels, scores: number[], makeId = () => crypto.randomUUID()): Levels {
  if (scores.length < levels.length || scores.length > maxRubricLevels || !scores.every(valid)) return levels;
  return scores.map((points, i) => levels[i]
    ? { ...levels[i], points }
    : { id: makeId(), label: `수준 ${i + 1}`, description: "", points });
}

export function mergeRubricLevels(levels: Levels, index: number): Levels | null {
  const first = levels[index], second = levels[index + 1];
  if (!first || !second) return null;
  const combine = (a: string, b: string, separator: string) =>
    a === b ? a : [a, b].filter(Boolean).join(separator);
  const label = combine(first.label, second.label, " / ");
  const description = combine(first.description, second.description, "\n");
  if (label.length > 100 || description.length > 3000) return null;
  const merged = { ...first, label, description, points: first.points ?? second.points };
  return [...levels.slice(0, index), merged, ...levels.slice(index + 2)];
}
