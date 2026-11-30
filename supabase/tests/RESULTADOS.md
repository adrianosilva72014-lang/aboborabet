# Testes executados — 30/11/2026

## Banco de dados (projeto real, transação desfeita no fim) — `db_test.sql`
Primeira rodada: 26 ok, 2 falhas → **bug encontrado**: o cliente conseguia se promover a admin (gatilho rodava com privilégio elevado). Corrigido em `0003_fix_profile_guard.sql` e retestado.

| Teste | Resultado |
|---|---|
| Cadastro cria perfil pelo Supabase Auth | OK |
| CPF inválido recusado | OK |
| Campanha gera os 100 números | OK |
| Publicação bloqueada sem regulamento/autorização | OK |
| Publicação com requisitos completos | OK |
| Reserva manual [1,2,3] = R$ 30,00 | OK |
| Idempotência (mesma chave = mesmo pedido) | OK |
| Cliente não pode confirmar pagamento | OK |
| Coluna `user_id` dos números invisível para clientes | OK |
| Cliente não pode virar admin | OK (após correção) |
| Cliente não cria campanha | OK |
| Número já reservado é recusado para outro cliente | OK |
| Cliente não vê pedido de outro | OK |
| 5 números aleatórios sem conflito | OK |
| Limite de 3 Pix pendentes (rate limit) | OK |
| Confirmação de pagamento pelo servidor | OK |
| Webhook repetido não duplica | OK |
| Valor divergente recusado | OK |
| Expiração libera números | OK |
| Pix atrasado com números livres → confirmado | OK |
| Pix atrasado com número já ocupado → estorno | OK |
| Contadores de vendidos/reservados corretos | OK |
| Sorteio: 1º prêmio 12302 → número 02 | OK |
| Resultado imutável (update recusado) | OK |
| Segundo sorteio na mesma campanha bloqueado | OK |
| Ganhador público com nome mascarado | OK |
| Visitante não lê perfis | OK |
| Fallback: nenhum prêmio vendido → próximo número vendido | OK |
| Cliente edita telefone, não edita CPF; abre chamado; só marca notificação como lida | OK |

## Compra simultânea (duas sessões reais do Postgres via pg_cron)
Duas sessões começaram com 2 ms de diferença pedindo os mesmos 50 números. A sessão B reservou; a A esperou a trava e recebeu `NUMEROS_INDISPONIVEIS`. Resultado: 1 pedido, 50 números, zero duplicados.

## Backend (funções publicadas, chamadas reais por HTTP)
- `mp-webhook` sem assinatura válida → **401** e evento registrado em `payment_events`.
- `payments` sem login → **401**.

## Frontend
- Compilação completa com esbuild: sem erros.
- Prévia com dados de exemplo em navegador real (Chromium/Playwright), 390 px e 1280 px: Início, Detalhe, grade de números, confirmação, pagamento, Meus números, Painel admin, Editor. Sem erros de JavaScript.
- **Bug encontrado e corrigido:** a barra de compra e as janelas ficavam presas dentro da página por causa da animação de entrada.

## Não testado aqui (depende de você)
- **Pix real**: exige o Access Token do Mercado Pago. Sem ele o app mostra "pendente de configuração" e bloqueia participações.
- **E-mails de verificação e de recuperação de senha**: dependem do envio de e-mail do Supabase e da Site URL do domínio final.
- **Instalação PWA no aparelho** e `npm run build` no Render: rodam na publicação (este ambiente não tem acesso ao npm).
