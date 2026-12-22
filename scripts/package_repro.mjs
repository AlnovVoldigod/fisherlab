#!/usr/bin/env node
// Packages a self-contained zero-dependency repro archive at sites/fisherlab-bench/code/files/fisherlab-repro-kit.zip
// and verifies it by extracting into a temporary directory and running both `node --test` and `node scripts/eval_benchmarks.mjs`.
// SEC-03 hardened: zero string interpolation inside PowerShell `-Command`; all paths pass via environment variables + `-LiteralPath`.

import { cpSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const defaultOutZip = resolve(root, "sites/fisherlab-bench/code/files/fisherlab-repro-kit.zip");

// Entries are added one by one: Windows PowerShell's CreateFromDirectory stores "\" in entry names,
// which unzips into flat, broken file names on macOS and Linux.
const PS_COMPRESS_CMD = [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -AssemblyName System.IO.Compression",
  "Add-Type -AssemblyName System.IO.Compression.FileSystem",
  "if (Test-Path -LiteralPath $env:FISHERLAB_OUT_ZIP) { Remove-Item -LiteralPath $env:FISHERLAB_OUT_ZIP -Force }",
  "$stage = [System.IO.Path]::GetFullPath($env:FISHERLAB_STAGE).TrimEnd('\\')",
  "[string[]]$files = [System.IO.Directory]::GetFiles($stage, '*', [System.IO.SearchOption]::AllDirectories)",
  "[Array]::Sort($files, [StringComparer]::Ordinal)",
  "$zip = [System.IO.Compression.ZipFile]::Open($env:FISHERLAB_OUT_ZIP, [System.IO.Compression.ZipArchiveMode]::Create)",
  "try { foreach ($file in $files) { $name = $file.Substring($stage.Length + 1).Replace('\\', '/'); [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file, $name) } } finally { $zip.Dispose() }",
].join("; ");

const PS_EXPAND_CMD = [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -AssemblyName System.IO.Compression.FileSystem",
  "[System.IO.Compression.ZipFile]::ExtractToDirectory($env:FISHERLAB_OUT_ZIP, $env:FISHERLAB_VERIFY)",
].join("; ");

export function compressDirectoryToZip(stageDir, outZipPath, { stdio = "inherit" } = {}) {
  if (typeof stageDir !== "string" || !stageDir || typeof outZipPath !== "string" || !outZipPath) {
    throw new Error("stageDir and outZipPath must be non-empty paths.");
  }
  execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", PS_COMPRESS_CMD], {
    stdio,
    env: {
      ...process.env,
      FISHERLAB_STAGE: stageDir,
      FISHERLAB_OUT_ZIP: outZipPath,
    },
  });
}

export function expandZipToDirectory(zipPath, destDir, { stdio = "inherit" } = {}) {
  if (typeof zipPath !== "string" || !zipPath || typeof destDir !== "string" || !destDir) {
    throw new Error("zipPath and destDir must be non-empty paths.");
  }
  execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", PS_EXPAND_CMD], {
    stdio,
    env: {
      ...process.env,
      FISHERLAB_OUT_ZIP: zipPath,
      FISHERLAB_VERIFY: destDir,
    },
  });
}

export function buildAndVerifyReproZip(outZip = defaultOutZip) {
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
    copyOne("sites/fisherlab-bench/runtime/actions.js");
    copyOne("sites/fisherlab-bench/runtime/LICENSE.txt");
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

    compressDirectoryToZip(stage, outZip);
    // Self-verify extracted archive in a completely clean folder!
    expandZipToDirectory(outZip, verify);

    execFileSync(process.execPath, [
      "--test",
      "packages/doe-repair-core/test/core.test.mjs",
      "sites/fisherlab-bench/tests/bench.test.mjs",
      "sites/fisherlab-bench/tests/audit-honesty.test.mjs",
      "sites/protocol-registry/tests/registry.test.mjs",
    ], { cwd: verify, stdio: "inherit" });

    execFileSync(process.execPath, ["scripts/eval_benchmarks.mjs"], { cwd: verify, stdio: "inherit" });
    execFileSync(process.execPath, ["scripts/prepare_judge_pilot.mjs", "--check"], { cwd: verify, stdio: "inherit" });
    console.log(`\nOK: Verified self-contained repro ZIP at ${outZip}`);
  } finally {
    rmSync(stage, { recursive: true, force: true });
    rmSync(verify, { recursive: true, force: true });
  }
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  buildAndVerifyReproZip();
}
