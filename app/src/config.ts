// Configuração global. Troque o nome da plataforma aqui (ou pela variável VITE_PLATFORM_NAME,
// ou no painel admin → Configurações, que sobrescreve em tempo real).
export const CONFIG = {
  platformName: (import.meta.env.VITE_PLATFORM_NAME as string) || "FELLINAS RIFA",
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL as string) || "https://byjcknmrprwiyswgklda.supabase.co",
  // chave publicável: é pública por natureza (a segurança vem do RLS no banco)
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY as string) || "sb_publishable_PhjRIMzFVNxgp6UniW8Spg_TTzFmPhQ",
  termsVersion: "1.0",
  categories: ["Veículos", "Eletrônicos", "Dinheiro", "Casa", "Experiências", "Geral"],
};
