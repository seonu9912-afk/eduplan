import { describe, expect, it } from "vitest";
import { teachingPrintHtml } from "../../src/lib/teaching-print-html";
import type { TeachingReport } from "../../src/lib/teaching-report";

describe("school compilation browser printing", () => {
  const report: TeachingReport = {
    title: "학교 취합본",
    sections: [
      { title: "부분 취합본", orientation: "portrait", blocks: [
        { kind: "text", text: "누락 1건\n확인 필요" },
        { kind: "heading", text: "포함 문서" },
        { kind: "table", headers: ["교과", "학급"], widths: [3, 1], rows: [["국어", "2-1"]] },
      ] },
      { title: "교수학습계획", orientation: "landscape", blocks: [] },
    ],
  };
  it("preserves all sections, ordering, orientations, table headers and widths", () => {
    const html = teachingPrintHtml(report);
    expect(html).toContain('class="sheet portrait"');
    expect(html).toContain('class="sheet landscape"');
    expect(html.indexOf("부분 취합본")).toBeLessThan(html.indexOf("교수학습계획"));
    expect(html).toContain("누락 1건\n확인 필요");
    expect(html).toContain('<th scope="col">교과</th>');
    expect(html).toContain('<td>국어</td><td>2-1</td>');
    expect(html).toContain('width:75%');
    expect(html).toContain('@page landscapeSheet');
    expect(html).toContain('table-header-group');
  });
  it("escapes authored title, headings, headers and cells including script-like text", () => {
    const hostile = '</title><script>alert("x")</script><img src=x onerror=alert(1)>&';
    const html = teachingPrintHtml({title:hostile,sections:[{title:hostile,orientation:"portrait",blocks:[
      {kind:"heading",text:hostile},{kind:"text",text:hostile},
      {kind:"table",headers:[hostile],widths:[0],rows:[[hostile]]},
    ]}]});
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;/title&gt;&lt;script&gt;");
    expect(html).toContain("&quot;x&quot;");
    expect(html).toContain("&amp;");
    expect(html).toContain("width:100%");
  });
});
