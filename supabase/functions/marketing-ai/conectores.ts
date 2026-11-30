// Conectores oficiais de tráfego pago com destino WhatsApp:
//  • Meta Marketing API: campanha de ENGAJAMENTO com botão "Enviar mensagem" (clique para o WhatsApp)
//  • Google Ads API: campanha de PESQUISA com anúncio responsivo + recurso de mensagem do WhatsApp (message asset)
// Nada é simulado: sem credenciais → "aguardando_credenciais"; sem login → "aguardando_autorizacao".
import { FN_URL, db, env, getConfig, historico, logErro } from "./base.ts";

const MV = () => env("META_GRAPH_VERSION", "v23.0");
const GV = () => env("GOOGLE_ADS_API_VERSION", "v26");
const MG = (p) => `https://graph.facebook.com/${MV()}/${p}`;
const GA = (p) => `https://googleads.googleapis.com/${GV()}/${p}`;
const so = (s) => String(s ?? "").replace(/\D/g, "");

async function setConexao(canal, campos) {
  await db.from("mkt_conexoes").upsert({ canal_id: canal, ...campos, atualizado_em: new Date().toISOString() });
}
async function token(canal) {
  const { data } = await db.from("mkt_tokens").select("*").eq("canal_id", canal).maybeSingle();
  return data;
}
const credMeta = () => !!(env("META_ADS_APP_ID") && env("META_ADS_APP_SECRET"));
const credGoogle = () => !!(env("GOOGLE_ADS_CLIENT_ID") && env("GOOGLE_ADS_CLIENT_SECRET") && env("GOOGLE_ADS_DEVELOPER_TOKEN"));

// ================= STATUS =================
export async function atualizarStatus() {
  const { data: atuais } = await db.from("mkt_conexoes").select("*").in("canal_id", ["meta", "google"]);
  const atual = Object.fromEntries((atuais ?? []).map((x) => [x.canal_id, x]));
  const [tm, tg] = await Promise.all([token("meta"), token("google")]);
  const calc = (cred, tk, a) => !cred ? "aguardando_credenciais" : !(tk?.access_token || tk?.refresh_token) ? "aguardando_autorizacao" : a?.status === "erro" ? "erro" : "conectado";
  await setConexao("meta", { status: calc(credMeta(), tm, atual.meta), detalhes: { ...(atual.meta?.detalhes ?? {}), credenciais_app: credMeta(), pagina_definida: !!env("META_PAGE_ID") } });
  await setConexao("google", { status: calc(credGoogle(), tg, atual.google), detalhes: { ...(atual.google?.detalhes ?? {}), credenciais_app: credGoogle(), conta_definida: !!env("GOOGLE_ADS_CUSTOMER_ID") } });
  const { data } = await db.from("mkt_conexoes").select("*").in("canal_id", ["meta", "google"]).order("canal_id", { ascending: false });
  return data;
}

// ================= OAUTH =================
export async function iniciarOAuth(canal, equipeId) {
  const retorno = `${FN_URL}/oauth/${canal}/retorno`;
  if (canal === "meta" && !credMeta()) throw new Error("Cadastre META_ADS_APP_ID e META_ADS_APP_SECRET nos Secrets do Supabase");
  if (canal === "google" && !credGoogle()) throw new Error("Cadastre GOOGLE_ADS_CLIENT_ID, GOOGLE_ADS_CLIENT_SECRET e GOOGLE_ADS_DEVELOPER_TOKEN nos Secrets do Supabase");
  if (!["meta", "google"].includes(canal)) throw new Error("Canal sem OAuth");
  const estado = crypto.randomUUID();
  const { error } = await db.from("mkt_oauth_estados").insert({ estado, canal_id: canal, equipe_id: equipeId });
  if (error) throw error;
  if (canal === "meta") {
    const u = new URL(`https://www.facebook.com/${MV()}/dialog/oauth`);
    u.search = new URLSearchParams({ client_id: env("META_ADS_APP_ID"), redirect_uri: retorno, state: estado, scope: "ads_management,ads_read,business_management,pages_show_list,pages_read_engagement" }).toString();
    return { url: u.toString(), redirect_uri: retorno };
  }
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({ client_id: env("GOOGLE_ADS_CLIENT_ID"), redirect_uri: retorno, response_type: "code", scope: "https://www.googleapis.com/auth/adwords", access_type: "offline", prompt: "consent", state: estado }).toString();
  return { url: u.toString(), redirect_uri: retorno };
}

