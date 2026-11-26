# AboboraBet — site demonstrativo

Site estático da AboboraBet: página inicial, **Abóbora Crash** (jogo original, modo demonstrativo com fichas sem valor) e catálogo com 1.292 jogos de 21 fornecedores, com página de cada fornecedor e de cada jogo.

- Abra `index.html` (não precisa de build).
- Catálogo: `data/catalogo-jogos.js`.
- Módulo: `modulo/abobora-plataforma.js` (catálogo, rotas, fornecedor, jogo, menu, favoritos) e `modulo/abobora-crash.js`.

Protótipo de apresentação: sem apostas, depósitos ou pagamentos reais. Os jogos dos fornecedores ficam em modo demonstrativo até a integração licenciada com o agregador.

O Abóbora Crash foi adaptado do jogo crash do CrashX Portal (MIT © Script.Casino).

## Servidor (integração NexusGGR)

A pasta `servidor/` é o serviço `aboborabet-api` no Render. Ele guarda as credenciais do agregador e fornece:
- `GET /api/catalogo`: catálogo oficial (nomes, capas, códigos);
- `POST /api/abrir`: abre o jogo oficial.

Fica **desligado** até as variáveis `NEXUS_ENABLED=true`, `NEXUS_API_ENDPOINT`, `NEXUS_AGENT_CODE` e `NEXUS_AGENT_TOKEN` serem preenchidas no painel do Render. Sem elas, o site continua em modo demonstrativo com o catálogo local.
