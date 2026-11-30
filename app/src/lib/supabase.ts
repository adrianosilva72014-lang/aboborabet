import { createClient } from "@supabase/supabase-js";
import { CONFIG } from "../config";

export const supabase = createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
});

export type Campaign = {
  id: string; slug: string; title: string; prize: string; description: string; regulation: string; category: string;
  images: string[]; price_cents: number; total_numbers: number; max_per_order: number; min_age: number;
  draw_date: string | null; draw_modality: string; organizer_name: string; organizer_document: string; organizer_contact: string;
  authorization_type: string; authorization_number: string; compliance_confirmed_at: string | null;
  status: "draft" | "published" | "closed" | "drawn" | "archived"; featured: boolean;
  sold_count: number; reserved_count: number; published_at: string | null; created_at: string;
};

export type Order = {
  id: string; code: string; campaign_id: string; user_id: string; numbers: number[]; quantity: number; amount_cents: number;
  status: "pending" | "paid" | "expired" | "cancelled" | "refund_needed" | "refunded"; expires_at: string; paid_at: string | null; created_at: string;
  campaigns?: Pick<Campaign, "title" | "slug" | "images" | "total_numbers" | "draw_date" | "status"> | null;
};

export type Payment = {
  id: string; order_id: string; provider_payment_id: string | null; status: string; amount_cents: number;
  qr_code: string | null; qr_code_base64: string | null; ticket_url: string | null; expires_at: string | null; approved_at?: string | null; created_at?: string;
};

export type Profile = {
  id: string; full_name: string; cpf: string; phone: string; email: string; birth_date: string; role: "customer" | "admin"; created_at: string;
};

/** Chama a Edge Function de pagamentos com o token do usuário logado. */
export async function paymentsApi<T = any>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("payments", { body });
  if (error) {
    let payload: any = null;
    try { payload = await (error as any).context?.json?.(); } catch { /* sem corpo */ }
    const err = new Error(payload?.message || error.message) as Error & { code?: string };
    err.code = payload?.code;
    throw err;
  }
  return data as T;
}

/** Busca todas as linhas (o Supabase devolve no máximo 1000 por vez). */
export async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
