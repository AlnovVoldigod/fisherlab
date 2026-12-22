#!/usr/bin/env node
// Read-only post-deploy security compliance verifier for Bench, Registry, and the publisher router.
// Sends about 16 small sequential requests: no load, no exploit payloads, no credentials.
//
// Inference safety: no probe is ever a valid chat request. The origin probe carries a non-JSON body,
// which even the pre-hardening router rejects before calling the model. The validation probes are sent
// only after that origin gate has answered 403, and each one breaks two independent validation rules.

import { setDefaultResultOrder } from "node:dns";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MAX_BODY_BYTES, MAX_MESSAGES } from "../worker/publisher-router.js";
import { verifyRuntimeIntegrity } from "./verify_runtime_integrity.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const DEFAULTS = {
  bench: "https://fisherlab-bench.pages.dev/",
  registry: "https://fisherlab-registry.pages.dev/",
  router: "https://fisherlab-router.fisherlab-alnov.workers.dev/v1",
};
const ALLOWED_ORIGIN = "https://fisherlab-bench.pages.dev";
const UNTRUSTED_ORIGIN = "https://untrusted.example";
const WORKER_CSP = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";
const EXPECTED_RUNTIME_FILES = 39;
const TIMEOUT_MS = 15000;
const MAX_REDIRECTS = 3;

const USAGE = `Usage: node scripts/verify_live_security.mjs [options]

Read-only security compliance checks for the deployed FisherLab origins and router.

Options:
  --bench <url>      Bench origin      (default ${DEFAULTS.bench})
  --registry <url>   Registry origin   (default ${DEFAULTS.registry})
  --router <url>     Router base URL   (default ${DEFAULTS.router})
  --local            Check this working tree instead of production: serves both sites on
                     127.0.0.1 with their _headers rules, and the router with a stub model.
                     Any URL given explicitly still wins. No other network access.
  --help             Show this help

Exit codes: 0 = every critical check passed, 1 = a critical check failed, 2 = bad arguments.
WARN rows are advisory and do not change the exit code.`;

class UsageError extends Error {}

function parseTarget(flag, raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new UsageError(`${flag} needs an absolute URL (got "${raw}").`);
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new UsageError(`${flag} must use https:// (http:// is accepted for loopback hosts only).`);
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new UsageError(`${flag} must not contain credentials, a query, or a fragment.`);
  }
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  return url;
}

export function parseArgs(argv) {
  const options = { help: false, local: false, targets: {} };
  for (let i = 0; i < argv.length; i += 1) {
    const [flag, inline] = argv[i].split(/=(.*)/s);
    if (flag === "--help" || flag === "-h") options.help = true;
    else if (flag === "--local") options.local = true;
    else if (["--bench", "--registry", "--router"].includes(flag)) {
      const value = inline ?? argv[i += 1];
      if (!value || value.startsWith("--")) throw new UsageError(`${flag} needs a URL.`);
      options.targets[flag.slice(2)] = parseTarget(flag, value);
    } else throw new UsageError(`Unknown option: ${argv[i]}`);
  }
  return options;
}

// ---------------------------------------------------------------------------
// HTTP and policy helpers
// ---------------------------------------------------------------------------

async function request(url, init = {}) {
  try {
    const res = await fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    return { url: new URL(url), status: res.status, headers: res.headers, text: await res.text() };
  } catch (err) {
    throw new Error(`${init.method ?? "GET"} ${url} failed: ${err.cause?.code ?? err.cause?.message ?? err.message}`);
  }
}

// Cloudflare Pages redirects "/x.html" to "/x". Follow that, but never leave the origin under test.
async function getPage(url) {
  let res = await request(url);
  for (let hop = 0; [301, 302, 303, 307, 308].includes(res.status); hop += 1) {
    const next = new URL(res.headers.get("location") ?? "", res.url);
    if (next.origin !== res.url.origin) throw new Error(`${res.url} redirects off-origin to ${next.origin}`);
    if (hop >= MAX_REDIRECTS) throw new Error(`${url} redirects more than ${MAX_REDIRECTS} times`);
    res = await request(next);
  }
  if (res.status !== 200) throw new Error(`GET ${res.url} returned ${res.status}, expected 200`);
  return res;
}

// Repeated CSP headers arrive comma-joined; each one is a separate policy and browsers enforce all of them.
export function parseCsp(header) {
  return (header ?? "").split(",").map((policy) => {
    const directives = new Map();
    for (const part of policy.split(";")) {
      const [name, ...values] = part.trim().split(/\s+/);
      if (name && !directives.has(name.toLowerCase())) directives.set(name.toLowerCase(), values.join(" "));
    }
    return directives;
  }).filter((directives) => directives.size > 0);
}

