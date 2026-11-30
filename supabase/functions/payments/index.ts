// Edge Function "payments": cria cobrança Pix, consulta status, concilia e estorna.
// Exige usuário logado (verify_jwt). Segredos ficam só aqui no servidor.
import { cors, HttpError, json, mp, MP_TOKEN, mpDate, serviceClient, syncPayment, webhookUrl } from "./mp.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (req.method !== "POST") throw new HttpError(405, "METHOD", "Use POST");
    const db = serviceClient();
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: auth } = await db.auth.getUser(token);
    const user = auth?.user;
    if (!user) throw new HttpError(401, "NAO_AUTENTICADO", "Faça login novamente.");

    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");
    const { data: profile } = await db.from("profiles").select("full_name, cpf, email, role").eq("id", user.id).single();
    const isAdmin = profile?.role === "admin";

    if (action === "config") {
      return json({ configured: !!MP_TOKEN, webhook_secret: !!Deno.env.get("MP_WEBHOOK_SECRET") });
    }

    if (action === "create") {
      const orderId = String(body.order_id ?? "");
      const { data: order } = await db.from("orders").select("*").eq("id", orderId).eq("user_id", user.id).maybeSingle();
      if (!order) throw new HttpError(404, "PEDIDO_NAO_ENCONTRADO", "Pedido não encontrado.");
      if (order.status !== "pending") throw new HttpError(409, "PEDIDO_NAO_PENDENTE", "Este pedido não está mais aguardando pagamento.");
      if (new Date(order.expires_at).getTime() < Date.now() + 60_000) throw new HttpError(409, "RESERVA_EXPIRANDO", "A reserva está expirando. Faça uma nova seleção.");

      // idempotência: devolve a cobrança já criada para o pedido
      const { data: existing } = await db.from("payments")
        .select("id, provider_payment_id, status, amount_cents, qr_code, qr_code_base64, ticket_url, expires_at")
        .eq("order_id", order.id).in("status", ["pending", "in_process"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (existing?.qr_code) return json({ payment: existing, order });

      if (!MP_TOKEN) throw new HttpError(503, "PAYMENT_NOT_CONFIGURED", "Pagamento Pix ainda não configurado pelo administrador.");
      const { data: camp } = await db.from("campaigns").select("title").eq("id", order.campaign_id).single();
      const [first, ...rest] = String(profile!.full_name).trim().split(/\s+/);
      // MP exige no mínimo 30 min de validade; a reserva também tem 30 min
      const exp = new Date(Math.max(new Date(order.expires_at).getTime(), Date.now() + 31 * 60_000));

      const p = await mp("/v1/payments", {
        method: "POST",
        idempotencyKey: `order-${order.id}`,
        body: JSON.stringify({
          transaction_amount: order.amount_cents / 100,
          description: `${camp?.title ?? "Rifa"} — pedido ${order.code} (${order.quantity} número(s))`,
          payment_method_id: "pix",
          external_reference: order.id,
          notification_url: webhookUrl(),
          date_of_expiration: mpDate(exp),
          payer: {
            email: profile!.email,
            first_name: first,
            last_name: rest.join(" ") || first,
            identification: { type: "CPF", number: profile!.cpf },
          },
        }),
      });
      const td = p?.point_of_interaction?.transaction_data ?? {};
      const row = {
        order_id: order.id,
        user_id: user.id,
        provider_payment_id: String(p.id),
        status: p.status,
        status_detail: p.status_detail,
        amount_cents: Math.round(Number(p.transaction_amount) * 100),
        qr_code: td.qr_code ?? null,
        qr_code_base64: td.qr_code_base64 ?? null,
        ticket_url: td.ticket_url ?? null,
        expires_at: p.date_of_expiration ?? exp.toISOString(),
        raw: p,
      };
      const { data: saved, error } = await db.from("payments")
        .upsert(row, { onConflict: "provider_payment_id" })
        .select("id, provider_payment_id, status, amount_cents, qr_code, qr_code_base64, ticket_url, expires_at").single();
      if (error) throw new HttpError(500, "SAVE_FAILED", error.message);
      return json({ payment: saved, order });
    }

    if (action === "check") {
      const orderId = String(body.order_id ?? "");
      const q = db.from("orders").select("id, status, user_id").eq("id", orderId);
      const { data: order } = isAdmin ? await q.maybeSingle() : await q.eq("user_id", user.id).maybeSingle();
      if (!order) throw new HttpError(404, "PEDIDO_NAO_ENCONTRADO", "Pedido não encontrado.");
      const { data: pays } = await db.from("payments").select("provider_payment_id, status").eq("order_id", order.id);
      for (const p of pays ?? []) {
        if (p.provider_payment_id && !["approved", "refunded", "cancelled", "rejected"].includes(p.status) && MP_TOKEN) {
          await syncPayment(db, p.provider_payment_id);
        }
      }
      const { data: fresh } = await db.from("orders").select("id, code, status, numbers, paid_at").eq("id", order.id).single();
      return json({ order: fresh });
    }

    if (action === "reconcile") {
      if (!isAdmin) throw new HttpError(403, "SEM_PERMISSAO", "Apenas administradores.");
      const since = new Date(Date.now() - 7 * 86400_000).toISOString();
      const { data: pays } = await db.from("payments").select("provider_payment_id, status")
        .gte("created_at", since).in("status", ["pending", "in_process", "approved"]);
      const results: Record<string, number> = {};
      for (const p of pays ?? []) {
        if (!p.provider_payment_id) continue;
        try {
          const r = await syncPayment(db, p.provider_payment_id);
          results[r.result] = (results[r.result] ?? 0) + 1;
        } catch (e) {
          results["erro"] = (results["erro"] ?? 0) + 1;
          console.error("reconcile", p.provider_payment_id, e);
        }
      }
      await db.from("audit_logs").insert({ actor: user.id, action: "reconcile", entity: "payments", data: results });
      return json({ checked: pays?.length ?? 0, results });
    }

    if (action === "refund") {
      if (!isAdmin) throw new HttpError(403, "SEM_PERMISSAO", "Apenas administradores.");
      const orderId = String(body.order_id ?? "");
      const { data: order } = await db.from("orders").select("id, status").eq("id", orderId).maybeSingle();
      if (!order || order.status !== "refund_needed") throw new HttpError(409, "PEDIDO_NAO_ESTORNAVEL", "Pedido não está aguardando estorno.");
      const { data: pay } = await db.from("payments").select("provider_payment_id").eq("order_id", order.id).eq("status", "approved").maybeSingle();
      if (!pay?.provider_payment_id) throw new HttpError(404, "PAGAMENTO_NAO_ENCONTRADO", "Pagamento aprovado não encontrado.");
      const r = await mp(`/v1/payments/${pay.provider_payment_id}/refunds`, { method: "POST", idempotencyKey: `refund-${order.id}`, body: "{}" });
      await db.from("payments").update({ status: "refunded", updated_at: new Date().toISOString() }).eq("provider_payment_id", pay.provider_payment_id);
      const { error } = await db.rpc("mark_refunded", { p_order: order.id, p_refund_id: String(r?.id ?? "") });
      if (error) throw new HttpError(500, "REFUND_SAVE_FAILED", error.message);
      return json({ ok: true, refund_id: r?.id });
    }

    throw new HttpError(400, "ACAO_INVALIDA", "Ação inválida.");
  } catch (e) {
    if (e instanceof HttpError) return json({ code: e.code, message: e.message }, e.status);
    console.error(e);
    return json({ code: "ERRO_INTERNO", message: "Erro interno. Tente novamente." }, 500);
  }
});
