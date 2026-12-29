import {z} from "zod";
import type {AssessmentItem,TeachingDocument} from "./teaching";
export const assessmentScorePolicySchema=z.object({
 basic_mode:z.enum(["undecided","none","fixed","rule"]),
 basic_points:z.number().finite().min(0).max(10000).nullable(),
 basic_note:z.string().max(3000),
 absence_note:z.string().max(3000),
 non_submission_note:z.string().max(3000),
}).strict();
export type AssessmentScorePolicy=z.infer<typeof assessmentScorePolicySchema>;
export const emptyScorePolicy=():AssessmentScorePolicy=>({basic_mode:"undecided",basic_points:null,basic_note:"",absence_note:"",non_submission_note:""});
export function basicScoreLabel(policy:AssessmentScorePolicy|undefined):string{
 if(!policy||policy.basic_mode==="undecided")return "미설정";
 if(policy.basic_mode==="none")return "별도 기본점수 없음";
 if(policy.basic_mode==="rule")return "별도 산정 기준 적용";
 return policy.basic_points===null?"고정 기본점수 미입력":policy.basic_points+"점";
}
export function scorePolicyIssues(item:Pick<AssessmentItem,"score_policy"|"points">,weighted:boolean):string[]{
 if(!weighted||!item.score_policy)return [];
 const p=item.score_policy;
 if(p.basic_mode==="fixed"&&(p.basic_points===null||item.points===null||p.basic_points>item.points))return ["기본점수는 영역 총배점 이내로 명시하세요."];
 if(p.basic_mode==="rule"&&!p.basic_note.trim())return ["기본점수 산정 기준을 작성하세요."];
 return [];
}
export function basicScoreRuleWarnings(evaluation:Pick<TeachingDocument["evaluations"][number],"mode"|"items">,policy:"unspecified"|"allowed"|"required"|"prohibited"):string[]{
 if(evaluation.mode!=="weighted"||policy==="unspecified"||policy==="allowed")return [];
 return evaluation.items.filter(a=>a.type==="수행평가").flatMap(a=>{
  const p=a.score_policy;const name=a.name||"이름 없는 수행평가";
  if(policy==="required"&&(!p||p.basic_mode==="undecided"||p.basic_mode==="none"||scorePolicyIssues(a,true).length))return [name+": 학교 기본점수 부여 기준의 적용 여부를 확인하세요."];
  if(policy==="prohibited"&&p&&(p.basic_mode==="rule"||p.basic_mode==="fixed"&&(p.basic_points??0)>0))return [name+": 학교 기본점수 부여 금지 기준과의 관계를 확인하세요."];
  return [];
 });
}
