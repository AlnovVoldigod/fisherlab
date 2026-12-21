#!/usr/bin/env node
// Packages a self-contained zero-dependency repro archive at sites/fisherlab-bench/code/files/fisherlab-repro-kit.zip
// and verifies it by extracting into a temporary directory and running both `node --test` and `node scripts/eval_benchmarks.mjs`.

import { cpSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outZip = resolve(root, "sites/fisherlab-bench/code/files/fisherlab-repro-kit.zip");

const stage = mkdtempSync(join(tmpdir(), "fisherlab-repro-stage-"));
const verify = mkdtempSync(join(tmpdir(), "fisherlab-repro-verify-"));

const copyDir = (rel) => {
  const from = resolve(root, rel);
  const to = resolve(stage, rel);
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true, force: true });
};

const copyOne = (rel) => {
  const from = resolve(root, rel);
  if (!existsSync(from)) return;
  const to = resolve(stage, rel);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
};

try {
  // Core library + CLI + unit tests
  copyDir("packages/doe-repair-core");
  // Site stores, presets, core mirrors, bridges, and tests needed by unit tests & eval_benchmarks.mjs
  copyDir("sites/fisherlab-bench/js");
  copyDir("sites/fisherlab-bench/tests");
  copyOne("sites/fisherlab-bench/bridge/bridge-actions.js");
  copyDir("sites/protocol-registry/js");
  copyDir("sites/protocol-registry/tests");
  copyOne("sites/protocol-registry/bridge/bridge-actions.js");
  // Harness, license, public docs, and scoped checker summary (never raw runner logs).
  copyOne("scripts/eval_benchmarks.mjs");
  copyOne("scripts/prepare_judge_pilot.mjs");
  for (const example of [
    "pilot/participant/polymer_planned_vs_reported.csv",
    "pilot/participant/candidate_runs.csv",
    "pilot/participant/intact_control.csv",
    "pilot/scorecard_template.csv",
    "pilot/FACILITATOR_KEY.md",
  ]) {
    if (!existsSync(resolve(root, example))) throw new Error("Missing pilot example: " + example);
    copyOne(example);
  }
  copyOne("LICENSE");
  copyOne("README.md");
  copyOne("EVALUATION.md");
  copyOne("PILOT_PROTOCOL.md");
  copyOne("JUDGE_HANDOFF.md");
  copyOne("CHECKER_EVIDENCE.md");

  if (existsSync(outZip)) rmSync(outZip, { force: true });
  mkdirSync(dirname(outZip), { recursive: true });

  execFileSync("powershell.exe", [
    "-NoProfile",
    "-Command",
    `Compress-Archive -Path '${stage}\\*' -DestinationPath '${outZip}' -Force`,
  ], { stdio: "inherit" });

  // Self-verify extracted archive in a completely clean folder!
  execFileSync("powershell.exe", [
    "-NoProfile",
    "-Command",
    `Expand-Archive -Path '${outZip}' -DestinationPath '${verify}' -Force`,
  ], { stdio: "inherit" });

  execFileSync(process.execPath, [
    "--test",
    "packages/doe-repair-core/test/core.test.mjs",
    "sites/fisherlab-bench/tests/bench.test.mjs",
    "sites/protocol-registry/tests/registry.test.mjs",
  ], { cwd: verify, stdio: "inherit" });

  execFileSync(process.execPath, ["scripts/eval_benchmarks.mjs"], { cwd: verify, stdio: "inherit" });
  execFileSync(process.execPath, ["scripts/prepare_judge_pilot.mjs", "--check"], { cwd: verify, stdio: "inherit" });
  console.log(`\nOK: Verified self-contained repro ZIP at ${outZip}`);
} finally {
  rmSync(stage, { recursive: true, force: true });
  rmSync(verify, { recursive: true, force: true });
}
