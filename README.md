# Ultra Controle Pro — painel da AboboraBet

Painel administrativo do funcionário virtual de WhatsApp (CRM, conversas, pipeline, follow-ups, base de conhecimento, prompts versionados, melhorias, relatórios, equipe).

- Site estático: `index.html` + `logo.webp` (sem build).
- Backend: Supabase (banco, login e a função `robo-whatsapp`).
- A chave no `index.html` é a chave pública (anon) do Supabase; o acesso aos dados é protegido por login e regras de segurança (RLS) por papel.
