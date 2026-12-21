#!/usr/bin/env node
// Syncs packages/doe-repair-core/src into both static sites and mirrors open-source package files,
// fixtures, license, and evaluation docs into sites/fisherlab-bench/code/files/ so judges can inspect
// everything publicly over HTTPS without requiring a GitHub login.

import { cpSync, copyFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = resolve(root, "packages/doe-repair-core/src");

const targets = [
  resolve(root, "sites/fisherlab-bench/js/core"),
  resolve(root, "sites/protocol-registry/js/core"),
];

for (const target of targets) {
  mkdirSync(target, { recursive: true });
  cpSync(src, target, { recursive: true, force: true });
  console.log(`Synced doe-repair-core -> ${target}`);
}

// Mirror public source artifacts, license, and evaluation harness to /code/files/
const codeFilesDir = resolve(root, "sites/fisherlab-bench/code/files");
mkdirSync(codeFilesDir, { recursive: true });
const publicCopies = [
  ["LICENSE", "LICENSE.txt"],
  ["EVALUATION.md", "EVALUATION.md"],
  ["PILOT_PROTOCOL.md", "PILOT_PROTOCOL.md"],
  ["JUDGE_HANDOFF.md", "JUDGE_HANDOFF.md"],
  ["CHECKER_EVIDENCE.md", "CHECKER_EVIDENCE.md"],
  ["packages/doe-repair-core/package.json", "package.json"],
  ["packages/doe-repair-core/README.md", "README.md"],
  ["packages/doe-repair-core/bin/doe-repair.mjs", "doe-repair.mjs"],
  ["packages/doe-repair-core/test/core.test.mjs", "core.test.mjs"],
  ["scripts/eval_benchmarks.mjs", "eval_benchmarks.mjs"],
];

for (const [fromRel, toName] of publicCopies) {
  const fromPath = resolve(root, fromRel);
  if (existsSync(fromPath)) {
    copyFileSync(fromPath, resolve(codeFilesDir, toName));
  }
}
console.log(`Synced public code/evidence artifacts -> ${codeFilesDir}`);
