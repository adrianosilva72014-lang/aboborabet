import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { dateLong, dateShort } from "../lib/format";
import { errorMessage } from "../lib/errors";
import { CampaignImage } from "../components/CampaignCard";
import { Empty, ErrorBox, PageHeader, PageLoader } from "../components/ui";

type W = { draw_id: string; campaign_slug: string; title: string; prize: string; image: string | null; winning_number: number; digits: number; winner_name: string;
  contest_number: string; contest_date: string; federal_results: string[]; explanation: string; eligible_count: number; eligible_hash: string; published_at: string };

export default function Winners() {
  const [list, setList] = useState<W[] | null>(null);
  const [err, setErr] = useState("");
  const load = async () => {
    const { data, error } = await supabase.rpc("public_winners");
    if (error) setErr(errorMessage(error));
    setList((data ?? []) as W[]);
  };
  useEffect(() => { load(); }, []);
  if (list === null) return <PageLoader />;
  return (
    <div className="animate-rise">
      <PageHeader title="Ganhadores" />
      {err && <ErrorBox message={err} onRetry={load} />}
      {!list.length && !err && <Empty icon="trophy" title="Nenhum resultado publicado ainda" text="Os resultados aparecem aqui assim que cada sorteio pela Loteria Federal é registrado." />}
      <div className="space-y-4">
        {list.map((w) => (
          <article key={w.draw_id} className="card overflow-hidden">
            <div className="flex gap-4 p-4">
              <CampaignImage src={w.image ?? undefined} alt={w.prize} className="h-20 w-20 shrink-0 rounded-2xl" />
              <div className="min-w-0 flex-1">
                <Link to={`/rifa/${w.campaign_slug}`} className="font-display text-lg font-semibold leading-tight">{w.prize}</Link>
                <p className="mt-0.5 text-sm text-mute">Ganhador(a): <b className="text-white">{w.winner_name}</b></p>
                <p className="text-sm text-mute">Publicado em {dateShort(w.published_at)}</p>
              </div>
              <div className="text-center"><p className="text-xs text-mute">Número</p><p className="font-mono text-3xl font-bold gold-text">{String(w.winning_number).padStart(w.digits, "0")}</p></div>
            </div>
            <details className="border-t border-ink-line p-4 text-sm">
              <summary className="cursor-pointer list-none text-gold-light">Auditoria do sorteio</summary>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-mute">
                <dt>Modalidade</dt><dd className="text-white">Loteria Federal (Caixa)</dd>
                <dt>Concurso</dt><dd className="text-white">{w.contest_number} — {dateLong(w.contest_date + "T12:00:00")}</dd>
                <dt>Prêmios</dt><dd className="font-mono text-white">{w.federal_results.map((r, i) => `${i + 1}º ${r}`).join(" · ")}</dd>
                <dt>Apuração</dt><dd className="text-white">{w.explanation}</dd>
                <dt>Participações</dt><dd className="text-white">{w.eligible_count.toLocaleString("pt-BR")} números pagos</dd>
                <dt>Hash SHA-256</dt><dd className="break-all font-mono text-xs">{w.eligible_hash}</dd>
              </dl>
              <p className="mt-3 text-xs text-mute">O hash registra a lista de números pagos no momento da apuração. O resultado fica gravado e não pode ser alterado. Confira o concurso no site oficial da Caixa.</p>
            </details>
          </article>
        ))}
      </div>
    </div>
  );
}
