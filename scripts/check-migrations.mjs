import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../supabase/", import.meta.url);
const history = JSON.parse(readFileSync(new URL("migration-history.json", root), "utf8"));
const dir = new URL("migrations/", root);
const failures = [];
const files = readdirSync(dir).filter((name) => name.endsWith(".sql")).sort();
const versionOf = (name) => name.match(/^(\d{14})_[a-z0-9_]+\.sql$/)?.[1];
const versions = files.map(versionOf);
if (versions.some((version) => !version)) failures.push("Invalid migration filename.");
if (new Set(versions).size !== versions.length) failures.push("Duplicate migration version.");
const baseline = history.migrations;
if (new Set(baseline.map((row) => row.version)).size !== baseline.length) failures.push("Duplicate baseline version.");
const known = new Set(baseline.map((row) => row.file));
const last = baseline.map((row) => row.version).sort().at(-1);
for (const row of baseline) {
  if (!files.includes(row.file)) {
    failures.push("Missing historical migration: " + row.file);
    continue;
  }
  const bytes = readFileSync(new URL(row.file, dir));
  const hash = createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
  if (hash !== row.gitBlobSha) failures.push("Historical SQL changed: " + row.file);
}
const pending = files.filter((file) => !known.has(file));
for (const file of pending) if (!versionOf(file) || versionOf(file) <= last) failures.push("Unrecorded historical migration: " + file);
const args = process.argv.slice(2);
if (args.length) {
  if (args.length !== 2 || args[0] !== "--remote") {
    failures.push("Usage: node scripts/check-migrations.mjs [--remote migration-list.json]");
  } else {
    const data = JSON.parse(readFileSync(args[1], "utf8"));
    const remote = Array.isArray(data) ? data : data.migrations;
    if (!Array.isArray(remote)) throw Error("Expected migration metadata array.");
    const remoteVersions = new Map(remote.map((row) => [row.version, row]));
    if (remoteVersions.size !== remote.length) failures.push("Duplicate remote migration version.");
    for (const row of baseline) {
      const record = remoteVersions.get(row.version);
      if (!record || record.name !== row.name) failures.push("Remote history mismatch: " + row.file);
      if (record?.hashes && !record.hashes.some((hash) => row.recordedStatementHashes.includes(hash))) failures.push("Remote SQL hash mismatch: " + row.file);
    }
    for (const record of remote) if (!baseline.some((row) => row.version === record.version)) failures.push("Remote version not in audited baseline: " + record.version);
    if (pending.length) failures.push("Pending migrations require a reviewed release plan and refreshed baseline; no automatic DB write.");
  }
}
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
} else {
  console.log("Migration history OK: " + baseline.length + " preserved, " + pending.length + " new local migration(s).");
}