export function documentHeaderProblems(headers) {
  const problems = [];
  const expectExact = (name, expected) => {
    const actual = headers.get(name);
    if ((actual ?? "").trim().toLowerCase() !== expected.toLowerCase()) problems.push(`${name} is ${actual ?? "missing"}, expected ${expected}`);
  };
  expectExact("X-Content-Type-Options", "nosniff");
  expectExact("Referrer-Policy", "no-referrer");
  expectExact("X-Frame-Options", "DENY");
  if (!headers.get("Permissions-Policy")?.trim()) problems.push("Permissions-Policy is missing");
  const policies = parseCsp(headers.get("Content-Security-Policy"));
  if (policies.length === 0) return [...problems, "Content-Security-Policy is missing"];
  for (const [name, value] of [["frame-ancestors", "'none'"], ["script-src", "'self'"], ["require-trusted-types-for", "'script'"]]) {
    if (!policies.some((p) => p.get(name) === value)) problems.push(`CSP lacks exactly "${name} ${value}"`);
  }
  return problems;
}

export function bridgeHeaderProblems(headers) {
  const problems = [];
  const xfo = headers.get("X-Frame-Options");
  if (xfo) problems.push(`X-Frame-Options: ${xfo} blocks cross-origin framing`);
  const ancestors = parseCsp(headers.get("Content-Security-Policy")).filter((p) => p.has("frame-ancestors")).map((p) => p.get("frame-ancestors"));
  if (ancestors.length === 0) problems.push("CSP has no frame-ancestors * directive");
  for (const value of ancestors) if (value !== "*") problems.push(`frame-ancestors is "${value}", expected *`);
  return problems;
}

export function scriptProblems(html) {
  const problems = [];
  const markup = html.replace(/<!--[\s\S]*?-->/g, "");
  const scripts = [...markup.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].map(([, attrs, body]) => ({
    src: attrs.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)?.slice(1).find((v) => v !== undefined) ?? null,
    type: (attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i)?.[1] ?? "").toLowerCase(),
    body: body.trim(),
  }));
  if (!scripts.some((s) => s.src === "./code-checks.js")) problems.push("no <script src=\"./code-checks.js\">");
  const isData = (type) => /json$/.test(type) || type.startsWith("text/plain");
  const inline = scripts.filter((s) => s.src === null && s.body && !isData(s.type));
  if (inline.length > 0) problems.push(`${inline.length} inline <script> block(s)`);
  return problems;
}

function corsProblems(headers) {
  const acao = headers.get("Access-Control-Allow-Origin");
  return acao === null ? [] : [`Access-Control-Allow-Origin: ${acao} was sent to a disallowed origin`];
}

function errorOf(res) {
  try {
    return JSON.parse(res.text)?.error ?? {};
  } catch {
    return {};
  }
}

const fail = (problems) => { if (problems.length > 0) throw new Error(problems.join("; ")); };

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

