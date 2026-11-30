import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase, type Order, type Payment } from "../lib/supabase";
import { brl, dateTime, hideCPF, pad } from "../lib/format";
import { useAuth } from "../lib/auth";
import { ErrorBox, Icon, PageHeader, PageLoader } from "../components/ui";

export default function Receipt() {
  const { id } = useParams();
  const { profile, platform } = useAuth();
  const [o, setO] = useState<Order | null | undefined>(undefined);
  const [p, setP] = useState<Payment | null>(null);
  useEffect(() => {
    supabase.from("orders").select("*, campaigns(title, slug, images, total_numbers, draw_date, status)").eq("id", id!).maybeSingle().then(({ data }) => setO((data as Order) ?? null));
    supabase.from("payments").select("id, order_id, provider_payment_id, status, amount_cents, approved_at, qr_code, qr_code_base64, ticket_url, expires_at").eq("order_id", id!).eq("status", "approved").maybeSingle().then(({ data }) => setP(data as Payment));
  }, [id]);
  if (o === undefined) return <PageLoader />;
  if (!o || o.status !== "paid") return <div><PageHeader title="Comprovante" back="/meus-numeros" /><ErrorBox message="Comprovante disponível apenas para pedidos confirmados." /></div>;
  return (
    <div className="mx-auto max-w-lg animate-rise">
      <PageHeader title="Comprovante" back="/meus-numeros" right={<button onClick={() => window.print()} className="btn-ghost btn-sm print:hidden"><Icon name="download" className="h-4 w-4" /> PDF</button>} />
      <div className="card p-6 print:border-0 print:bg-white print:text-black">
        <p className="font-display text-xl font-bold gold-text print:text-black">{platform.name}</p>
        <p className="text-sm text-mute">Comprovante de participação</p>
        <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-mute">Pedido</dt><dd className="font-mono">{o.code}</dd>
          <dt className="text-mute">Rifa</dt><dd>{o.campaigns?.title}</dd>
          <dt className="text-mute">Participante</dt><dd>{profile?.full_name}</dd>
          <dt className="text-mute">CPF</dt><dd>{hideCPF(profile?.cpf ?? "")}</dd>
          <dt className="text-mute">Valor</dt><dd className="font-semibold">{brl(o.amount_cents)}</dd>
          <dt className="text-mute">Pago em</dt><dd>{dateTime(o.paid_at)}</dd>
          <dt className="text-mute">Pix (Mercado Pago)</dt><dd className="font-mono">{p?.provider_payment_id ?? "—"}</dd>
        </dl>
        <p className="mt-5 text-sm text-mute">Números ({o.quantity})</p>
        <div className="mt-2 flex flex-wrap gap-1.5">{o.numbers.map((n) => <span key={n} className="rounded border border-gold/40 px-2 py-0.5 font-mono text-sm">{pad(n, o.campaigns?.total_numbers ?? 100)}</span>)}</div>
        <p className="mt-6 text-xs text-mute">Pagamento confirmado pelo servidor após consulta oficial ao Mercado Pago.</p>
      </div>
    </div>
  );
}