export async function retornoOAuth(canal, params) {
  if (params.get("error")) throw new Error(`Autorização recusada: ${params.get("error_description") ?? params.get("error")}`);
  const estado = params.get("state") ?? "", code = params.get("code") ?? "";
  const { data: e } = await db.from("mkt_oauth_estados").select("*").eq("estado", estado).eq("canal_id", canal).maybeSingle();
  if (!e || Date.now() - new Date(e.criado_em).getTime() > 15 * 60e3) throw new Error("Estado OAuth inválido ou expirado");
  await db.from("mkt_oauth_estados").delete().eq("estado", estado);
  const retorno = `${FN_URL}/oauth/${canal}/retorno`;
  if (canal === "meta") {
    const base = { client_id: env("META_ADS_APP_ID"), client_secret: env("META_ADS_APP_SECRET") };
    const r1 = await (await fetch(MG(`oauth/access_token?${new URLSearchParams({ ...base, redirect_uri: retorno, code })}`))).json();
    if (!r1.access_token) throw new Error(`Meta não devolveu token: ${JSON.stringify(r1.error ?? r1).slice(0, 300)}`);
    const r2 = await (await fetch(MG(`oauth/access_token?${new URLSearchParams({ ...base, grant_type: "fb_exchange_token", fb_exchange_token: r1.access_token })}`))).json();
    await db.from("mkt_tokens").upsert({ canal_id: "meta", access_token: r2.access_token ?? r1.access_token, expira_em: r2.expires_in ? new Date(Date.now() + r2.expires_in * 1000).toISOString() : null, atualizado_em: new Date().toISOString() });
  } else {
    const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: env("GOOGLE_ADS_CLIENT_ID"), client_secret: env("GOOGLE_ADS_CLIENT_SECRET"), redirect_uri: retorno, grant_type: "authorization_code" }) });
    const j = await r.json();
    if (!j.access_token) throw new Error(`Google não devolveu token: ${JSON.stringify(j).slice(0, 300)}`);
    await db.from("mkt_tokens").upsert({ canal_id: "google", access_token: j.access_token, refresh_token: j.refresh_token ?? null, expira_em: new Date(Date.now() + (j.expires_in ?? 3600) * 1000).toISOString(), escopos: j.scope ?? null, atualizado_em: new Date().toISOString() });
  }
  return await testarConexao(canal);
}

