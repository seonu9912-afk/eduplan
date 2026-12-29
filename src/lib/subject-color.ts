const palette = ["blue","green","purple","amber","rose","teal","indigo","slate"] as const;
export type SubjectColor = typeof palette[number];
/** Display only. Unknown/local subjects use a stable name-derived palette, not a grade. */
export function subjectColor(subject: string):SubjectColor {
 const name=subject.trim().replace(/\s+/g,"");
 const rules:readonly [RegExp,SubjectColor][]=[
   [/^(국어|문학|독서|화법|작문|언어와매체)/,"blue"],
   [/^(수학|대수|기하|미적분|확률과통계)/,"green"],
   [/^(영어|영문|영어회화)/,"purple"],
   [/^(과학|물리|화학|생명과학|지구과학)/,"amber"],
   [/^(사회|역사|한국사|세계사|지리|도덕|윤리|정치|경제)/,"rose"],
   [/^(체육|운동|스포츠)/,"teal"],
   [/^(음악|미술|예술)/,"indigo"],
   [/^(기술|가정|정보|한문|진로)/,"slate"],
 ];
 for(const [pattern,color] of rules)if(pattern.test(name))return color;
 let hash=0;for(const char of name)hash=(Math.imul(hash,31)+char.charCodeAt(0))>>>0;
 return palette[hash%palette.length];
}
