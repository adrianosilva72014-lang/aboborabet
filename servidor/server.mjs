// Servidor AboboraBet ⇄ NexusGGR (Node 18+, sem dependências).
// Mantém as credenciais do agregador SOMENTE aqui (variáveis de ambiente do Render), nunca no site público.
//
// Rotas:
//   GET  /saude             → estado do servidor (sem segredos)
//   GET  /api/catalogo      → catálogo oficial do agregador (nomes, capas, códigos), com cache de 1 hora
//   POST /api/abrir         → { fornecedor, jogo, idioma } → { url } do jogo oficial
//
// Variáveis de ambiente (Render → aboborabet-api → Environment):
//   NEXUS_ENABLED=true            liga a integração (padrão: desligada)
//   NEXUS_API_ENDPOINT, NEXUS_AGENT_CODE, NEXUS_AGENT_TOKEN   credenciais da página API Settings da NexusGGR
//   NEXUS_USUARIO_DEMO=abobora_demo   jogador usado no site demonstrativo (o site estático não tem login)
//   ALLOWED_ORIGINS=https://aboborabet.onrender.com   sites que podem chamar este servidor (separados por vírgula)
import http from "node:http";

const env = process.env;
const PORT = Number(env.PORT || 10000);
const ORIGINS = (env.ALLOWED_ORIGINS || "https://aboborabet.onrender.com").split(",").map((s) => s.trim()).filter(Boolean);
const enabled = () => (env.NEXUS_ENABLED || "").trim().toLowerCase() === "true";
const configured = () => Boolean(env.NEXUS_API_ENDPOINT && env.NEXUS_AGENT_CODE && env.NEXUS_AGENT_TOKEN);

async function nexus(method, fields = {}) {
  const res = await fetch(env.NEXUS_API_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ method, agent_code: env.NEXUS_AGENT_CODE, agent_token: env.NEXUS_AGENT_TOKEN, ...fields }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => null);
  if (!data || data.status !== 1) {
    const err = new Error(`${method} falhou`);
    err.code = data && data.code;
    throw err;
  }
  return data;
}

// ---------- catálogo (cache de 1 hora) ----------
const TYPE = { slot: "slots", slots: "slots", live: "aovivo", casino: "aovivo", fish: "pescaria", fishing: "pescaria", sport: "esportes", sports: "esportes", sb: "esportes", mini: "mini", mn: "mini", crash: "crash", table: "mesa", lottery: "mini" };
const slug = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const cover = (g) => g.banner || g.image || g.image_url || g.img || g.icon || g.thumbnail || g.game_image || "";
let cache = { at: 0, data: null };
async function catalogo() {
  if (cache.data && Date.now() - cache.at < 3600_000) return cache.data;
  const { providers } = await nexus("provider_list");
  const fornecedores = [], jogos = [];
  for (const p of providers) {
    if (p.status !== 1) continue;
    const { games } = await nexus("game_list", { provider_code: p.code });
    const id = slug(p.code), cat = TYPE[String(p.type || "").toLowerCase()] || "slots";
    let n = 0;
    games.forEach((g, i) => {
      if (g.status !== undefined && Number(g.status) !== 1) return;
      n++;
      jogos.push({ id: `${id}/${g.game_code}`, slug: String(g.game_code), nome: g.game_name || String(g.game_code), fornecedor: id, categoria: cat, ordem: i + 1, nomeConfirmado: true, capa: cover(g), popular: false });
    });
    fornecedores.push({ id, nome: p.name || p.code, icone: String(p.name || p.code).slice(0, 2).toUpperCase(), total: n, codigoAgregador: p.code });
  }
  cache = { at: Date.now(), data: { versao: new Date().toISOString(), fonte: "NexusGGR", fornecedores, jogos } };
  return cache.data;
}

// ---------- limite simples de requisições por IP ----------
const hits = new Map();
function limited(ip, max = 30) {
  const now = Date.now(), w = hits.get(ip) || [];
  const recent = w.filter((t) => now - t < 60_000);
  recent.push(now); hits.set(ip, recent);
  return recent.length > max;
}

function send(res, status, body, origin) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (origin && ORIGINS.includes(origin)) { headers["Access-Control-Allow-Origin"] = origin; headers["Vary"] = "Origin"; }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = "", big = false;
    req.on("data", (c) => { raw += c; if (raw.length > 4096) { big = true; req.destroy(); } });
    req.on("end", () => { if (big) return resolve(null); try { resolve(JSON.parse(raw || "{}")); } catch { resolve(null); } });
    req.on("error", () => resolve(null));
  });
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
  const url = new URL(req.url, "http://localhost");

  if (req.method === "OPTIONS") {
    const h = { "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600" };
    if (origin && ORIGINS.includes(origin)) { h["Access-Control-Allow-Origin"] = origin; h["Vary"] = "Origin"; }
    res.writeHead(204, h); return res.end();
  }
  if (url.pathname === "/" || url.pathname === "/saude") {
    return send(res, 200, { servico: "AboboraBet API", integracao: enabled() ? (configured() ? "ligada" : "sem_credenciais") : "desligada" }, origin);
  }
  if (limited(ip)) return send(res, 429, { erro: "muitas_requisicoes" }, origin);

  if (url.pathname === "/api/catalogo" && req.method === "GET") {
    if (!enabled() || !configured()) return send(res, 503, { erro: "integracao_desativada" }, origin);
    try { return send(res, 200, await catalogo(), origin); }
    catch (e) { return send(res, 502, { erro: "falha_agregador", code: e.code }, origin); }
  }

  if (url.pathname === "/api/abrir" && req.method === "POST") {
    if (!origin || !ORIGINS.includes(origin)) return send(res, 403, { erro: "origem_nao_autorizada" }, origin);
    if (!enabled() || !configured()) return send(res, 503, { erro: "integracao_desativada" }, origin);
    const body = await readBody(req);
    const fornecedor = body && String(body.fornecedor || "");
    const jogo = body && String(body.jogo || "");
    const idioma = ["pt", "en", "es"].includes(body && body.idioma) ? body.idioma : "pt";
    if (!/^[A-Za-z0-9_\-]{2,40}$/.test(fornecedor) || !jogo || jogo.length > 120) return send(res, 422, { erro: "pedido_invalido" }, origin);
    try {
      const { launch_url } = await nexus("game_launch", {
        user_code: env.NEXUS_USUARIO_DEMO || "abobora_demo",
        provider_code: fornecedor, game_code: jogo, lang: idioma,
        lobby_url: (body.lobby && /^https:\/\//.test(body.lobby) ? body.lobby : ORIGINS[0]),
      });
      if (typeof launch_url !== "string" || !/^https:\/\//i.test(launch_url)) return send(res, 502, { erro: "url_invalida" }, origin);
      return send(res, 200, { url: launch_url }, origin);
    } catch (e) {
      return send(res, 502, { erro: "falha_agregador", code: e.code }, origin);
    }
  }
  send(res, 404, { erro: "nao_encontrado" }, origin);
});

server.listen(PORT, () => console.log(`AboboraBet API na porta ${PORT} — integração: ${enabled() ? (configured() ? "ligada" : "sem credenciais") : "desligada"}`));
