import ts from "typescript";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const cwd = process.cwd();
const relative = (file) => path.relative(cwd, file).split(path.sep).join("/");
const excluded = new Set(["node_modules", ".git", ".next", "dist", "coverage", ".vercel", "test-results", "playwright-report", ".artifacts"]);
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (excluded.has(entry.name) || entry.isSymbolicLink()) return [];
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}
const all = walk(cwd).filter((file) => /\.(?:[cm]?[jt]sx?|css)$/.test(file) && !file.endsWith(".d.ts"));
const paths = new Set(all.map(relative));
const source = [...paths].filter((file) => file.startsWith("src/"));
const options = ts.convertCompilerOptionsFromJson({ allowJs: true, moduleResolution: "bundler", module: "esnext", paths: { "@/*": ["./src/*"] } }, cwd).options;
const graph = new Map();
const unresolved = [];
const dynamic = [];
const rawRefs = new Map();
const reportUI = process.argv.includes("--ui");
const tagUsage = new Map();
for (const full of all) {
  const file = relative(full);
  const content = readFileSync(full, "utf8");
  const imports = new Set();
  const record = (specifier) => {
    if (!specifier.startsWith(".") && !specifier.startsWith("@/")) return;
    const resolved = ts.resolveModuleName(specifier, full, options, ts.sys).resolvedModule?.resolvedFileName;
    const root = specifier.startsWith("@/") ? path.join(cwd, "src", specifier.slice(2)) : path.resolve(path.dirname(full), specifier);
    const candidates = [resolved, root, ...[".ts",".tsx",".js",".jsx",".mjs",".cjs",".css"].map((ext) => root + ext), ...["index.ts","index.tsx","index.js","index.jsx"].map((name) => path.join(root,name))].filter(Boolean);
    const dest = candidates.map(relative).find((item) => paths.has(item));
    if (dest) imports.add(dest);
    else if (!/\.(?:json|svg|png|woff2?|ico|wasm|sql|html|hwpx)$/.test(specifier)) unresolved.push(file + " -> " + specifier);
  };
  if (file.endsWith(".css")) {
    for (const m of content.matchAll(/@import\s+(?:url\(\s*)?["']([^"']+)["']/g)) record(m[1]);
  } else {
    const ast = ts.createSourceFile(full, content, ts.ScriptTarget.Latest, true);
    // Count JSX call sites, not React instances or generated DOM nodes.
    const countTags = reportUI && file.startsWith("src/") && file.endsWith(".tsx");
    function visit(node) {
      if (countTags && (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node))) {
        const tag = node.tagName.getText(ast);
        if (!tagUsage.has(tag)) tagUsage.set(tag, new Map());
        const counts = tagUsage.get(tag);
        counts.set(file, (counts.get(file) ?? 0) + 1);
      }
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) record(node.moduleSpecifier.text);
      if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteralLike(node.argument.literal)) record(node.argument.literal.text);
      if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
        const arg = node.arguments[0];
        if (arg && ts.isStringLiteralLike(arg)) record(arg.text);
        else dynamic.push(file + ":" + (ast.getLineAndCharacterOfPosition(node.getStart()).line + 1));
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }
  graph.set(file, imports);
  // Conservative additional check for path/name references in scripts, CSS or string-driven loaders.
  rawRefs.set(file, content);
}
const route = /^src\/app\/(?:.*\/)?(?:page|layout|route|loading|error|global-error|not-found|template|default|manifest|robots|sitemap|icon|apple-icon|opengraph-image|twitter-image)\.[cm]?[jt]sx?$/;
const productionRoots = source.filter((file) => (route.test(file) && !file.startsWith("src/app/recovery-preview/")) || /^src\/(?:proxy|middleware|instrumentation|instrumentation-client|service-worker)\.[cm]?[jt]sx?$/.test(file));
const previewRoots = source.filter((file) => route.test(file) && file.startsWith("src/app/recovery-preview/"));
const toolingRoots = [...paths].filter((file) => /^(?:tests\/|scripts\/|supabase\/functions\/|legacy\/workspace\/)|^[^/]+\.(?:[cm]?[jt]sx?)$/.test(file));
function reachable(roots) {
  const seen = new Set();
  const queue = [...roots];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const dest of graph.get(file) ?? []) queue.push(dest);
  }
  return seen;
}
const prod = reachable(productionRoots), preview = reachable(previewRoots), tooling = reachable(toolingRoots);
const incoming = new Map();
for (const [file, edges] of graph) for (const dest of edges) {
  if (!incoming.has(dest)) incoming.set(dest, []);
  incoming.get(dest).push(file);
}
const sections = { production: [], previewOnly: [], toolingOnly: [], unreachable: [] };
for (const file of source.sort()) {
  const group = prod.has(file) ? "production" : preview.has(file) ? "previewOnly" : tooling.has(file) ? "toolingOnly" : "unreachable";
  sections[group].push(file);
}
console.log("SOURCE AUDIT " + JSON.stringify({ scanned: all.length, source: source.length, roots: { production: productionRoots.length, preview: previewRoots.length, tooling: toolingRoots.length }, counts: Object.fromEntries(Object.entries(sections).map(([k,v])=>[k,v.length])) }));
for (const group of process.argv.includes("--summary") ? ["unreachable"] : ["previewOnly","toolingOnly","unreachable"]) {
  for (const file of sections[group]) {
    const stem = path.basename(file).replace(/\.[^.]+$/, "");
    const refs = [...rawRefs].filter(([other, content]) => other !== file && content.includes(stem)).map(([other]) => other).filter((other) => !(incoming.get(file) ?? []).includes(other));
    console.log("SOURCE " + JSON.stringify({ group, file, bytes: statSync(path.join(cwd,file)).size, incoming: incoming.get(file) ?? [], textReferences: refs.slice(0, 8), textReferenceCount: refs.length }));
  }
}
console.log("SOURCE AUDIT caveats " + JSON.stringify({ unresolved: [...new Set(unresolved)], dynamic: [...new Set(dynamic)] }));

if (reportUI) {
  const summary = process.argv.includes("--summary");
  for (const tag of [...tagUsage.keys()].sort()) {
    const entries = [...tagUsage.get(tag)].filter(([file]) => prod.has(file));
    if (!entries.length) continue;
    console.log("UI " + JSON.stringify({
      tag, files: entries.length, sites: entries.reduce((sum, [, count]) => sum + count, 0),
      ...(!summary && { byFile: Object.fromEntries(entries) }),
    }));
  }
}
