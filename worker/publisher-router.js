// Cloudflare Worker: Publisher-Funded OpenAI-Compatible LLM Router for FisherLab
// Powered by Cloudflare Workers AI (env.AI binding — zero external API key needed!)
// Strictly follows OAW MVP Profile 0.3 §4 + Discussion #258:
// - Never reads or forwards visitor Authorization headers (BYOK uses a separate byok_router URL).
// - Normalizes Workers AI output + tool_calls into exact OpenAI SSE / JSON format for runtime/llm.js.
// - Returns HTTP 200 polite assistant text if daily per-IP allowance is exceeded (never 429/402).

const CF_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const MAX_TOKENS = 768;
const DAILY_LIMIT_PER_IP = 40;
const ipBuckets = new Map();

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

function buildOpenAiPayload({ content, toolCalls, model, stream }) {
  const id = `chatcmpl-${crypto.randomUUID().slice(0, 12)}`;
  const created = Math.floor(Date.now() / 1000);
  const hasTools = Array.isArray(toolCalls) && toolCalls.length > 0;
  const finishReason = hasTools ? "tool_calls" : "stop";

  const normalizedTools = hasTools
    ? toolCalls.map((tc, idx) => ({
        index: idx,
        id: tc.id || `call_${idx}_${crypto.randomUUID().slice(0, 8)}`,
        type: "function",
        function: {
          name: tc.function?.name || tc.name || "",
          arguments: typeof (tc.function?.arguments ?? tc.arguments) === "string"
            ? (tc.function?.arguments ?? tc.arguments)
            : JSON.stringify(tc.function?.arguments ?? tc.arguments ?? {}),
        },
      }))
    : undefined;

  if (!stream) {
    const message = { role: "assistant", content: content || "" };
    if (normalizedTools) message.tool_calls = normalizedTools;
    return {
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify({
        id,
        object: "chat.completion",
        created,
        model,
        choices: [{ index: 0, message, finish_reason: finishReason }],
      }),
    };
  }

  const chunks = [];
  const delta = { role: "assistant" };
  if (content) delta.content = content;
  if (normalizedTools) delta.tool_calls = normalizedTools;

  chunks.push(`data: ${JSON.stringify({
    id,
    object: "chat.completion.chunk",
    created,
    model,
    choices: [{ index: 0, delta, finish_reason: null }],
  })}\n\n`);

  chunks.push(`data: ${JSON.stringify({
    id,
    object: "chat.completion.chunk",
    created,
    model,
    choices: [{ index: 0, delta: {}, finish_reason: finishReason }],
  })}\n\n`);

  chunks.push("data: [DONE]\n\n");
  return {
    contentType: "text/event-stream; charset=utf-8",
    body: chunks.join(""),
  };
}

function normalizeMessages(rawMessages = []) {
  return rawMessages.map((m) => {
    const role = m?.role || "user";
    let content = m?.content;
    if (Array.isArray(content)) {
      content = content.map((p) => (typeof p === "string" ? p : p?.text || "")).join("\n");
    }
    if (content === null || content === undefined) content = "";
    const out = { role, content: String(content) };
    if (role === "assistant" && Array.isArray(m.tool_calls) && m.tool_calls.length > 0) {
      out.tool_calls = m.tool_calls;
    }
    if (role === "tool") {
      out.tool_call_id = m.tool_call_id || "call_0";
      if (m.name) out.name = m.name;
    }
    return out;
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "*";
    const headers = corsHeaders(origin);
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return new Response(JSON.stringify({
        ok: true,
        service: "fisherlab-publisher-router",
        model: CF_MODEL,
        endpoints: ["/v1/models", "/v1/chat/completions"],
      }), { status: 200, headers: { ...headers, "Content-Type": "application/json" } });
    }

    if (request.method === "GET" && url.pathname.endsWith("/models")) {
      return new Response(JSON.stringify({
        object: "list",
        data: [
          { id: "alibaba/qwen3.8-flash", object: "model" },
          { id: CF_MODEL, object: "model" },
        ],
      }), { status: 200, headers: { ...headers, "Content-Type": "application/json" } });
    }

    if (request.method !== "POST" || !url.pathname.endsWith("/chat/completions")) {
      return new Response("Not found", { status: 404, headers });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return new Response("Invalid JSON body", { status: 400, headers });
    }

    const stream = Boolean(body.stream);
    const dayKey = new Date().toISOString().slice(0, 10);
    const ip = request.headers.get("CF-Connecting-IP") || "anon";
    const bucketKey = `${dayKey}:${ip}`;
    const count = (ipBuckets.get(bucketKey) || 0) + 1;

    if (count > DAILY_LIMIT_PER_IP) {
      const soft = buildOpenAiPayload({
        content: "Today's free demo allowance for this site is used up. Add your own Mozilla Otari or LLM provider key in AI model settings to keep chatting, or use the zero-key deterministic bench directly above.",
        toolCalls: [],
        model: CF_MODEL,
        stream,
      });
      return new Response(soft.body, {
        status: 200,
        headers: { ...headers, "Content-Type": soft.contentType },
      });
    }
    ipBuckets.set(bucketKey, count);

    try {
      const aiInput = {
        messages: normalizeMessages(body.messages),
        max_tokens: Math.min(Number(body.max_tokens || MAX_TOKENS), MAX_TOKENS),
      };
      if (Array.isArray(body.tools) && body.tools.length > 0) {
        aiInput.tools = body.tools;
      }

      const aiRes = await env.AI.run(CF_MODEL, aiInput);
      let content = "";
      let toolCalls = [];

      if (aiRes && Array.isArray(aiRes.choices) && aiRes.choices[0]?.message) {
        content = aiRes.choices[0].message.content || "";
        toolCalls = aiRes.choices[0].message.tool_calls || [];
      } else if (aiRes && typeof aiRes === "object") {
        content = typeof aiRes.response === "string" ? aiRes.response : (aiRes.response ? JSON.stringify(aiRes.response) : "");
        if (Array.isArray(aiRes.tool_calls)) {
          toolCalls = aiRes.tool_calls;
        }
      }

      const payload = buildOpenAiPayload({ content, toolCalls, model: CF_MODEL, stream });
      return new Response(payload.body, {
        status: 200,
        headers: { ...headers, "Content-Type": payload.contentType },
      });
    } catch (err) {
      console.error(JSON.stringify({ event: "workers_ai_error", message: String(err?.message || err) }));
      const fallback = buildOpenAiPayload({
        content: "The site's free demo model is momentarily busy. Please try again in a few seconds, or add your own Mozilla Otari key in AI model settings.",
        toolCalls: [],
        model: CF_MODEL,
        stream,
      });
      return new Response(fallback.body, {
        status: 200,
        headers: { ...headers, "Content-Type": fallback.contentType },
      });
    }
  },
};
