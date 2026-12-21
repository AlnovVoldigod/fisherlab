#!/usr/bin/env node
// Switches FisherLab Origin A (Bench) and Origin B (Protocol Registry) between local dev
// and production HTTPS origins, optionally enabling a publisher-funded LLM router,
// and rebuilds both published networks via build_network.mjs.
//
// Usage:
//   node scripts/configure_origins.mjs \
//     --bench https://fisherlab-bench.pages.dev \
//     --registry https://fisherlab-registry.pages.dev \
//     [--publisher-router https://fisherlab-router.yourname.workers.dev/v1]

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);

function flag(name, fallback = null) {
  const i = args.indexOf(name);
  return i !== -1 && i + 1 < args.length ? args[i + 1] : fallback;
}

const benchBase = (flag("--bench", "http://127.0.0.1:8082") || "").replace(/\/+$/, "");
const registryBase = (flag("--registry", "http://localhost:8081") || "").replace(/\/+$/, "");
const publisherRouter = flag("--publisher-router", null);
const refRepo = flag("--ref-repo", resolve(root, "..", "agentic-web-ref"));

const benchOrigin = new URL(benchBase).origin;
const registryOrigin = new URL(registryBase).origin;
const registryPathPrefix = new URL(registryBase).pathname.replace(/\/+$/, "");
const registryNetworkUrl = `${registryOrigin}${registryPathPrefix}/protocol_registry`;
const registryToolName = registryPathPrefix
  ? `${registryPathPrefix.replace(/^\/+/, "").replace(/[^a-zA-Z0-9]+/g, "_")}_protocol_registry`
  : "protocol_registry";

console.log("Configuring FisherLab origins:");
console.log(`  Origin A (Bench):    ${benchBase}/`);
console.log(`  Origin B (Registry): ${registryBase}/`);
console.log(`  Partner network URL: ${registryNetworkUrl} (tool name: ${registryToolName})`);
if (publisherRouter) {
  console.log(`  Publisher router:    ${publisherRouter}`);
}

// 1. Update Origin A HOCON
const benchHoconPath = resolve(root, "sites/fisherlab-bench/fisherlab_bench.hocon");
let benchHocon = readFileSync(benchHoconPath, "utf8");
benchHocon = benchHocon.replace(
  /"https?:\/\/[^"]+\/protocol_registry"/g,
  `"${registryNetworkUrl}"`,
);
benchHocon = benchHocon.replace(
  /ask [a-zA-Z0-9_]*protocol_registry with only anonymous/,
  `ask ${registryToolName} with only anonymous`,
);
writeFileSync(benchHoconPath, benchHocon, "utf8");

// 2. Update Origin A manifest
const benchManifestPath = resolve(root, "sites/fisherlab-bench/agent-manifest.json");
const benchManifest = JSON.parse(readFileSync(benchManifestPath, "utf8"));
benchManifest.allowed_peers = [registryOrigin, "https://outofhowmany.pages.dev"];
if (publisherRouter) {
  benchManifest.llm_router = {
    base_url: publisherRouter.replace(/\/+$/, ""),
    publisher_funded: true,
    mock: false,
    byok_router: "https://api.otari.ai/api/v1",
  };
} else {
  benchManifest.llm_router = {
    base_url: "https://api.otari.ai/api/v1",
    mock: false,
    byok_router: "https://api.otari.ai/api/v1",
  };
}
writeFileSync(benchManifestPath, JSON.stringify(benchManifest, null, 2) + "\n", "utf8");

// 3. Update Origin B manifest (optional publisher router)
const regManifestPath = resolve(root, "sites/protocol-registry/agent-manifest.json");
const regManifest = JSON.parse(readFileSync(regManifestPath, "utf8"));
if (publisherRouter) {
  regManifest.llm_router = {
    base_url: publisherRouter.replace(/\/+$/, ""),
    publisher_funded: true,
    mock: false,
    byok_router: "https://api.otari.ai/api/v1",
  };
} else {
  regManifest.llm_router = {
    base_url: "https://api.otari.ai/api/v1",
    mock: false,
    byok_router: "https://api.otari.ai/api/v1",
  };
}
writeFileSync(regManifestPath, JSON.stringify(regManifest, null, 2) + "\n", "utf8");

// 4. Update partner links in both index.html files
const benchHtmlPath = resolve(root, "sites/fisherlab-bench/index.html");
let benchHtml = readFileSync(benchHtmlPath, "utf8");
benchHtml = benchHtml.replace(
  /id="registry-partner-link" class="nav-link" href="[^"]+"/,
  `id="registry-partner-link" class="nav-link" href="${registryBase}/"`,
);
writeFileSync(benchHtmlPath, benchHtml, "utf8");

const regHtmlPath = resolve(root, "sites/protocol-registry/index.html");
let regHtml = readFileSync(regHtmlPath, "utf8");
regHtml = regHtml.replace(
  /id="bench-partner-link" class="nav-link" href="[^"]+"/,
  `id="bench-partner-link" class="nav-link" href="${benchBase}/"`,
);
writeFileSync(regHtmlPath, regHtml, "utf8");

// 5. Rebuild both networks using official build_network.mjs
const buildScript = resolve(refRepo, "skills/agentify-website/scripts/build_network.mjs");
if (existsSync(buildScript)) {
  execFileSync(process.execPath, [buildScript, benchHoconPath, "--manifest", benchManifestPath], { stdio: "inherit" });
  execFileSync(process.execPath, [buildScript, resolve(root, "sites/protocol-registry/protocol_registry.hocon"), "--manifest", regManifestPath], { stdio: "inherit" });
  console.log("Rebuilt both networks cleanly.");
} else {
  console.log(`Note: ${buildScript} not found; run build_network.mjs manually.`);
}
