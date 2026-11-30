import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase, type Campaign } from "../lib/supabase";
import { errorMessage } from "../lib/errors";
import CampaignCard, { CardSkeleton } from "../components/CampaignCard";
import { Empty, ErrorBox, Icon, PageHeader } from "../components/ui";

const ORDERS = [
  ["recentes", "Recentes"], ["populares", "Populares"], ["encerramento", "Encerram antes"], ["menor", "Menor valor"],
] as const;

export default function Raffles() {
  const [sp, setSp] = useSearchParams();
  const [list, setList] = useState<Campaign[] | null>(null);
  const [err, setErr] = useState("");
  const q = sp.get("q") ?? "";
  const cat = sp.get("categoria") ?? "";
  const ord = sp.get("ordem") ?? "recentes";
  const status = sp.get("status") ?? "abertas";

  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n, { replace: true }); };

  const load = async () => {
    setErr(""); setList(null);
    const st = status === "abertas" ? ["published"] : ["closed", "drawn"];
    const { data, error } = await supabase.from("campaigns").select("*").in("status", st).order("published_at", { ascending: false }).limit(200);
    if (error) { setErr(errorMessage(error)); setList([]); return; }
    setList((data ?? []) as Campaign[]);
  };
  useEffect(() => { load(); }, [status]);

  const cats = useMemo(() => Array.from(new Set((list ?? []).map((c) => c.category))).sort(), [list]);
  const shown = useMemo(() => {
    const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    let l = (list ?? []).filter((c) => (!cat || c.category === cat) && (!q || norm(c.title + " " + c.prize + " " + c.description).includes(norm(q))));
    if (ord === "populares") l = [...l].sort((a, b) => b.sold_count - a.sold_count);
    if (ord === "encerramento") l = [...l].sort((a, b) => +new Date(a.draw_date ?? 0) - +new Date(b.draw_date ?? 0));
    if (ord === "menor") l = [...l].sort((a, b) => a.price_cents - b.price_cents);
    return l;
  }, [list, q, cat, ord]);

  return (
    <div className="animate-rise">
      <PageHeader title="Rifas" />
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-mute" />
        <input value={q} onChange={(e) => set("q", e.target.value)} className="input pl-12" placeholder="Buscar" aria-label="Buscar rifas" />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {[["abertas", "Abertas"], ["encerradas", "Encerradas"]].map(([k, l]) => (
          <button key={k} onClick={() => set("status", k === "abertas" ? "" : k)} className={`chip ${status === k ? "chip-on" : ""}`}>{l}</button>
        ))}
        <select value={ord} onChange={(e) => set("ordem", e.target.value)} className="chip ml-auto bg-white/[0.06] pr-2" aria-label="Ordenar">
          {ORDERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      {cats.length > 1 && (
        <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
          <button onClick={() => set("categoria", "")} className={`chip shrink-0 ${!cat ? "chip-on" : ""}`}>Todas</button>
          {cats.map((c) => <button key={c} onClick={() => set("categoria", c)} className={`chip shrink-0 ${cat === c ? "chip-on" : ""}`}>{c}</button>)}
        </div>
      )}
      {err && <div className="mt-5"><ErrorBox message={err} onRetry={load} /></div>}
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list === null ? [1, 2, 3].map((i) => <CardSkeleton key={i} />) : shown.map((c) => <CampaignCard key={c.id} c={c} />)}
      </div>
      {list !== null && !shown.length && !err && <Empty icon="search" title="Nada encontrado" text="Tente outra busca ou categoria." />}
    </div>
  );
}
