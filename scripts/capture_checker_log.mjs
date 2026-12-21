#!/usr/bin/env node
// Runs the official Open Agentic Web Stage 1 conformance checker (`check_site.mjs`)
// and `check_partner.mjs` against the deployed HTTPS origins and saves verbatim output
// with commit hash & timestamp to CHECKER_LOG.txt (never fabricating or concealing warnings).

import { writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const refRepo = resolve(root, "..", "agentic-web-ref");
const checkSite = resolve(refRepo, "conformance/check_site.mjs");
const checkPartner = resolve(refRepo, "skills/agentify-website/scripts/check_partner.mjs");

function runCapture(label, args) {
  console.log(`\n>>> Running: ${label}`);
  const res = spawnSync(process.execPath, ["--dns-result-order=ipv4first", ...args], {
    cwd: root,
    encoding: "utf8",
    timeout: 180000,
  });
  const combined = `${res.stdout || ""}${res.stderr ? `\n[STDERR]\n${res.stderr}` : ""}`.trim();
  console.log(`<<< Exit code: ${res.status}`);
  return { label, exitCode: res.status, output: combined };
}

const gitRev = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).stdout.trim();
const sections = [
  runCapture("Stage 1 Official Checker — Live HTTPS Origin A (https://fisherlab-bench.pages.dev/)", [checkSite, "https://fisherlab-bench.pages.dev/"]),
  runCapture("Stage 1 Official Checker — Live HTTPS Origin B (https://fisherlab-registry.pages.dev/)", [checkSite, "https://fisherlab-registry.pages.dev/"]),
  runCapture("Official Partner Check — Origin A -> Origin B", [checkPartner, "https://fisherlab-registry.pages.dev/protocol_registry", "--origin", "https://fisherlab-bench.pages.dev"]),
  runCapture("Official Partner Check — Origin B -> Origin A", [checkPartner, "https://fisherlab-bench.pages.dev/fisherlab_bench", "--origin", "https://fisherlab-registry.pages.dev"]),
];

const lines = [
  "================================================================================",
  "FisherLab — Official Open Agentic Web Stage 1 Checker Log (Verbatim)",
  `Generated UTC: ${new Date().toISOString()}`,
  `Git Commit:    ${gitRev}`,
  `Node Version:  ${process.version}`,
  "================================================================================",
  "",
];

for (const sec of sections) {
  lines.push(`--- ${sec.label} (exit code ${sec.exitCode}) ---`);
  lines.push(sec.output);
  lines.push("");
}

const outPath = resolve(root, "CHECKER_LOG.txt");
writeFileSync(outPath, lines.join("\n"), "utf8");
console.log(`\nSaved verbatim checker log to ${outPath}`);
