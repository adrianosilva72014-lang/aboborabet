// Conector do painel administrativo abobora777 (sem API: entra com login e senha e lê as páginas).
// Credenciais ficam SOMENTE nos secrets do Supabase: ABOBORA_EMAIL e ABOBORA_SENHA.
import { db, env, logErro } from "./comum.ts";

const BASE = env("ABOBORA_URL", "https://abobora777.fun");
const PAINEL = env("ABOBORA_PAINEL_PATH", "/admin-dash");
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

class Jar {
  c = new Map<string, string>();
  constructor(s = "") { s.split("; ").filter(Boolean).forEach((kv) => { const i = kv.indexOf("="); this.c.set(kv.slice(0, i), kv.slice(i + 1)); }); }
  add(h: Headers) {
    for (const sc of h.getSetCookie()) {
      const kv = sc.split(";")[0]; const i = kv.indexOf("=");
      this.c.set(kv.slice(0, i).trim(), kv.slice(i + 1));
    }
  }
  toString() { return [...this.c].map(([k, v]) => `${k}=${v}`).join("; "); }
}

async function req(jar: Jar, url: string, init: RequestInit = {}) {
  let u = url, opts = init;
  for (let i = 0; i < 6; i++) {
    const r = await fetch(u, { ...opts, redirect: "manual", headers: { "User-Agent": UA, Accept: "text/html,application/json", ...(opts.headers ?? {}), Cookie: jar.toString() } });
    jar.add(r.headers);
    const loc = r.headers.get("location");
    if (r.status >= 300 && r.status < 400 && loc) { await r.body?.cancel(); u = new URL(loc, u).toString(); opts = {}; continue; }
    return { r, url: u };
  }
  throw new Error("redirecionamentos demais");
}

const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const eLogin = (html: string) => /type=["']password["']/i.test(html);

function paraTexto(html: string) {
  const corpo = html.replace(/<(script|style|svg|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d|\/td|\/th)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ");
  return decode(corpo).split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n").slice(0, 14000);
}

function paginas(html: string, base: string) {
  const out: { titulo: string; caminho: string }[] = [];
  for (const m of html.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    try {
      const u = new URL(decode(m[1]), base);
      const titulo = paraTexto(m[2]).replace(/\n/g, " ").slice(0, 60);
      if (u.origin === new URL(BASE).origin && u.pathname.startsWith(PAINEL) && titulo && !out.some((p) => p.caminho === u.pathname + u.search))
        out.push({ titulo, caminho: u.pathname + u.search });
    } catch (_) { /* ignora */ }
  }
  return out.slice(0, 60);
}

async function login(jar: Jar, html: string, url: string) {
  const email = env("ABOBORA_EMAIL"), senha = env("ABOBORA_SENHA");
  if (!email || !senha) throw new Error("Credenciais do painel não configuradas (ABOBORA_EMAIL / ABOBORA_SENHA)");
  const csrf = html.match(/name="csrf-token" content="([^"]+)"/)?.[1] ?? html.match(/data-csrf="([^"]+)"/)?.[1] ?? html.match(/name="_token" value="([^"]+)"/)?.[1] ?? "";
  const form = html.match(/<form[^>]*action="([^"]+)"[^>]*>[\s\S]*?type="password"/i);
  const snaps = [...html.matchAll(/wire:snapshot="([^"]+)"/g)].map((m) => decode(m[1]));

  if (snaps.length) {
    // Laravel Livewire (ex.: Filament): envia os campos e chama authenticate
    const snap = snaps.find((s) => /login|auth/i.test(s)) ?? snaps[0];
    const dados = JSON.parse(snap).data?.data;
    const campoEmail = dados && typeof dados === "object" && JSON.stringify(dados).includes('"login"') ? "login" : "email";
    const lw = decode(html.match(/data-update-uri="([^"]+)"/)?.[1] ?? "/livewire/update");
    const { r } = await req(jar, new URL(lw, url).toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Livewire": "true", "X-CSRF-TOKEN": csrf, Referer: url },
      body: JSON.stringify({ _token: csrf, components: [{ snapshot: snap, updates: { [`data.${campoEmail}`]: email, "data.password": senha, "data.remember": true }, calls: [{ path: "", method: "authenticate", params: [] }] }] }),
    });
    const j = await r.json().catch(() => null);
    const erroValid = j?.components?.[0]?.effects?.html && /credenciais|credentials|incorret|invalid/i.test(j.components[0].effects.html);
    if (!r.ok || erroValid) throw new Error(`Login no painel recusado (Livewire HTTP ${r.status})`);
    return j?.components?.[0]?.effects?.redirect ?? BASE + PAINEL;
  }
  if (form) {
    const body = new URLSearchParams({ _token: csrf, email, password: senha, remember: "on" });
    const { r, url: destino } = await req(jar, new URL(decode(form[1]), url).toString(), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: url }, body });
    const h = await r.text();
    if (eLogin(h)) throw new Error("Login no painel recusado (formulário)");
    return destino;
  }
  throw new Error("Não encontrei o formulário de login do painel — o site pode ter mudado");
}

export async function lerPainel(caminho = PAINEL) {
  const alvo = new URL(caminho.startsWith("http") ? caminho : caminho, BASE);
  if (alvo.origin !== new URL(BASE).origin) return { ok: false, erro: "Só leio páginas do próprio painel" };
  try {
    const { data: s } = await db.from("sessoes_externas").select("cookies").eq("sistema", "abobora777").maybeSingle();
    const jar = new Jar(s?.cookies ?? "");
    let { r, url } = await req(jar, alvo.toString());
    let html = await r.text();
    if (eLogin(html)) {
      await login(jar, html, url);
      ({ r, url } = await req(jar, alvo.toString()));
      html = await r.text();
      if (eLogin(html)) throw new Error("Depois do login o painel voltou para a tela de login");
    }
    await db.from("sessoes_externas").upsert({ sistema: "abobora777", cookies: jar.toString(), atualizado_em: new Date().toISOString() });
    const titulo = decode(html.match(/<title>([^<]*)<\/title>/i)?.[1] ?? "").trim();
    const resultado = { ok: true, url, titulo, texto: paraTexto(html), paginas: paginas(html, url), aviso: /wire:init|lazy/i.test(html) ? "Alguns blocos do painel carregam depois (lazy) e podem não aparecer nesta leitura." : undefined };
    await db.from("metricas_dashboard").insert({ dados: { fonte: "abobora777", url, titulo, texto: resultado.texto.slice(0, 6000) } });
    return resultado;
  } catch (e) {
    await logErro("abobora777", e, { caminho });
    return { ok: false, erro: e instanceof Error ? e.message : String(e) };
  }
}
