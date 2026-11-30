import { Link } from "react-router-dom";
import type { Campaign } from "../lib/supabase";
import { brl, dateShort, timeLeft } from "../lib/format";
import { Icon, Progress, StatusBadge } from "./ui";

export function CampaignImage({ src, alt, className = "" }: { src?: string; alt: string; className?: string }) {
  if (!src) return <div className={`grid place-items-center bg-gradient-to-br from-ink-3 to-ink text-gold/40 ${className}`}><Icon name="ticket" className="h-10 w-10" /></div>;
  return <img src={src} alt={alt} loading="lazy" decoding="async" className={`object-cover ${className}`} />;
}

export default function CampaignCard({ c, wide = false }: { c: Campaign; wide?: boolean }) {
  const available = c.total_numbers - c.sold_count - c.reserved_count;
  const open = c.status === "published";
  return (
    <article className={`card group overflow-hidden transition hover:border-gold/40 ${wide ? "w-[82vw] max-w-[340px] shrink-0 snap-start md:w-auto md:max-w-none" : ""}`}>
      <Link to={`/rifa/${c.slug}`} className="block">
        <div className="relative aspect-[4/3] overflow-hidden">
          <CampaignImage src={c.images[0]} alt={c.prize} className="h-full w-full transition duration-500 group-hover:scale-105" />
          <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/10 to-transparent" />
          <div className="absolute left-3 top-3 flex gap-2">
            {c.featured && <span className="rounded-full bg-gold-grad px-2.5 py-0.5 text-[11px] font-bold text-ink">Destaque</span>}
            {!open && <StatusBadge status={c.status} />}
          </div>
          <div className="absolute bottom-3 left-3 right-3">
            <p className="text-xs uppercase tracking-wider text-gold-light/90">{c.category}</p>
            <h3 className="line-clamp-2 font-display text-lg font-semibold leading-tight">{c.prize}</h3>
          </div>
        </div>
      </Link>
      <div className="space-y-3 p-4">
        <div className="flex items-end justify-between">
          <div><p className="text-xs text-mute">Por número</p><p className="text-xl font-bold gold-text">{brl(c.price_cents)}</p></div>
          <div className="text-right text-xs text-mute">
            <p className="flex items-center justify-end gap-1"><Icon name="clock" className="h-3.5 w-3.5" /> Sorteio {dateShort(c.draw_date)}</p>
            {open && c.draw_date && <p className="text-gold-light">faltam {timeLeft(c.draw_date)}</p>}
          </div>
        </div>
        <Progress value={c.sold_count} reserved={c.reserved_count} total={c.total_numbers} />
        <Link to={`/rifa/${c.slug}`} className={open ? "btn-gold w-full" : "btn-ghost w-full"}>
          {open ? (available > 0 ? "PARTICIPAR" : "Esgotada") : "Ver resultado"}
        </Link>
      </div>
    </article>
  );
}

export function CardSkeleton() {
  return <div className="card overflow-hidden"><div className="skeleton aspect-[4/3] rounded-none" /><div className="space-y-3 p-4"><div className="skeleton h-6 w-1/2" /><div className="skeleton h-2" /><div className="skeleton h-12" /></div></div>;
}