// ================= GOOGLE: token e cabeçalhos =================
async function tokenGoogle() {
  const t = await token("google");
  if (!t) throw new Error("Google Ads ainda não autorizado (entre com a conta Google pela Central de Conexões)");
  if (t.access_token && t.expira_em && new Date(t.expira_em).getTime() - Date.now() > 120e3) return t.access_token;
  if (!t.refresh_token) throw new Error("Sem refresh token do Google: autorize de novo");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: env("GOOGLE_ADS_CLIENT_ID"), client_secret: env("GOOGLE_ADS_CLIENT_SECRET"), refresh_token: t.refresh_token, grant_type: "refresh_token" }) });
  const j = await r.json();
  if (!j.access_token) throw new Error(`Falha ao renovar token Google: ${JSON.stringify(j).slice(0, 200)}`);
  await db.from("mkt_tokens").update({ access_token: j.access_token, expira_em: new Date(Date.now() + (j.expires_in ?? 3600) * 1000).toISOString() }).eq("canal_id", "google");
  return j.access_token;
}
function gHeaders(at) {
  const h = { Authorization: `Bearer ${at}`, "developer-token": env("GOOGLE_ADS_DEVELOPER_TOKEN"), "Content-Type": "application/json" };
  if (env("GOOGLE_ADS_LOGIN_CUSTOMER_ID")) h["login-customer-id"] = so(env("GOOGLE_ADS_LOGIN_CUSTOMER_ID"));
  return h;
}
async function gPost(path, body, at) {
  const r = await fetch(GA(path), { method: "POST", headers: gHeaders(at), body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Google Ads: ${JSON.stringify(j.error?.details?.[0]?.errors?.[0]?.message ?? j.error?.message ?? j).slice(0, 400)}`);
  return j;
}
const gCliente = () => so(env("GOOGLE_ADS_CUSTOMER_ID"));

// ================= META: auxiliares =================
async function contaMeta() {
  const x = env("META_AD_ACCOUNT_ID");
  if (x) return x.startsWith("act_") ? x : `act_${x}`;
  const { data } = await db.from("mkt_conexoes").select("conta_externa").eq("canal_id", "meta").single();
  return data?.conta_externa;
}
async function mPost(path, body, at) {
  const r = await fetch(MG(path), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, access_token: at }) });
  const j = await r.json();
  if (j.error) throw new Error(`Meta: ${j.error.error_user_msg ?? j.error.message}`);
  return j;
}

// ================= TESTE REAL DE CONEXÃO =================
export async function testarConexao(canal) {
  const agora = new Date().toISOString();
  try {
    if (canal === "meta") {
      const tk = await token("meta");
      if (!tk?.access_token) throw new Error("Meta ainda não autorizado (entre com o Facebook pela Central de Conexões)");
      const r = await (await fetch(MG(`me/adaccounts?fields=id,name,account_status,currency&access_token=${encodeURIComponent(tk.access_token)}`))).json();
      if (r.error) throw new Error(r.error.message);
      const contas = r.data ?? [];
      const c = env("META_AD_ACCOUNT_ID") ? await contaMeta() : contas[0]?.id;
      await setConexao("meta", { status: contas.length ? "conectado" : "erro", conta_externa: c ?? null, ultimo_teste: agora, erro: contas.length ? null : "Nenhuma conta de anúncios acessível", detalhes: { contas, credenciais_app: true, pagina_definida: !!env("META_PAGE_ID") } });
      return { ok: contas.length > 0, contas };
    }
    if (canal === "google") {
      const at = await tokenGoogle();
      const r = await fetch(GA("customers:listAccessibleCustomers"), { headers: gHeaders(at) });
      const j = await r.json();
      if (!r.ok) throw new Error(JSON.stringify(j.error?.message ?? j).slice(0, 300));
      const contas = j.resourceNames ?? [];
      await setConexao("google", { status: contas.length ? "conectado" : "erro", conta_externa: gCliente() || (contas[0] ?? "").split("/")[1] || null, ultimo_teste: agora, erro: contas.length ? null : "Nenhuma conta acessível", detalhes: { contas, credenciais_app: true, conta_definida: !!gCliente() } });
      return { ok: contas.length > 0, contas };
    }
    return { ok: false, erro: "Canal desconhecido" };
  } catch (e) {
    await setConexao(canal, { status: "erro", ultimo_teste: agora, erro: e.message });
    await logErro(`conexao_${canal}`, e);
    return { ok: false, erro: e.message };
  }
}

// ================= PUBLICAÇÃO =================
// Meta: engajamento → conversas no WhatsApp
export async function publicarMeta(c, criativos, pausado) {
  const tk = await token("meta"); const act = await contaMeta(); const pageId = env("META_PAGE_ID");
  if (!tk?.access_token || !act) throw new Error("Meta não conectado ou sem conta de anúncios");
  if (!pageId) throw new Error("Defina META_PAGE_ID (página do Facebook ligada ao WhatsApp Business da empresa)");
  const at = tk.access_token, status = pausado ? "PAUSED" : "ACTIVE", pub = c.publico ?? {};
  const camp = await mPost(`${act}/campaigns`, { name: c.nome, objective: "OUTCOME_ENGAGEMENT", status, special_ad_categories: [] }, at);
  const adset = await mPost(`${act}/adsets`, {
    name: `${c.nome} – WhatsApp`, campaign_id: camp.id, status, billing_event: "IMPRESSIONS", optimization_goal: "CONVERSATIONS", destination_type: "WHATSAPP",
    bid_strategy: "LOWEST_COST_WITHOUT_CAP", promoted_object: { page_id: pageId },
    ...(c.orcamento_diario ? { daily_budget: Math.round(Number(c.orcamento_diario) * 100) } : { lifetime_budget: Math.round(Number(c.orcamento_total) * 100) }),
    ...(c.inicio ? { start_time: new Date(c.inicio + "T00:00:00-03:00").toISOString() } : {}),
    ...(c.fim ? { end_time: new Date(c.fim + "T23:59:00-03:00").toISOString() } : {}),
    targeting: { age_min: Math.max(18, Number(pub.idade_min ?? 18)), ...(pub.idade_max ? { age_max: Number(pub.idade_max) } : {}), geo_locations: { countries: pub.geos ?? ["BR"] } },
  }, at);
  const anuncios = [];
  for (const cr of criativos.filter((x) => ["feed", "stories", "reels"].includes(x.formato))) {
    if (!cr.imagem_url) { anuncios.push({ criativo: cr.id, pendente: "Envie a imagem PNG/JPG do criativo (a Meta não aceita SVG)" }); continue; }
    const crt = await mPost(`${act}/adcreatives`, { name: `${c.nome} ${cr.variante}`, object_story_spec: { page_id: pageId, link_data: { link: "https://api.whatsapp.com/send", message: cr.texto_principal, name: cr.titulo, description: cr.descricao, picture: cr.imagem_url, call_to_action: { type: "WHATSAPP_MESSAGE", value: { app_destination: "WHATSAPP" } } } } }, at);
    const ad = await mPost(`${act}/ads`, { name: `${c.nome} ${cr.variante}`, adset_id: adset.id, creative: { creative_id: crt.id }, status }, at);
    await db.from("mkt_criativos").update({ externo_id: ad.id }).eq("id", cr.id);
    anuncios.push({ criativo: cr.id, ad_id: ad.id });
  }
  return { externo_id: camp.id, adset_id: adset.id, anuncios };
}

// Google: Pesquisa + anúncio responsivo; botão do WhatsApp via recurso de mensagem (se a conta estiver liberada pelo Google)
export async function publicarGoogle(c, criativos, pausado) {
  const at = await tokenGoogle(); const cid = gCliente();
  if (!cid) throw new Error("Defina GOOGLE_ADS_CUSTOMER_ID (ID da conta de anúncios, só números)");
  if (!c.landing_url) throw new Error("O Google exige um site de destino: preencha a página de destino da campanha");
  const busca = criativos.filter((x) => x.formato === "search");
  const titulos = [...new Set(busca.flatMap((s) => [s.titulo, ...(s.titulos_extras ?? [])]).filter(Boolean).map((t) => t.trim().slice(0, 30)))].slice(0, 15);
  const descricoes = [...new Set(busca.map((s) => s.descricao || s.texto_principal).filter(Boolean).map((t) => t.trim().slice(0, 90)))].slice(0, 4);
  if (titulos.length < 3 || descricoes.length < 2) throw new Error(`Anúncio de pesquisa precisa de 3+ títulos e 2+ descrições (tem ${titulos.length} e ${descricoes.length})`);
  const status = pausado ? "PAUSED" : "ENABLED", pub = c.publico ?? {};
  const R = (tipo, id) => `customers/${cid}/${tipo}/${id}`;
  const ops = [
    { campaignBudgetOperation: { create: { resourceName: R("campaignBudgets", -1), name: `${c.nome} – orçamento ${Date.now()}`, amountMicros: String(Math.round(Number(c.orcamento_diario || 0) * 1e6)), deliveryMethod: "STANDARD", explicitlyShared: false } } },
    { campaignOperation: { create: { resourceName: R("campaigns", -2), name: c.nome, status, advertisingChannelType: "SEARCH", campaignBudget: R("campaignBudgets", -1), maximizeConversions: {},
      ...(c.inicio ? { startDate: c.inicio } : {}), ...(c.fim ? { endDate: c.fim } : {}),
      networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false, targetPartnerSearchNetwork: false },
      containsEuPoliticalAdvertising: "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING" } } },
    ...((pub.geos ?? ["BR"]).includes("BR") ? [{ campaignCriterionOperation: { create: { campaign: R("campaigns", -2), location: { geoTargetConstant: "geoTargetConstants/2076" } } } }] : []),
    { adGroupOperation: { create: { resourceName: R("adGroups", -3), name: `${c.nome} – grupo`, campaign: R("campaigns", -2), status, type: "SEARCH_STANDARD" } } },
    { adGroupAdOperation: { create: { adGroup: R("adGroups", -3), status, ad: { finalUrls: [c.landing_url], responsiveSearchAd: { headlines: titulos.map((text) => ({ text })), descriptions: descricoes.map((text) => ({ text })) } } } } },
    ...((pub.palavras_chave ?? []).slice(0, 50).map((k) => ({ adGroupCriterionOperation: { create: { adGroup: R("adGroups", -3), status: "ENABLED", keyword: { text: String(k).slice(0, 80), matchType: "PHRASE" } } } }))),
  ];
  const j = await gPost(`customers/${cid}/googleAds:mutate`, { mutateOperations: ops }, at);
  const campanha = j.mutateOperationResponses?.find((x) => x.campaignResult)?.campaignResult?.resourceName;
  // Recurso de mensagem do WhatsApp: liberado pelo Google por lista de permissão; se falhar, a campanha continua válida.
  let whatsapp = { ok: false };
  const numero = so(await getConfig("mkt_whatsapp_numero", ""));
  try {
    if (!numero) throw new Error("Número do WhatsApp da empresa não cadastrado");
    const inicial = c.rastreamento?.mensagem_inicial || (await getConfig("mkt_mensagem_inicial", "Olá!"));
    const a = await gPost(`customers/${cid}/assets:mutate`, { operations: [{ create: { name: `WhatsApp ${c.nome} ${Date.now()}`, businessMessageAsset: { messageProvider: "WHATSAPP", starterMessage: String(inicial).slice(0, 100), whatsappInfo: { countryCode: "BR", phoneNumber: numero.replace(/^55/, "") } } } }] }, at);
    const asset = a.results?.[0]?.resourceName;
    await gPost(`customers/${cid}/campaignAssets:mutate`, { operations: [{ create: { campaign: campanha, asset, fieldType: "BUSINESS_MESSAGE" } }] }, at);
    whatsapp = { ok: true, asset };
  } catch (e) {
    whatsapp = { ok: false, pendente: `Botão do WhatsApp não foi criado pela API (${e.message}). Adicione em Google Ads → Recursos → Mensagem, ou peça liberação ao gerente da conta Google.` };
    await logErro("google_whatsapp_asset", e, { campanha: c.id });
  }
  return { externo_id: campanha, whatsapp };
}

export async function alterarStatusExterno(c, ativo) {
  if (c.canal_id === "meta") { const tk = await token("meta"); return await mPost(c.externo_id, { status: ativo ? "ACTIVE" : "PAUSED" }, tk.access_token); }
  if (c.canal_id === "google") { const at = await tokenGoogle(); return await gPost(`customers/${gCliente()}/campaigns:mutate`, { operations: [{ update: { resourceName: c.externo_id, status: ativo ? "ENABLED" : "PAUSED" }, updateMask: "status" }] }, at); }
  throw new Error("Canal sem integração");
}

// ================= MÉTRICAS =================
export async function sincronizarMetricas(dias = 7) {
  const { data: camps } = await db.from("mkt_campanhas").select("*").not("externo_id", "is", null).in("canal_id", ["meta", "google"]);
  const res = { campanhas: 0, linhas: 0, erros: [] };
  if (!camps?.length) return { ...res, mensagem: "Nenhuma campanha publicada" };
  for (const c of camps) {
    try {
      let linhas = [];
      if (c.canal_id === "meta") {
        const tk = await token("meta");
        if (!tk?.access_token) throw new Error("Meta não conectado");
        const q = new URLSearchParams({ fields: "impressions,clicks,spend,frequency,actions", time_increment: "1", date_preset: dias <= 7 ? "last_7d" : "last_30d", access_token: tk.access_token });
        const j = await (await fetch(MG(`${c.externo_id}/insights?${q}`))).json();
        if (j.error) throw new Error(j.error.message);
        const conversas = (arr) => (arr ?? []).filter((a) => /messaging_conversation_started/.test(a.action_type)).reduce((s, a) => s + Number(a.value), 0);
        linhas = (j.data ?? []).map((d) => ({ campanha_id: c.id, data: d.date_start, impressoes: Number(d.impressions ?? 0), cliques: Number(d.clicks ?? 0), gasto: Number(d.spend ?? 0), frequencia: d.frequency ? Number(d.frequency) : null, conversoes: conversas(d.actions), receita: 0, fonte: "meta" }));
      } else {
        const at = await tokenGoogle();
        const query = `SELECT segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM campaign WHERE campaign.resource_name = '${c.externo_id}' AND segments.date DURING ${dias <= 7 ? "LAST_7_DAYS" : "LAST_30_DAYS"}`;
        const j = await gPost(`customers/${gCliente()}/googleAds:search`, { query }, at);
        linhas = (j.results ?? []).map((x) => ({ campanha_id: c.id, data: x.segments.date, impressoes: Number(x.metrics.impressions ?? 0), cliques: Number(x.metrics.clicks ?? 0), gasto: Number(x.metrics.costMicros ?? 0) / 1e6, conversoes: Number(x.metrics.conversions ?? 0), receita: Number(x.metrics.conversionsValue ?? 0), fonte: "google" }));
      }
      for (const l of linhas) {
        await db.from("mkt_metricas").delete().eq("campanha_id", c.id).eq("data", l.data).eq("fonte", l.fonte).is("criativo_id", null).is("publico_segmento", null);
        const { error } = await db.from("mkt_metricas").insert(l);
        if (!error) res.linhas++;
      }
      res.campanhas++;
      await historico(c.id, "sistema", "sincronizar_metricas", { linhas: linhas.length });
    } catch (e) { res.erros.push({ campanha: c.nome, erro: e.message }); await logErro("sincronizar", e, { campanha: c.id }); }
  }
  return res;
}
