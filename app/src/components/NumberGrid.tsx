import { useMemo, useState } from "react";
import { pad } from "../lib/format";

type Props = {
  total: number;
  taken: Map<number, "reserved" | "sold">;
  selected: Set<number>;
  onToggle: (n: number) => void;
  disabled?: boolean;
  highlight?: number | null;
};
const PER = 100;

export default function NumberGrid({ total, taken, selected, onToggle, disabled, highlight }: Props) {
  const [page, setPage] = useState(0);
  const [find, setFind] = useState("");
  const pages = Math.ceil(total / PER);

  const freeByPage = useMemo(() => {
    const arr = Array.from({ length: pages }, (_, i) => Math.min(PER, total - i * PER));
    taken.forEach((_, n) => { arr[Math.floor(n / PER)]--; });
    return arr;
  }, [taken, total, pages]);

  const start = page * PER, end = Math.min(total, start + PER);
  const cells = [];
  for (let n = start; n < end; n++) {
    const st = taken.get(n);
    const sel = selected.has(n);
    const cls = n === highlight ? "border-gold bg-gold-grad text-ink ring-2 ring-gold-light"
      : st === "sold" ? "cursor-not-allowed border-bad/40 bg-bad/20 text-red-300/70 line-through decoration-1"
      : st === "reserved" ? "cursor-not-allowed border-warn/40 bg-warn/15 text-warn/80"
      : sel ? "border-gold bg-gold-grad font-bold text-ink shadow-gold scale-[1.04]"
      : "border-ok/30 bg-ok/10 text-green-200 hover:border-ok";
    cells.push(
      <button key={n} type="button" disabled={disabled || !!st} onClick={() => onToggle(n)} data-n={n}
        aria-pressed={sel} aria-label={`Número ${pad(n, total)}${st === "sold" ? ", vendido" : st === "reserved" ? ", reservado" : sel ? ", selecionado" : ", disponível"}`}
        className={`grid aspect-[1.25] place-items-center rounded-lg border text-sm tabular-nums transition ${cls}`}>
        {pad(n, total)}
      </button>,
    );
  }

  const go = (v: string) => {
    setFind(v);
    const n = parseInt(v, 10);
    if (!isNaN(n) && n >= 0 && n < total) {
      setPage(Math.floor(n / PER));
      setTimeout(() => (document.querySelector(`[data-n="${n}"]`) as HTMLElement | null)?.focus(), 50);
    }
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-mute">
        <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-ok/60" />Disponível</span>
        <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-warn/70" />Reservado</span>
        <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-bad/70" />Vendido</span>
        <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-gold" />Selecionado</span>
        <input value={find} onChange={(e) => go(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="Ir para nº" className="input ml-auto !min-h-[36px] w-28 !py-1 text-sm" aria-label="Buscar número" />
      </div>
      {pages > 1 && (
        <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
          {Array.from({ length: pages }, (_, i) => (
            <button key={i} type="button" onClick={() => setPage(i)} className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-xs tabular-nums ${i === page ? "border-gold bg-gold/15 text-gold-light" : "border-ink-line bg-ink-3 text-mute"}`}>
              {pad(i * PER, total)}–{pad(Math.min(total, (i + 1) * PER) - 1, total)}
              <span className="ml-1 opacity-60">({freeByPage[i]})</span>
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">{cells}</div>
    </div>
  );
}
