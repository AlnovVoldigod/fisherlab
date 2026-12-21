#!/usr/bin/env node
// Syncs packages/doe-repair-core/src into both static sites so each site deploys cleanly standalone.

import { cpSync, mkdirSync } from "node:fs";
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
