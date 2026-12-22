#!/usr/bin/env node
// SEC-09: Read-only SHA-256 supply-chain integrity verifier (and explicit --write generator)
// for the vendored Open Agentic Web browser runtime in sites/fisherlab-bench/runtime/ and
// sites/protocol-registry/runtime/ (zero external npm dependencies).

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = resolve(root, "scripts/runtime-integrity.json");
const runtimeDirs = [
  { label: "fisherlab-bench", dir: resolve(root, "sites/fisherlab-bench/runtime") },
  { label: "protocol-registry", dir: resolve(root, "sites/protocol-registry/runtime") },
];

function walkFiles(baseDir, curDir = baseDir, acc = []) {
  for (const entry of readdirSync(curDir)) {
    const full = resolve(curDir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      walkFiles(baseDir, full, acc);
    } else if (st.isFile()) {
      acc.push(relative(baseDir, full).replaceAll("\\", "/"));
    }
  }
  return acc.sort();
}

function sha256NormalizedFile(filePath) {
  // Normalize CRLF -> LF on text assets so checkouts on Windows and Linux verify identical digests.
  const raw = readFileSync(filePath);
  const isText = /\.(?:js|mjs|json|txt|md|css|html)$/i.test(filePath);
  const bytes = isText
    ? Buffer.from(raw.toString("utf8").replace(/\r\n/g, "\n"), "utf8")
    : raw;
  return createHash("sha256").update(bytes).digest("hex");
}

export function computeRuntimeDigests(runtimeDir) {
  const files = walkFiles(runtimeDir);
  const digests = {};
  for (const rel of files) {
    digests[rel] = sha256NormalizedFile(resolve(runtimeDir, rel));
  }
  return digests;
}

export function writeRuntimeIntegrityManifest(outPath = manifestPath) {
  const bench = computeRuntimeDigests(runtimeDirs[0].dir);
  const registry = computeRuntimeDigests(runtimeDirs[1].dir);
  const benchKeys = Object.keys(bench);
  const regKeys = Object.keys(registry);
  if (JSON.stringify(benchKeys) !== JSON.stringify(regKeys)) {
    throw new Error("Runtime file list mismatch between fisherlab-bench and protocol-registry.");
  }
  for (const key of benchKeys) {
    if (bench[key] !== registry[key]) {
      throw new Error(`Runtime SHA-256 mismatch between sites on ${key}.`);
    }
  }
  const doc = {
    schema: "fisherlab-runtime-integrity/1",
    pinnedWranglerVersion: "4.176.2",
    fileCount: benchKeys.length,
    files: bench,
  };
  writeFileSync(outPath, JSON.stringify(doc, null, 2) + "\n", "utf8");
  return doc;
}

export function verifyRuntimeIntegrity(expectedPath = manifestPath) {
  if (!existsSync(expectedPath)) {
    return { ok: false, errors: [`Missing runtime integrity manifest: ${expectedPath}`] };
  }
  const expected = JSON.parse(readFileSync(expectedPath, "utf8"));
  const expectedFiles = expected?.files || {};
  const expectedKeys = Object.keys(expectedFiles).sort();
  const errors = [];

  for (const { label, dir } of runtimeDirs) {
    const actual = computeRuntimeDigests(dir);
    const actualKeys = Object.keys(actual);
    for (const k of expectedKeys) {
      if (!Object.hasOwn(actual, k)) {
        errors.push(`[${label}] Missing vendored runtime file: ${k}`);
      } else if (actual[k] !== expectedFiles[k]) {
        errors.push(`[${label}] SHA-256 mismatch on ${k}: expected ${expectedFiles[k]}, got ${actual[k]}`);
      }
    }
    for (const k of actualKeys) {
      if (!Object.hasOwn(expectedFiles, k)) {
        errors.push(`[${label}] Unexpected untracked file in runtime/: ${k}`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    checkedSites: runtimeDirs.map((r) => r.label),
    fileCount: expectedKeys.length,
    pinnedWranglerVersion: expected.pinnedWranglerVersion || null,
    errors,
  };
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  if (process.argv.includes("--write")) {
    const doc = writeRuntimeIntegrityManifest();
    console.log(`Wrote runtime integrity manifest (${doc.fileCount} files) -> ${manifestPath}`);
  } else {
    const res = verifyRuntimeIntegrity();
    if (!res.ok) {
      console.error("Runtime integrity check FAILED:");
      for (const err of res.errors) console.error(`  - ${err}`);
      process.exit(1);
    }
    console.log(`OK: Verified ${res.fileCount} vendored runtime files across [${res.checkedSites.join(", ")}] (pinned Wrangler ${res.pinnedWranglerVersion}).`);
  }
}
