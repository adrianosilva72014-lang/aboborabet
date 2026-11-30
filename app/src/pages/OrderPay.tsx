import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { paymentsApi, supabase, type Order, type Payment } from "../lib/supabase";
import { brl, dateTime, pad } from "../lib/format";
import { errorMessage } from "../lib/errors";
import { useAuth } from "../lib/auth";
import { copyText, ErrorBox, Icon, PageHeader, PageLoader, StatusBadge, useToast } from "../components/ui";

function useCountdown(iso?: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!iso) return { left: 0, text: "--:--" };
  const left = Math.max(0, new Date(iso).getTime() - now);
  const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
  return { left, text: `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` };
}

export default function OrderPay() {
  const { id } = useParams();
  const toast = useToast();
  const { refreshUnread } = useAuth();
  const [order, setOrder] = useState<Order | null | undefined>(undefined);
  const [pay, setPay] = useState<Payment | null>(null);
  const [err, setErr] = useState("");
  const [errCode, setErrCode] = useState("");
  const [creating, setCreating] = useState(false);
  const created = useRef(false);
  const cd = useCountdown(order?.expires_at);

  const loadOrder = useCallback(async () => {
    const { data, error } = await supabase.from("orders").select("*, campaigns(title, slug, images, total_numbers, draw_date, status)").eq("id", id!).maybeSingle();
    if (error) setErr(errorMessage(error));
    setOrder((data as Order) ?? null);
    return data as Order | null;
  }, [id]);

  const createPix = useCallback(async () => {
    setCreating(true); setErr(""); setErrCode("");
    try {
      const r = await paymentsApi<{ payment: Payment }>({ action: "create", order_id: id });
      if (!r?.payment) throw new Error("Resposta inválida do servidor de pagamento.");
      setPay(r.payment);
    } catch (e: any) { setErr(errorMessage(e)); setErrCode(e.code ?? ""); }
    setCreating(false);
  }, [id]);

  useEffect(() => {
    loadOrder().then((o) => {
      if (o?.status === "pending" && !created.current) { created.current = true; createPix(); }
    });
  }, [loadOrder, createPix]);

  // consulta o servidor (que consulta o Mercado Pago) a cada 5 s enquanto estiver pendente
  useEffect(() => {
    if (order?.status !== "pending" || !pay) return;
    const t = setInterval(async () => {
      try {
        const r = await paymentsApi<{ order: Order }>({ action: "check", order_id: id });
        if (r.order.status !== "pending") { await loadOrder(); refreshUnread(); if (r.order.status === "paid") toast("Pagamento aprovado! Seus números estão garantidos.", "ok"); }
      } catch { /* tenta de novo no próximo ciclo */ }
    }, 5000);
    return () => clearInterval(t);
  }, [order?.status, pay, id, loadOrder, refreshUnread, toast]);

  useEffect(() => { if (order?.status === "pending" && cd.left === 0 && order.expires_at) { setTimeout(loadOrder, 3000); } }, [cd.left === 0]);

  const cancel = async () => {
    const { error } = await supabase.rpc("cancel_order", { p_order: id });
    if (error) { toast(errorMessage(error), "err"); return; }
    toast("Pedido cancelado e números liberados.");
    loadOrder();
  };

  if (order === undefined) return <PageLoader />;
  if (order === null) return <div><PageHeader title="Pedido" back="/meus-numeros" /><ErrorBox message={err || "Pedido não encontrado."} /></div>;
  const camp = order.campaigns;
  const total = camp?.total_numbers ?? 100;

  return (
    <div className="mx-auto max-w-lg animate-rise">
      <PageHeader title="Pagamento" back="/meus-numeros" right={<StatusBadge status={order.status} />} />

      <div className="card p-4">
        <p className="font-semibold">{camp?.title}</p>
        <p className="text-xs text-mute">Pedido <span className="font-mono">{order.code}</span></p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {order.numbers.map((n) => <span key={n} className="rounded-lg border border-gold/40 bg-gold/10 px-2 py-1 font-mono text-sm text-gold-light">{pad(n, total)}</span>)}
        </div>
        <div className="mt-4 flex items-end justify-between border-t border-white/10 pt-3">
          <span className="text-mute">{order.quantity} número(s)</span>
          <span className="text-2xl font-bold gold-text">{brl(order.amount_cents)}</span>
        </div>
      </div>

      {order.status === "pending" && (
        <div className="card mt-4 p-5 text-center">
          {creating && !pay && <div className="py-10 text-mute">Gerando cobrança Pix no Mercado Pago…</div>}
          {err && (
            <div className="text-left">
              <ErrorBox message={err} onRetry={errCode === "PAYMENT_NOT_CONFIGURED" ? undefined : createPix} />
              {errCode === "PAYMENT_NOT_CONFIGURED" && <p className="mt-3 text-sm text-mute">Nada foi cobrado. Você pode cancelar para liberar os números agora.</p>}
            </div>
          )}
          {pay && (
            <>
              <p className="text-sm text-mute">Pague em até</p>
              <p className={`font-mono text-4xl font-bold ${cd.left < 120000 ? "text-warn" : "gold-text"}`}>{cd.text}</p>
              {pay.qr_code_base64 && <img src={`data:image/png;base64,${pay.qr_code_base64}`} alt="QR Code Pix" className="mx-auto mt-4 w-60 rounded-2xl bg-white p-3" />}
              <p className="mt-4 text-sm text-mute">Ou use o Pix copia e cola:</p>
              <div className="mt-2 break-all rounded-2xl border border-white/10 bg-white/[0.06] p-3 text-left font-mono text-xs text-mute">{pay.qr_code}</div>
              <button className="btn-gold mt-3 w-full" onClick={async () => { if (await copyText(pay.qr_code ?? "")) toast("Código Pix copiado!", "ok"); }}><Icon name="copy" /> Copiar código Pix</button>
              <p className="mt-4 flex items-center justify-center gap-2 text-sm text-mute"><span className="h-2 w-2 animate-pulse rounded-full bg-gold" /> Aguardando confirmação do Mercado Pago</p>
              <p className="mt-1 text-xs text-mute">Cobrança nº {pay.provider_payment_id}. A aprovação aparece aqui automaticamente.</p>
            </>
          )}
          <button onClick={cancel} className="mt-5 text-sm text-mute underline">Cancelar pedido e liberar números</button>
        </div>
      )}

      {order.status === "paid" && (
        <div className="card mt-4 border-ok/40 p-6 text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-ok/15 text-ok"><Icon name="check" className="h-7 w-7" /></div>
          <p className="mt-3 font-display text-2xl font-semibold">Participação confirmada</p>
          <p className="mt-1 text-sm text-mute">Pago em {dateTime(order.paid_at)}. Boa sorte!</p>
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <Link to={`/comprovante/${order.id}`} className="btn-ghost"><Icon name="receipt" /> Comprovante</Link>
            <Link to="/meus-numeros" className="btn-gold">Meus números</Link>
          </div>
        </div>
      )}
      {order.status === "expired" && <div className="mt-4"><ErrorBox message="O prazo do Pix terminou e os números foram liberados. Se você pagou depois do prazo, o sistema confirma automaticamente se os números ainda estiverem livres; caso contrário, o valor é estornado." /><Link to={`/rifa/${camp?.slug}`} className="btn-gold mt-4 w-full">Escolher novamente</Link></div>}
      {order.status === "cancelled" && <div className="mt-4"><ErrorBox message="Pedido cancelado. Nenhum valor foi cobrado." /></div>}
      {order.status === "refund_needed" && <div className="mt-4"><ErrorBox message="Seu Pix chegou depois do prazo e os números já tinham sido liberados. O estorno integral está sendo processado." /></div>}
      {order.status === "refunded" && <div className="mt-4"><ErrorBox message="Valor estornado para a conta de origem do Pix." /></div>}
    </div>
  );
}
