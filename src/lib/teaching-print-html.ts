import {reportCellCss,reportCellText} from "./teaching-report-table";
import type { TeachingReport, ReportBlock } from "./teaching-report";

// Print the exact prepared report, never the surrounding app or live drafts.
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]!);

function blockHtml(block: ReportBlock): string {
  if (block.kind !== "table") {
    const tag = block.kind === "heading" ? "h2" : "p";
    return "<" + tag + ">" + escapeHtml(block.text) + "</" + tag + ">";
  }
  const widths = block.headers.map((_, i) => {
    const width = block.widths[i];
    return Number.isFinite(width) && width > 0 ? width : 1;
  });
  const total = widths.reduce((sum, width) => sum + width, 0);
  const cols = widths.map(width => '<col style="width:' + (width / total * 100) + '%">').join("");
  const headers = block.headers.map(header => '<th scope="col">' + escapeHtml(header) + "</th>").join("");
  const groups=block.layout?.groups.length?"<tr>"+block.layout.groups.map(group=>'<th scope="colgroup" colspan="'+group.span+'">'+escapeHtml(group.label)+"</th>").join("")+"</tr>":"";
  const rows = block.rows.map((row,r) => "<tr>" + row.map((cell,c) => {
    const format=block.layout?.cells[r]?.[c];
    if(format?.covered)return "";
    const safe=Object.entries(reportCellCss(format)).map(([k,v])=>k.replace(/[A-Z]/g,ch=>"-"+ch.toLowerCase())+":"+v).join(";");
    return "<td"+(format?.span?' rowspan="'+format.span+'"':"")+(format?.colSpan?' colspan="'+format.colSpan+'"':"")+(safe?' style="'+escapeHtml(safe)+'"':"")+">"+escapeHtml(reportCellText(cell,format?.style))+"</td>";
  }).join("") + "</tr>").join("");
  return "<table><colgroup>" + cols + "</colgroup><thead>" + groups + "<tr>" + headers + "</tr></thead><tbody>" + rows + "</tbody></table>";
}

const printCss = `
@page { size: A4 portrait; margin: 12mm; }
@page portraitSheet { size: A4 portrait; margin: 12mm; }
@page landscapeSheet { size: A4 landscape; margin: 12mm; }
* { box-sizing: border-box; }
html { color-scheme: light; }
body { color: #171717; background: #fff; margin: 0; font: 10pt/1.5 "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", sans-serif; }
.portrait { page: portraitSheet; }
.landscape { page: landscapeSheet; }
h1 { font-size: 16pt; line-height: 1.35; margin: 0 0 12pt; white-space: pre-wrap; overflow-wrap: anywhere; break-after: avoid; }
h2 { font-size: 12pt; margin: 12pt 0 6pt; white-space: pre-wrap; overflow-wrap: anywhere; break-after: avoid; }
p { margin: 5pt 0; white-space: pre-wrap; overflow-wrap: anywhere; orphans: 2; widows: 2; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; margin: 6pt 0 10pt; }
thead { display: table-header-group; }
tr { break-inside: avoid; page-break-inside: avoid; }
th, td { border: .6pt solid #777; padding: 4pt; vertical-align: top; text-align: left; white-space: pre-wrap; overflow-wrap: anywhere; }
th { font-weight: 700; background: #eee; print-color-adjust: exact; }
.toolbar { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; padding: 12px; border-bottom: 1px solid #ccc; background: white; position: sticky; top: 0; }
button { font: inherit; padding: 8px 12px; cursor: pointer; }
@media screen {
  body { background: #ececec; }
  main { padding: 12px; }
  .sheet { background: #fff; margin: 0 auto 16px; padding: 12mm; box-shadow: 0 1px 5px #bbb; }
  .portrait { max-width: 210mm; }
  .landscape { max-width: 297mm; }
  .toolbar { z-index: 1; }
}
@media print {
  .toolbar { display: none !important; }
  .sheet + .sheet { break-before: page; page-break-before: always; }
}
`;

// All authored strings are HTML text, not markup. Page names and CSS are fixed.
// No external resources are necessary for a local browser print/PDF.
export function teachingPrintHtml(report: TeachingReport): string {
  const sections = report.sections.map(section =>
    '<section class="sheet ' + (section.orientation === "landscape" ? "landscape" : "portrait") + '"><h1>' +
    escapeHtml(section.title) + "</h1>" + section.blocks.map(blockHtml).join("") + "</section>"
  ).join("");
  return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>' +
    escapeHtml(report.title) + "</title><style>" + printCss + '</style></head><body><div class="toolbar"><button type="button" id="print-report">인쇄 / PDF 저장</button><span>인쇄 대화상자에서 PDF로 저장할 수 있습니다. 용지 방향 및 페이지 나눔을 확인하세요.</span></div><main>' + sections + "</main></body></html>";
}
