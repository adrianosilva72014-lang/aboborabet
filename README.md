# Backend Supabase — AboboraBet Controle Pro

## Robô Ultra Controle (assistente) — `assistente.ts`
Executa tarefas da operação pelo painel (aba Robô Ultra): resumo, CRM, transferências, leitura do painel abobora777, marketing e campanhas.
Instruções editáveis com versões (tabela `prompts`, nome `assistente`) + camada fixa no código.
Ações sensíveis (ligar/desligar robô, aprovar/publicar/pausar/ativar campanha, enviar WhatsApp) viram `tarefas` pendentes e só executam com sessão **aal2** (código do Google Authenticator), uma única vez.

## marketing-ai (robô de tráfego pago)
Função Edge `marketing-ai` (Deno). Campanhas que levam o cliente ao WhatsApp da empresa:
- **Meta**: campanha de engajamento com botão "Enviar mensagem" (destino WhatsApp).
- **Google**: campanha de Pesquisa com anúncio responsivo + recurso de mensagem do WhatsApp (depende de liberação do Google na API).

Módulos: `index.ts` (rotas), `agente.ts` (Claude + ferramentas), `conformidade.ts` (regras SPA/Meta/Google, sem IA), `analise.ts` (métricas e recomendações com dados), `conectores.ts` (OAuth, publicação, sincronização), `artes.ts` (artes SVG com 18+).

Secrets: `ANTHROPIC_API_KEY`, `META_ADS_APP_ID`, `META_ADS_APP_SECRET`, `META_PAGE_ID`, `META_AD_ACCOUNT_ID` (opcional), `GOOGLE_ADS_CLIENT_ID`, `GOOGLE_ADS_CLIENT_SECRET`, `GOOGLE_ADS_DEVELOPER_TOKEN`, `GOOGLE_ADS_CUSTOMER_ID`, `GOOGLE_ADS_LOGIN_CUSTOMER_ID` (opcional).

Regras fixas: aprovar e publicar só por gerente logado; publicação pausada por padrão; proteção contra publicação duplicada; nada é publicado com falha de conformidade.
