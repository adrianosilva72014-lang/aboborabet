// Edge Function "mp-webhook": recebe notificações do Mercado Pago.
// Público (sem JWT), mas valida a assinatura x-signature e SEMPRE reconsulta o pagamento no MP.
import { cors, hmacHex, json, MP_WEBHOOK_SECRET, safeEqual, serviceClient, syncPayment } from "./mp.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: true });

  const db = serviceClient();
  const url = new URL(req.url);
  const body = await req.json().catch(() => ({} as any));
  const topic = url.searchParams.get("type") ?? url.searchParams.get("topic") ?? body?.type ?? "";
  let dataId = url.searchParams.get("data.id") ?? url.searchParams.get("id") ?? String(body?.data?.id ?? "");
  if (/[a-z]/i.test(dataId)) dataId = dataId.toLowerCase();
  const requestId = req.headers.get("x-request-id") ?? "";
  const signature = req.headers.get("x-signature") ?? "";

  // validação da assinatura
  let valid = false;
  if (MP_WEBHOOK_SECRET && signature) {
    const parts = Object.fromEntries(signature.split(",").map((s) => s.trim().split("=", 2) as [string, string]));
    const ts = parts["ts"]; const v1 = parts["v1"];
    let manifest = "";
    if (dataId) manifest += `id:${dataId};`;
    if (requestId) manifest += `request-id:${requestId};`;
    if (ts) manifest += `ts:${ts};`;
    if (ts && v1) valid = safeEqual(await hmacHex(MP_WEBHOOK_SECRET, manifest), v1);
  }

  const log = async (result: string) => {
    await db.from("payment_events").insert({ request_id: requestId, topic, resource_id: dataId, signature_valid: valid, payload: body, result });
  };

  if (!valid) {
    await log(MP_WEBHOOK_SECRET ? "assinatura_invalida" : "segredo_nao_configurado");
    return json({ error: "invalid signature" }, 401);
  }
  if (topic !== "payment" || !dataId) {
    await log("ignorado");
    return json({ ok: true });
  }
  try {
    const r = await syncPayment(db, dataId);
    await log(`${r.mpStatus}:${r.result}`);
    return json({ ok: true });
  } catch (e) {
    await log(`erro:${(e as Error).message}`.slice(0, 300));
    // 500 faz o Mercado Pago reenviar a notificação depois
    return json({ error: "retry" }, 500);
  }
});
