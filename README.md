# FELLINAS RIFA

Plataforma de rifas online: app mobile-first (PWA instalável) preto e dourado, banco Supabase com RLS, Pix real pelo Mercado Pago e sorteio pela Loteria Federal com registro imutável.

## Arquitetura

```
app/                      Frontend — React 18 + TypeScript + Tailwind + Vite (PWA)
  src/config.ts           Configuração global (nome da plataforma, chaves públicas)
  src/lib/                Supabase, autenticação, formatação, mensagens de erro
  src/components/         Layout (barra inferior), cards, grade de números, UI
  src/pages/              Início, Rifas, Detalhe, Pagamento, Meus números, Ganhadores, Perfil, Login/Cadastro
  src/pages/admin/        Painel, Campanhas, Clientes, Financeiro, Sorteios, Atendimento, Auditoria, Configurações
supabase/migrations/      SQL completo (tabelas, RLS, regras de negócio, cron)
supabase/functions/       Backend (Edge Functions em TypeScript/Deno)
  payments/               cria Pix, consulta status, concilia, estorna  (exige login)
  mp-webhook/             recebe notificações do Mercado Pago (valida assinatura)
supabase/tests/           teste integrado do banco
render.yaml               publicação gratuita no Render (site estático)
```

**Por que Edge Functions em vez de um servidor Node separado:** é o mesmo TypeScript, roda 24h sem "dormir" (o plano grátis do Render dorme e atrasaria webhooks), não tem custo e já fica dentro do Supabase, perto do banco. Os segredos (token do Mercado Pago) ficam só lá.

### Projeto Supabase
- Projeto: `rifa-premium` (`byjcknmrprwiyswgklda`, região São Paulo)
- URL: `https://byjcknmrprwiyswgklda.supabase.co`
- Webhook: `https://byjcknmrprwiyswgklda.supabase.co/functions/v1/mp-webhook`

## Como o dinheiro e os números são protegidos

1. Cliente escolhe números → `reserve_numbers()` no banco trava as linhas (`SELECT … FOR UPDATE`). Quem chega depois espera e recebe "indisponível". Testado com duas sessões simultâneas.
2. Reserva de 30 minutos (mínimo aceito pelo Pix do Mercado Pago). Uma tarefa agendada (pg_cron) libera reservas vencidas a cada minuto.
3. A função `payments` cria a cobrança no Mercado Pago com `X-Idempotency-Key` = id do pedido (nunca duplica).
4. O Mercado Pago chama o webhook → assinatura `x-signature` validada (HMAC-SHA256) → o servidor **reconsulta o pagamento direto no Mercado Pago** → só então `confirm_payment()` marca os números como vendidos.
5. `confirm_payment()` só pode ser executada pelo servidor (service role), é idempotente e confere o valor.
6. Pix pago depois do prazo: confirma se os números ainda estiverem livres; senão marca **estorno necessário** e avisa o admin (botão "Estornar" chama a API de reembolso).
7. Conciliação: botão no Financeiro reconsulta todas as cobranças dos últimos 7 dias; a tela de pagamento consulta a cada 5 s.
8. Sem token configurado o sistema mostra "pagamento pendente de configuração" e **bloqueia novas participações**. Nada é simulado.

## Sorteio
Modalidade Loteria Federal: últimos N algarismos do 1º prêmio (N = dígitos da quantidade de números). Se não vendido, 2º prêmio… até o 5º; se nenhum, próximo número vendido em ordem crescente. O registro guarda concurso, data, os 5 prêmios, a explicação e um hash SHA-256 da lista de números pagos. **Não pode ser alterado nem apagado** (trava no banco). A lista pública mostra só primeiro nome + inicial (LGPD).

## Conformidade
O banco **recusa publicar** campanha sem: regulamento (≥200 caracteres), organizador com CPF/CNPJ, órgão e número da autorização, data do sorteio futura, ao menos uma foto e a confirmação de conformidade marcada pelo admin. Idade mínima de 18 anos verificada no cadastro e na reserva. Termos e Política de privacidade são modelos e devem ser revisados por um advogado.

## Publicação

### 1. Banco e backend — já feitos
Migrations aplicadas e funções publicadas no projeto acima.

### 2. Primeiro administrador
Cadastre-se no app normalmente, confirme o e-mail e rode no SQL Editor do Supabase:
```sql
update public.profiles set role = 'admin' where email = 'SEU-EMAIL';
```

### 3. Mercado Pago (quando tiver a conta)
1. mercadopago.com.br/developers → Suas integrações → Criar aplicação (pagamentos online / Checkout Transparente).
2. Cadastre uma chave Pix na conta Mercado Pago.
3. Supabase → Edge Functions → Secrets → adicione `MP_ACCESS_TOKEN` (Access Token **de produção**).
4. Mercado Pago → Webhooks → URL acima, evento **Pagamentos** → copie a assinatura secreta para o segredo `MP_WEBHOOK_SECRET`.
5. Faça um Pix de teste de valor baixo numa campanha publicada e confira no Financeiro.

### 4. Site (Render, grátis)
1. Suba esta pasta num repositório do GitHub.
2. Render → New → Blueprint → escolha o repositório (usa o `render.yaml`).
3. Supabase → Authentication → URL Configuration: em **Site URL** coloque o endereço do Render e adicione `https://SEU-SITE/**` em Redirect URLs (senão os links de confirmação e de nova senha voltam para o lugar errado).
4. Opcional: segredo `APP_ORIGIN=https://SEU-SITE` para restringir o CORS das funções.

### Desenvolvimento local
```bash
cd app && cp .env.example .env && npm install && npm run dev
```

## Testes executados
Ver `supabase/tests/RESULTADOS.md`.
