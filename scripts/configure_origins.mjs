#!/usr/bin/env node
// Switches FisherLab Origin A (Bench) and Origin B (Protocol Registry) between local dev
// and production HTTPS origins, optionally enabling a publisher-funded LLM router,
// and rebuilds both published networks via build_network.mjs.
// SEC-07 hardened: rejects URLs with credentials, queries, fragments, or unsafe characters,
// normalizes base URLs strictly, and HTML-escapes values before writing into index.html.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function escapeHtmlAttr(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
  ));
}

export function normalizeConfiguredBaseUrl(rawUrl, flagName = "url") {
  const text = String(rawUrl ?? "").trim();
  if (!text) {
    throw new Error(`Missing required URL for ${flagName}.`);
  }
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    throw new Error(`Invalid URL for ${flagName}: ${text}`);
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error(`${flagName} must use http:// or https:// (got ${parsed.protocol}).`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${flagName} must not contain credentials.`);
  }
  if (parsed.search || parsed.hash) {
    throw new Error(`${flagName} must not contain a query string or fragment.`);
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  if (/["'<>\\\s`]/.test(cleanPath) || /%(?:22|27|3c|3e|5c|60)/i.test(cleanPath)) {
    throw new Error(`${flagName} pathname contains unsafe characters.`);
  }
  return {
    origin: parsed.origin,
    pathPrefix: cleanPath,
    normalizedBase: `${parsed.origin}${cleanPath}`,
  };
}

export function configureOrigins(argv = process.argv.slice(2)) {
  const flag = (name, fallback = null) => {
    const i = argv.indexOf(name);
    return i !== -1 && i + 1 < argv.length ? argv[i + 1] : fallback;
  };

  const benchParsed = normalizeConfiguredBaseUrl(flag("--bench", "http://127.0.0.1:8082"), "--bench");
  const registryParsed = normalizeConfiguredBaseUrl(flag("--registry", "http://localhost:8081"), "--registry");
  const rawRouter = flag("--publisher-router", null);
  const routerParsed = rawRouter ? normalizeConfiguredBaseUrl(rawRouter, "--publisher-router") : null;
  const refRepo = flag("--ref-repo", resolve(root, "..", "agentic-web-ref"));

  const benchBase = benchParsed.normalizedBase;
  const registryBase = registryParsed.normalizedBase;
  const registryOrigin = registryParsed.origin;
  const registryPathPrefix = registryParsed.pathPrefix;
  const registryNetworkUrl = `${registryOrigin}${registryPathPrefix}/protocol_registry`;
  const registryToolName = registryPathPrefix
    ? `${registryPathPrefix.replace(/^\/+/, "").replace(/[^a-zA-Z0-9]+/g, "_")}_protocol_registry`
    : "protocol_registry";

  console.log("Configuring FisherLab origins:");
  console.log(`  Origin A (Bench):    ${benchBase}/`);
  console.log(`  Origin B (Registry): ${registryBase}/`);
  console.log(`  Partner network URL: ${registryNetworkUrl} (tool name: ${registryToolName})`);
  if (routerParsed) {
    console.log(`  Publisher router:    ${routerParsed.normalizedBase}`);
  }

  // 1. Update Origin A HOCON
  const benchHoconPath = resolve(root, "sites/fisherlab-bench/fisherlab_bench.hocon");
  let benchHocon = readFileSync(benchHoconPath, "utf8");
  benchHocon = benchHocon.replace(
    /"https?:\/\/[^"]+\/protocol_registry"/g,
    JSON.stringify(registryNetworkUrl),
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
  if (routerParsed) {
    benchManifest.llm_router = {
      base_url: routerParsed.normalizedBase,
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
  if (routerParsed) {
    regManifest.llm_router = {
      base_url: routerParsed.normalizedBase,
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

  // 4. Update partner links in both index.html files (HTML-attribute escaped)
  const benchHtmlPath = resolve(root, "sites/fisherlab-bench/index.html");
  let benchHtml = readFileSync(benchHtmlPath, "utf8");
  benchHtml = benchHtml.replace(
    /id="registry-partner-link" class="nav-link" href="[^"]+"/,
    `id="registry-partner-link" class="nav-link" href="${escapeHtmlAttr(`${registryBase}/`)}"`,
  );
  writeFileSync(benchHtmlPath, benchHtml, "utf8");

  const regHtmlPath = resolve(root, "sites/protocol-registry/index.html");
  let regHtml = readFileSync(regHtmlPath, "utf8");
  regHtml = regHtml.replace(
    /id="bench-partner-link" class="nav-link" href="[^"]+"/,
    `id="bench-partner-link" class="nav-link" href="${escapeHtmlAttr(`${benchBase}/`)}"`,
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
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  configureOrigins();
}
