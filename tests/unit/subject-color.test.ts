import { expect,it } from "vitest";
import { subjectColor } from "../../src/lib/subject-color";
it("assigns a stable subject color independent of grade",()=>{
 expect(subjectColor("국어")).toBe("blue");
 expect(subjectColor("수학")).toBe("green");
 expect(subjectColor("영어")).toBe("purple");
 expect(subjectColor("창의 목공")).toBe(subjectColor("창의목공"));
 expect(subjectColor("과학")).not.toBe(subjectColor("국어"));
});
