// Adaptador Groq (grátis, API compatível com OpenAI): recebe e devolve no formato da Claude,
// para o resto do código não mudar. Reenvia sozinho quando bate o limite por minuto do plano grátis.
export async function chamarGroq(params, env, sleep) {
  const msgs = [{ role: "system", content: params.system }];
  for (const m of params.messages ?? []) {
    if (typeof m.content === "string") { msgs.push({ role: m.role, content: m.content }); continue; }
    if (m.role === "assistant") {
      const texto = m.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
      const calls = m.content.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
      msgs.push(calls.length ? { role: "assistant", content: texto || null, tool_calls: calls } : { role: "assistant", content: texto });
    } else {
      for (const b of m.content) {
        if (b.type === "tool_result") msgs.push({ role: "tool", tool_call_id: b.tool_use_id, content: typeof b.content === "string" ? b.content : JSON.stringify(b.content) });
        else if (b.type === "text") msgs.push({ role: "user", content: b.text });
      }
    }
  }
  const body = {
    model: env("GROQ_MODEL", "openai/gpt-oss-120b"), messages: msgs,
    max_tokens: Math.min(2000, Math.max(800, params.max_tokens ?? 1000)), reasoning_effort: "low",
    ...(params.tools?.length ? { tools: params.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } })) } : {}),
  };
  for (let tentativa = 0; ; tentativa++) {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST", headers: { Authorization: `Bearer ${env("GROQ_API_KEY")}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 429 && tentativa < 2) { await sleep(Math.min(20, Number(r.headers.get("retry-after")) || 8) * 1000); continue; }
    if (!r.ok) throw new Error(`Groq ${r.status}: ${JSON.stringify(j?.error ?? j).slice(0, 400)}`);
    const msg = j.choices?.[0]?.message ?? {};
    const content = [];
    if (msg.content) content.push({ type: "text", text: msg.content });
    for (const c of msg.tool_calls ?? []) {
      let input = {};
      try { input = JSON.parse(c.function?.arguments || "{}"); } catch (_) { /* argumento inválido vira vazio */ }
      content.push({ type: "tool_use", id: c.id, name: c.function?.name, input });
    }
    return { content, stop_reason: msg.tool_calls?.length ? "tool_use" : "end_turn", usage: j.usage };
  }
}