async function runChecks({ bench, registry, router }) {
  const rows = [];
  // A check returns a detail string, or { warn } for an advisory result; throwing means FAIL.
  const check = async (id, name, fn) => {
    try {
      const out = await fn();
      rows.push(out?.warn ? { id, name, status: "WARN", detail: out.warn } : { id, name, status: "PASS", detail: out });
      return true;
    } catch (err) {
      rows.push({ id, name, status: "FAIL", detail: err.message });
      return false;
    }
  };

  // 1-3. Router
  const chatUrl = new URL("chat/completions", router);
  const healthUrl = new URL(router);
  healthUrl.pathname = `${router.pathname.replace(/\/(?:v1\/)?$/, "")}/health`;
  for (const [name, url] of [["GET /health", healthUrl], ["GET /models", new URL("models", router)]]) {
    await check("1", `Router ${name}`, async () => {
      const res = await request(url);
      if (res.status !== 200) throw new Error(`returned ${res.status}, expected 200`);
      JSON.parse(res.text);
      return "200 with a JSON body";
    });
  }

  const preflightGated = await check("2", "Router OPTIONS, disallowed origin", async () => {
    const res = await request(chatUrl, {
      method: "OPTIONS",
      headers: { Origin: UNTRUSTED_ORIGIN, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" },
    });
    fail([...(res.status === 403 ? [] : [`returned ${res.status}, expected 403`]), ...corsProblems(res.headers)]);
    return "403 without Access-Control-Allow-Origin";
  });
  const postGated = await check("2", "Router POST, disallowed origin", async () => {
    const res = await request(chatUrl, {
      method: "POST",
      headers: { Origin: UNTRUSTED_ORIGIN, "Content-Type": "application/json" },
      body: "not json: compliance probe",
    });
    fail([...(res.status === 403 ? [] : [`returned ${res.status}, expected 403`]), ...corsProblems(res.headers)]);
    if (errorOf(res).type !== "origin_not_allowed") throw new Error("403 did not come from the router's origin gate (no origin_not_allowed error)");
    return "403 origin_not_allowed without Access-Control-Allow-Origin";
  });

  const invalidProbe = (id, name, status, messagePattern, body) => check(id, name, async () => {
    if (!preflightGated || !postGated) {
      throw new Error("not probed: the origin gate failed, so this router may be unhardened and could run paid inference");
    }
    const res = await request(chatUrl, {
      method: "POST",
      headers: { Origin: ALLOWED_ORIGIN, "Content-Type": "application/json" },
      body,
    });
    const { message = "", type } = errorOf(res);
    if (res.status !== status || type !== "invalid_request_error" || !messagePattern.test(message)) {
      throw new Error(`returned ${res.status} "${message.slice(0, 80)}", expected ${status} matching ${messagePattern}`);
    }
    return `${status} ${message}`;
  });
  // Oversized AND not JSON.
  await invalidProbe("3", `Router body over ${MAX_BODY_BYTES} bytes`, 413, new RegExp(`exceeds ${MAX_BODY_BYTES} bytes`), "x".repeat(MAX_BODY_BYTES + 1));
  // Too many messages AND an unsupported role.
  await invalidProbe("3", `Router over ${MAX_MESSAGES} messages`, 400, new RegExp(`1 to ${MAX_MESSAGES} items`), JSON.stringify({
    messages: Array.from({ length: MAX_MESSAGES + 1 }, () => ({ role: "compliance-probe", content: "x" })),
  }));
  // Unauthorized tool name AND an oversized tool schema.
  await invalidProbe("3", "Router unauthorized tool name", 400, /Unauthorized tool definition/, JSON.stringify({
    messages: [{ role: "user", content: "x" }],
    tools: [{ type: "function", function: { name: "compliance_probe_tool", description: "x".repeat(5000), parameters: {} } }],
  }));

  // 4. Document headers
  let codePage = null;
  for (const [label, base, path] of [["Bench /", bench, ""], ["Bench /code/", bench, "code/"], ["Registry /", registry, ""]]) {
    await check("4", `${label} security headers`, async () => {
      const res = await getPage(new URL(path, base));
      if (path === "code/") codePage = res;
      fail(documentHeaderProblems(res.headers));
      return "nosniff, no-referrer, Permissions-Policy, XFO DENY, strict CSP";
    });
  }

  // 5-6. Bridge framing and sandbox worker CSP
  for (const [label, base] of [["Bench", bench], ["Registry", registry]]) {
    await check("5", `${label} action bridge framable`, async () => {
      fail(bridgeHeaderProblems((await getPage(new URL("bridge/action-bridge.html", base))).headers));
      return "frame-ancestors *, no X-Frame-Options";
    });
  }
  for (const [label, base] of [["Bench", bench], ["Registry", registry]]) {
    await check("6", `${label} sandbox-worker.js CSP`, async () => {
      const csp = (await getPage(new URL("runtime/sandbox-worker.js", base))).headers.get("Content-Security-Policy");
      if (csp?.trim() !== WORKER_CSP) throw new Error(`CSP is ${csp ?? "missing"}`);
      return "exact fail-closed policy";
    });
  }

  // 7. /code/ scripts
  await check("7", "Bench /code/ external script only", async () => {
    if (!codePage) throw new Error("/code/ could not be loaded");
    fail(scriptProblems(codePage.text));
    const script = await getPage(new URL("./code-checks.js", codePage.url));
    if (!/javascript/i.test(script.headers.get("Content-Type") ?? "")) throw new Error(`code-checks.js served as ${script.headers.get("Content-Type")}`);
    const handlers = codePage.text.match(/<[^>]+\son[a-z]+\s*=/gi);
    return handlers ? { warn: `${handlers.length} inline event handler attribute(s); the CSP blocks them` } : "./code-checks.js loads; 0 inline script blocks";
  });

  // 8. Vendored runtime parity
  await check("8", "Local vendored runtime integrity", async () => {
    const res = verifyRuntimeIntegrity();
    fail(res.errors);
    if (res.fileCount !== EXPECTED_RUNTIME_FILES) throw new Error(`manifest pins ${res.fileCount} files, expected ${EXPECTED_RUNTIME_FILES}`);
    return `${res.fileCount} files match on ${res.checkedSites.join(" and ")}`;
  });
  return rows;
}

// ---------------------------------------------------------------------------
// --local: serve the working tree on loopback
// ---------------------------------------------------------------------------

function listen(handler) {
  return new Promise((done, reject) => {
    const server = createServer((req, res) => {
      Promise.resolve(handler(req, res)).catch((err) => {
        res.statusCode = 500;
        res.end(String(err?.message ?? err));
      });
    });
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => done({ server, url: `http://127.0.0.1:${server.address().port}/` }));
  });
}

