// Optional Cloudflare Worker for publisher_funded default inference (Spec §4).
// Allows judges to test FisherLab Bench & Protocol Registry in 1 click without pasting a key,
// while keeping BYOK (Mozilla Otari / OpenRouter / OpenAI) on a separate byok_router URL.
//
// Stage 1 Conformance Note (GitHub Discussion #258):
// When daily free allowance is reached, return HTTP 200 with a normal OpenAI-formatted
// assistant reply (NOT 429 or 402, which Stage 1 check_site.mjs counts as DOWN).
//
// Required Wrangler Secrets:
//   wrangler secret put OTARI_API_KEY
// Optional env vars in wrangler.toml:
//   UPSTREAM_URL = "https://api.otari.ai/api/v1"
//   ALLOWED_MODEL = "alibaba/qwen3.8-flash"
//   ALLOWED_ORIGINS = "https://fisherlab-bench.pages.dev,https://fisherlab-registry.pages.dev"

const MAX_TOKENS = 512;
const DAILY_LIMIT_PER_IP = 30;
const ipBuckets = new Map();

function corsHeaders(origin, allowed) {
  const allowOrigin = allowed.includes(origin) ? origin : allowed[0] || "*";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

function softAllowanceReply(model, stream, headers) {
  const msg = "Today's free demo allowance for this site is used up. Add your own Mozilla Otari or LLM key in AI model settings to keep chatting, or use the zero-key deterministic bench directly above.";
  if (stream) {
    const chunk = {
      id: "chatcmpl-allowance",
      object: "chat.completion.chunk",
      created: Math.floor(Date.now() / 1000),
      model,
      choices: [{ index: 0, delta: { role: "assistant", content: msg }, finish_reason: "stop" }],
    };
    return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
      status: 200,
      headers: { ...headers, "Content-Type": "text/event-stream; charset=utf-8" },
    });
  }
  return new Response(
    JSON.stringify({
      id: "chatcmpl-allowance",
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model,
      choices: [{ index: 0, message: { role: "assistant", content: msg }, finish_reason: "stop" }],
    }),
    { status: 200, headers: { ...headers, "Content-Type": "application/json" } },
  );
}

export default {
  async fetch(request, env) {
    const allowed = String(env.ALLOWED_ORIGINS || "*").split(",").map((s) => s.trim()).filter(Boolean);
    const origin = request.headers.get("Origin") || "";
    const headers = corsHeaders(origin, allowed);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);
    const model = env.ALLOWED_MODEL || "alibaba/qwen3.8-flash";

    if (request.method === "GET" && url.pathname.endsWith("/models")) {
      return new Response(JSON.stringify({ object: "list", data: [{ id: model, object: "model" }] }), {
        status: 200,
        headers: { ...headers, "Content-Type": "application/json" },
      });
    }

    if (request.method !== "POST" || !url.pathname.endsWith("/chat/completions")) {
      return new Response("Not found", { status: 404, headers });
    }

    // Never forward visitor Authorization headers on a publisher_funded endpoint.
    let body;
    try {
      body = await request.json();
    } catch {
      return new Response("Invalid JSON", { status: 400, headers });
    }

    const dayKey = new Date().toISOString().slice(0, 10);
    const ip = request.headers.get("CF-Connecting-IP") || "anon";
    const bucketKey = `${dayKey}:${ip}`;
    const count = (ipBuckets.get(bucketKey) || 0) + 1;
    if (count > DAILY_LIMIT_PER_IP || !env.OTARI_API_KEY) {
      return softAllowanceReply(model, Boolean(body.stream), headers);
    }
    ipBuckets.set(bucketKey, count);

    const upstreamBase = (env.UPSTREAM_URL || "https://api.otari.ai/api/v1").replace(/\/+$/, "");
    const forwardBody = {
      ...body,
      model,
      max_tokens: Math.min(Number(body.max_tokens || MAX_TOKENS), MAX_TOKENS),
    };

    const upstream = await fetch(`${upstreamBase}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${env.OTARI_API_KEY}`,
      },
      body: JSON.stringify(forwardBody),
    });

    const respHeaders = new Headers(upstream.headers);
    for (const [k, v] of Object.entries(headers)) respHeaders.set(k, v);
    return new Response(upstream.body, { status: upstream.status, headers: respHeaders });
  },
};
