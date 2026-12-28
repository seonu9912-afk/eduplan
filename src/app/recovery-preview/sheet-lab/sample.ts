import { fixedSheet } from "@/lib/dynamic-table";

// Fictional short descriptions for testing search, not the official curriculum.
const standards = [
  "9국05-03 · 말하는 이에 따른 작품 해석", "9국05-02 · 시의 표현과 효과",
  "9국05-04 · 작품의 배경과 인물", "9국05-05 · 다양한 관점으로 감상하기",
  "9국02-01 · 글의 내용 예측하기", "9국02-02 · 글의 구조와 요약",
  "9국03-01 · 경험을 담은 글쓰기", "9국03-03 · 근거를 갖추어 쓰기",
];
const methods = ["짝 토의", "모둠 활동", "개별 탐구", "작품 감상", "발표"];
const teachers = ["김하늘", "이서진", "박지우"];
const statuses = ["준비", "진행 중", "완료"];
const plan: [string, string, number, number, string][] = [
  ["시의 목소리", "시에서 말하는 이 찾기", 0, 3, "관찰 기록"],
  ["시의 목소리", "화자를 바꾸어 시 읽기", 0, 0, "학습지"],
  ["시의 목소리", "비유가 만드는 장면", 1, 2, "감상 노트"],
  ["시의 목소리", "내가 고른 시 소개하기", 1, 4, "동료 평가"],
  ["소설의 시선", "인물의 선택 짚어 보기", 2, 1, "질문 카드"],
  ["소설의 시선", "서술자를 바꾸어 다시 쓰기", 0, 2, "초고"],
  ["소설의 시선", "결말을 다르게 해석하기", 3, 0, "토의 기록"],
  ["소설의 시선", "작품 비교 발표하기", 3, 4, "발표 평가"],
  ["질문하며 읽기", "제목에서 질문 만들기", 4, 1, "질문 카드"],
  ["질문하며 읽기", "중심 생각을 한 문장으로", 5, 2, "요약문"],
  ["나의 이야기", "기억에 남은 순간 쓰기", 6, 2, "초고"],
  ["나의 이야기", "서로의 글 읽고 고쳐 쓰기", 7, 0, "자기 평가"],
];

export function sampleTable() {
  const select = (choices: string[], multiple = true) => ({
    type: "select", options: { choices, multiple, allowCustom: true },
  });
  return fixedSheet([
    { id: "week", name: "주차", type: "number", width: 62 },
    { id: "date", name: "수업일", type: "date", width: 116 },
    { id: "unit", name: "단원", width: 135 },
    { id: "topic", name: "학습 주제", width: 212 },
    { id: "standard", name: "성취기준", width: 292, ...select(standards) },
    { id: "method", name: "수업 방법", width: 126, ...select(methods) },
    { id: "assessment", name: "평가", width: 112 },
    { id: "teacher", name: "담당자", width: 122, ...select(teachers) },
    { id: "status", name: "진행 상태", width: 112, ...select(statuses, false) },
  ], plan.map(([unit, topic, standard, method, assessment], i) => ({
    id: "sample-" + i,
    cells: {
      week: i + 1, date: new Date(Date.UTC(2026, 2, 4 + 7 * i)).toISOString().slice(0, 10),
      unit, topic, standard: [standards[standard]], method: [methods[method]], assessment,
      teacher: [teachers[Math.floor(i / 2) % 3]], status: [statuses[i < 3 ? 2 : i < 5 ? 1 : 0]],
    },
  })));
}