function readHeaderRules(file) {
  const rules = [];
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (/^\//.test(line)) rules.push({ path: line.trim(), headers: [] });
    else if (line.trim() && rules.length > 0) {
      const colon = line.indexOf(":");
      rules.at(-1).headers.push([line.slice(0, colon).trim(), line.slice(colon + 1).trim()]);
    }
  }
  return rules;
}

const CONTENT_TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8" };

// Models the Pages behavior these checks depend on: additive _headers rules and extensionless HTML URLs.
function serveSite(siteDir) {
  const rules = readHeaderRules(resolve(siteDir, "_headers"));
  const isFile = (path) => existsSync(path) && statSync(path).isFile();
  return listen((req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    const target = resolve(siteDir, `.${path}`);
    if (target !== siteDir && !target.startsWith(siteDir + sep)) {
      res.statusCode = 404;
      return res.end();
    }
    const merged = new Map();
    for (const rule of rules) {
      const matches = rule.path.endsWith("*") ? path.startsWith(rule.path.slice(0, -1)) : path === rule.path;
      if (!matches) continue;
      for (const [name, value] of rule.headers) merged.set(name, merged.has(name) ? `${merged.get(name)}, ${value}` : value);
    }
    for (const [name, value] of merged) res.setHeader(name, value);
    if (path.endsWith(".html") && isFile(target)) {
      res.statusCode = 308;
      res.setHeader("Location", path.replace(/(?:index)?\.html$/, ""));
      return res.end();
    }
    const file = [path.endsWith("/") ? resolve(target, "index.html") : target, `${target}.html`].find(isFile);
    if (!file) {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader("Content-Type", CONTENT_TYPES[extname(file)] ?? "application/octet-stream");
    return res.end(readFileSync(file));
  });
}

async function serveRouter(counter) {
  const { default: worker } = await import("../worker/publisher-router.js");
  const env = { AI: { run: async () => { counter.calls += 1; return { response: "stub" }; } } };
  return listen(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const hasBody = !["GET", "HEAD"].includes(req.method) && chunks.length > 0;
    const out = await worker.fetch(new Request(`http://${req.headers.host}${req.url}`, {
      method: req.method, headers: req.headers, body: hasBody ? Buffer.concat(chunks) : undefined,
    }), env);
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  });
}

// ---------------------------------------------------------------------------

function printTable(rows) {
  const width = Math.max(...rows.map((r) => r.name.length));
  console.log(`\n${"#".padEnd(2)}  ${"Status".padEnd(6)}  ${"Check".padEnd(width)}  Detail`);
  console.log(`${"-".repeat(2)}  ${"-".repeat(6)}  ${"-".repeat(width)}  ${"-".repeat(40)}`);
  for (const r of rows) console.log(`${r.id.padEnd(2)}  ${r.status.padEnd(6)}  ${r.name.padEnd(width)}  ${r.detail}`);
  const count = (status) => rows.filter((r) => r.status === status).length;
  console.log(`\nSummary: ${count("PASS")} PASS, ${count("FAIL")} FAIL, ${count("WARN")} WARN`);
}

async function main(argv) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    console.error(`Error: ${err.message}\n\n${USAGE}`);
    return 2;
  }
  if (options.help) {
    console.log(USAGE);
    return 0;
  }

  setDefaultResultOrder("ipv4first"); // Same workaround as the release playbook for Windows IPv6 stalls.
  const servers = [];
  const counter = { calls: 0 };
  const targets = { ...options.targets };
  try {
    if (options.local) {
      const start = async (name, path, serving) => {
        if (targets[name]) return;
        const { server, url } = await serving();
        servers.push(server);
        targets[name] = new URL(path, url);
      };
      await start("bench", "", () => serveSite(resolve(root, "sites/fisherlab-bench")));
      await start("registry", "", () => serveSite(resolve(root, "sites/protocol-registry")));
      await start("router", "v1/", () => serveRouter(counter));
    }
    for (const name of Object.keys(DEFAULTS)) targets[name] ??= parseTarget(`--${name}`, DEFAULTS[name]);

    console.log(`FisherLab security compliance (${options.local ? "local working tree" : "live"})`);
    for (const name of Object.keys(DEFAULTS)) console.log(`  ${name.padEnd(8)}  ${targets[name]}`);
    const rows = await runChecks(targets);
    if (options.local && !options.targets.router) {
      rows.push({
        id: "3", name: "Router made no inference call", status: counter.calls === 0 ? "PASS" : "FAIL", detail: `${counter.calls} stub model call(s)`,
      });
      rows.sort((a, b) => a.id.localeCompare(b.id));
    }
    printTable(rows);
    return rows.some((r) => r.status === "FAIL") ? 1 : 0;
  } finally {
    for (const server of servers) {
      server.closeAllConnections();
      server.close();
    }
  }
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) process.exitCode = await main(process.argv.slice(2));
