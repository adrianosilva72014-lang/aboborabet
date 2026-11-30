-- RIFA PREMIUM — 0002: regras de negócio (reserva, pagamento, sorteio)
alter table public.campaigns add column if not exists draw_reminder_sent boolean not null default false;

-- ============ EXPIRAÇÃO DE RESERVAS ============
create or replace function public.expire_reservations(p_campaign uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare o record; n int := 0;
begin
  for o in select * from public.orders
            where status = 'pending' and expires_at < now()
              and (p_campaign is null or campaign_id = p_campaign)
            for update skip locked
  loop
    update public.orders set status = 'expired', updated_at = now() where id = o.id;
    update public.campaign_numbers set status = 'available', order_id = null, user_id = null, reserved_until = null
     where order_id = o.id and status = 'reserved';
    update public.campaigns set reserved_count = greatest(0, reserved_count - o.quantity) where id = o.campaign_id;
    perform public.notify(o.user_id, 'reservation_expired', 'Reserva expirada',
      'O prazo do Pix do pedido ' || o.code || ' terminou e os números foram liberados.', '/meus-numeros');
    n := n + 1;
  end loop;
  return n;
end $$;

-- ============ RESERVA (bloqueio transacional) ============
create or replace function public.reserve_numbers(
  p_campaign uuid, p_numbers int[] default null, p_quantity int default null, p_idempotency_key text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); c public.campaigns; p public.profiles; o public.orders;
  q int; got int[]; mins int; recent int; pend int;
begin
  if uid is null then raise exception 'NAO_AUTENTICADO'; end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 8 then raise exception 'CHAVE_IDEMPOTENCIA_INVALIDA'; end if;

  select * into o from public.orders where user_id = uid and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('order_id', o.id, 'code', o.code, 'numbers', o.numbers, 'amount_cents', o.amount_cents, 'expires_at', o.expires_at, 'status', o.status);
  end if;

  perform public.expire_reservations(p_campaign);

  select * into p from public.profiles where id = uid;
  if not found then raise exception 'PERFIL_INCOMPLETO'; end if;

  select * into c from public.campaigns where id = p_campaign;
  if not found or c.status <> 'published' then raise exception 'CAMPANHA_INDISPONIVEL'; end if;
  if c.draw_date <= now() then raise exception 'VENDAS_ENCERRADAS'; end if;
  if age(p.birth_date) < make_interval(years => c.min_age) then raise exception 'IDADE_MINIMA'; end if;

  -- limite de uso (rate limiting no servidor)
  select count(*) into recent from public.orders where user_id = uid and created_at > now() - interval '10 minutes';
  if recent >= 10 then raise exception 'MUITAS_TENTATIVAS'; end if;
  select count(*) into pend from public.orders where user_id = uid and status = 'pending';
  if pend >= 3 then raise exception 'PEDIDOS_PENDENTES'; end if;

  if p_numbers is not null and array_length(p_numbers,1) > 0 then
    select array_agg(distinct x order by x) into p_numbers from unnest(p_numbers) x;
    if exists(select 1 from unnest(p_numbers) x where x < 0 or x >= c.total_numbers) then raise exception 'NUMERO_INVALIDO'; end if;
    q := array_length(p_numbers,1);
  else
    q := coalesce(p_quantity, 0);
  end if;
  if q < 1 or q > c.max_per_order then raise exception 'QUANTIDADE_INVALIDA'; end if;

  if p_numbers is not null and array_length(p_numbers,1) > 0 then
    -- trava as linhas: quem chegar depois espera e reavalia o status
    select array_agg(number order by number) into got from (
      select number from public.campaign_numbers
       where campaign_id = c.id and number = any(p_numbers) and status = 'available'
       order by number for update) s;
    if coalesce(array_length(got,1),0) <> q then raise exception 'NUMEROS_INDISPONIVEIS'; end if;
  else
    select array_agg(number order by number) into got from (
      select number from public.campaign_numbers
       where campaign_id = c.id and status = 'available'
       order by random() limit q for update skip locked) s;
    if coalesce(array_length(got,1),0) <> q then raise exception 'NUMEROS_INSUFICIENTES'; end if;
  end if;

  select coalesce((value->>'reservation_minutes')::int, 15) into mins from public.app_settings where key = 'platform';
  insert into public.orders(campaign_id, user_id, numbers, quantity, amount_cents, idempotency_key, expires_at)
  values (c.id, uid, got, q, q * c.price_cents, p_idempotency_key, now() + make_interval(mins => mins))
  returning * into o;

  update public.campaign_numbers set status = 'reserved', order_id = o.id, user_id = uid, reserved_until = o.expires_at
   where campaign_id = c.id and number = any(got);
  update public.campaigns set reserved_count = reserved_count + q where id = c.id;

  perform public.notify(uid, 'pix_pending', 'Pix pendente',
    'Pedido ' || o.code || ': pague em até ' || mins || ' minutos para garantir seus números.', '/meus-numeros');
  perform public.audit('reserve', 'order', o.id::text, jsonb_build_object('campaign', c.id, 'qty', q));

  return jsonb_build_object('order_id', o.id, 'code', o.code, 'numbers', o.numbers, 'amount_cents', o.amount_cents, 'expires_at', o.expires_at, 'status', o.status);
end $$;

create or replace function public.cancel_order(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order and user_id = auth.uid() for update;
  if not found then raise exception 'PEDIDO_NAO_ENCONTRADO'; end if;
  if o.status <> 'pending' then raise exception 'PEDIDO_NAO_PENDENTE'; end if;
  if exists(select 1 from public.payments where order_id = o.id and status = 'approved') then raise exception 'PAGAMENTO_EM_ANDAMENTO'; end if;
  update public.orders set status = 'cancelled', updated_at = now() where id = o.id;
  update public.campaign_numbers set status = 'available', order_id = null, user_id = null, reserved_until = null
   where order_id = o.id and status = 'reserved';
  update public.campaigns set reserved_count = greatest(0, reserved_count - o.quantity) where id = o.campaign_id;
  perform public.audit('cancel', 'order', o.id::text, null);
end $$;

-- ============ CONFIRMAÇÃO DE PAGAMENTO (somente backend) ============
create or replace function public.confirm_payment(p_order uuid, p_provider_payment_id text, p_amount_cents int)
returns text language plpgsql security definer set search_path = public as $$
declare o public.orders; free int; was_pending boolean; a record;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then return 'order_not_found'; end if;
  if o.status = 'paid' then return 'already_paid'; end if;
  if o.status = 'refund_needed' then return 'refund_needed'; end if;
  if p_amount_cents <> o.amount_cents then
    perform public.audit('amount_mismatch', 'order', o.id::text, jsonb_build_object('expected', o.amount_cents, 'got', p_amount_cents, 'payment', p_provider_payment_id));
    return 'amount_mismatch';
  end if;

  was_pending := o.status = 'pending';
  if was_pending then
    update public.campaign_numbers set status = 'sold', reserved_until = null
     where order_id = o.id and status = 'reserved';
  else
    -- pagamento atrasado: só confirma se os mesmos números ainda estão livres
    select count(*) into free from (
      select 1 from public.campaign_numbers where campaign_id = o.campaign_id and number = any(o.numbers) and status = 'available' for update) s;
    if free <> o.quantity then
      update public.orders set status = 'refund_needed', updated_at = now() where id = o.id;
      perform public.audit('late_payment_conflict', 'order', o.id::text, jsonb_build_object('payment', p_provider_payment_id));
      perform public.notify(o.user_id, 'payment_review', 'Pagamento em análise',
        'Seu Pix do pedido ' || o.code || ' chegou após o prazo e os números já tinham sido liberados. Nossa equipe fará o estorno integral.', '/meus-numeros');
      for a in select id from public.profiles where role = 'admin' loop
        perform public.notify(a.id, 'admin_refund', 'Estorno necessário', 'Pedido ' || o.code || ' pago após expirar, números ocupados.', '/admin/financeiro');
      end loop;
      return 'refund_needed';
    end if;
    update public.campaign_numbers set status = 'sold', order_id = o.id, user_id = o.user_id, reserved_until = null
     where campaign_id = o.campaign_id and number = any(o.numbers);
  end if;

  update public.orders set status = 'paid', paid_at = now(), updated_at = now() where id = o.id;
  update public.campaigns set sold_count = sold_count + o.quantity,
         reserved_count = case when was_pending then greatest(0, reserved_count - o.quantity) else reserved_count end
   where id = o.campaign_id;
  perform public.notify(o.user_id, 'payment_approved', 'Pagamento aprovado',
    'Pedido ' || o.code || ' confirmado. Seus números: ' || array_to_string(o.numbers, ', ') || '.', '/meus-numeros');
  perform public.audit('payment_confirmed', 'order', o.id::text, jsonb_build_object('payment', p_provider_payment_id, 'late', not was_pending));
  return 'confirmed';
end $$;

-- ============ SORTEIO PELA LOTERIA FEDERAL ============
create or replace function public.create_draw(p_campaign uuid, p_contest text, p_contest_date date, p_results text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare c public.campaigns; k int; i int; n int; win int; why text; start int; d uuid; h text; cnt int; ord uuid; usr uuid;
begin
  if not public.is_admin() then raise exception 'SEM_PERMISSAO'; end if;
  select * into c from public.campaigns where id = p_campaign for update;
  if not found or c.status not in ('published','closed') then raise exception 'CAMPANHA_NAO_SORTEAVEL'; end if;
  if exists(select 1 from public.draws where campaign_id = c.id) then raise exception 'SORTEIO_JA_REGISTRADO'; end if;
  if coalesce(array_length(p_results,1),0) <> 5 or exists(select 1 from unnest(p_results) r where r !~ '^\d{5,6}$') then
    raise exception 'RESULTADOS_INVALIDOS: informe os 5 prêmios da Loteria Federal';
  end if;
  if length(trim(p_contest)) = 0 then raise exception 'CONCURSO_OBRIGATORIO'; end if;

  perform public.expire_reservations(c.id);
  if exists(select 1 from public.orders where campaign_id = c.id and status = 'pending') then
    raise exception 'HA_PEDIDOS_PENDENTES: encerre as vendas e aguarde os Pix pendentes expirarem';
  end if;
  update public.campaigns set status = 'closed' where id = c.id and status = 'published';

  select count(*), encode(extensions.digest(coalesce(string_agg(number::text || ':' || order_id::text, ',' order by number),''), 'sha256'), 'hex')
    into cnt, h from public.campaign_numbers where campaign_id = c.id and status = 'sold';
  if cnt = 0 then raise exception 'SEM_PARTICIPACOES_VALIDAS'; end if;

  k := length((c.total_numbers - 1)::text);
  for i in 1..5 loop
    n := right(p_results[i], k)::int;
    if n < c.total_numbers and exists(select 1 from public.campaign_numbers where campaign_id = c.id and number = n and status = 'sold') then
      win := n; why := i || 'º prêmio (' || p_results[i] || ') → últimos ' || k || ' algarismos = ' || lpad(n::text, k, '0');
      exit;
    end if;
  end loop;
  if win is null then
    start := right(p_results[1], k)::int % c.total_numbers;
    select number into win from public.campaign_numbers
     where campaign_id = c.id and status = 'sold'
     order by (number - start - 1 + c.total_numbers) % c.total_numbers limit 1;
    why := 'Nenhum dos 5 prêmios correspondeu a número vendido; vencedor é o próximo número vendido após ' || lpad(start::text, k, '0');
  end if;

  select order_id, user_id into ord, usr from public.campaign_numbers where campaign_id = c.id and number = win;
  insert into public.draws(campaign_id, modality, contest_number, contest_date, federal_results, rule, eligible_count, eligible_hash,
                           winning_number, winner_user_id, winner_order_id, explanation, created_by)
  values (c.id, c.draw_modality, trim(p_contest), p_contest_date, p_results,
          'Últimos ' || k || ' algarismos do 1º ao 5º prêmio da Loteria Federal; se nenhum vendido, próximo número vendido em ordem crescente.',
          cnt, h, win, usr, ord, why, auth.uid())
  returning id into d;
  update public.campaigns set status = 'drawn' where id = c.id;
  perform public.audit('draw_created', 'draw', d::text, jsonb_build_object('campaign', c.id, 'number', win, 'hash', h));
  return d;
end $$;

create or replace function public.publish_draw(p_draw uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d public.draws; c public.campaigns; u record;
begin
  if not public.is_admin() then raise exception 'SEM_PERMISSAO'; end if;
  select * into d from public.draws where id = p_draw;
  if not found then raise exception 'SORTEIO_NAO_ENCONTRADO'; end if;
  if d.published_at is not null then return; end if;
  update public.draws set published_at = now() where id = d.id;
  select * into c from public.campaigns where id = d.campaign_id;
  perform public.notify(d.winner_user_id, 'winner', 'Você ganhou!', 'Seu número ' || d.winning_number || ' venceu a rifa ' || c.title || '. Entraremos em contato.', '/ganhadores');
  for u in select distinct user_id from public.orders where campaign_id = d.campaign_id and status = 'paid' and user_id <> d.winner_user_id loop
    perform public.notify(u.user_id, 'result_published', 'Resultado publicado', 'Saiu o resultado da rifa ' || c.title || '.', '/ganhadores');
  end loop;
  perform public.audit('draw_published', 'draw', d.id::text, null);
end $$;

create or replace function public.notify_upcoming_draws() returns int
language plpgsql security definer set search_path = public as $$
declare c record; u record; n int := 0;
begin
  for c in select * from public.campaigns where status = 'published' and not draw_reminder_sent
            and draw_date between now() and now() + interval '24 hours' for update skip locked loop
    for u in select distinct user_id from public.orders where campaign_id = c.id and status = 'paid' loop
      perform public.notify(u.user_id, 'draw_soon', 'Sorteio próximo', 'A rifa ' || c.title || ' será sorteada em ' || to_char(c.draw_date at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI') || '.', '/meus-numeros');
    end loop;
    update public.campaigns set draw_reminder_sent = true where id = c.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ============ CONSULTAS PÚBLICAS ============
create or replace function public.public_winners() returns table(
  draw_id uuid, campaign_id uuid, campaign_slug text, title text, prize text, image text, winning_number int, digits int,
  winner_name text, contest_number text, contest_date date, federal_results text[], explanation text, eligible_count int, eligible_hash text, published_at timestamptz)
language sql stable security definer set search_path = public as $$
  select d.id, c.id, c.slug, c.title, c.prize, c.images[1], d.winning_number, length((c.total_numbers-1)::text),
         split_part(p.full_name,' ',1) || ' ' || left(split_part(p.full_name,' ',array_length(string_to_array(p.full_name,' '),1)),1) || '.',
         d.contest_number, d.contest_date, d.federal_results, d.explanation, d.eligible_count, d.eligible_hash, d.published_at
    from public.draws d join public.campaigns c on c.id = d.campaign_id join public.profiles p on p.id = d.winner_user_id
   where d.published_at is not null
   order by d.published_at desc
$$;

create or replace function public.admin_dashboard() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'SEM_PERMISSAO'; end if;
  select jsonb_build_object(
    'campaigns_total', (select count(*) from campaigns),
    'campaigns_active', (select count(*) from campaigns where status = 'published'),
    'campaigns_closed', (select count(*) from campaigns where status in ('closed','drawn','archived')),
    'participants', (select count(distinct user_id) from orders where status = 'paid'),
    'customers', (select count(*) from profiles),
    'sales_confirmed', (select count(*) from orders where status = 'paid'),
    'numbers_sold', (select coalesce(sum(quantity),0) from orders where status = 'paid'),
    'pending_payments', (select count(*) from orders where status = 'pending'),
    'refunds_needed', (select count(*) from orders where status = 'refund_needed'),
    'gross_cents', (select coalesce(sum(amount_cents),0) from orders where status = 'paid'),
    'daily', (select coalesce(jsonb_agg(x order by x->>'day'), '[]') from (
        select jsonb_build_object('day', to_char(g::date,'YYYY-MM-DD'),
          'cents', coalesce((select sum(amount_cents) from orders where status='paid' and (paid_at at time zone 'America/Sao_Paulo')::date = g::date),0)) x
          from generate_series((now() at time zone 'America/Sao_Paulo')::date - 29, (now() at time zone 'America/Sao_Paulo')::date, interval '1 day') g) s)
  ) into r;
  return r;
end $$;

-- ============ PERMISSÕES ============
revoke execute on function public.confirm_payment(uuid,text,int) from public, anon, authenticated;
grant execute on function public.confirm_payment(uuid,text,int) to service_role;
revoke execute on function public.expire_reservations(uuid) from public, anon;
revoke execute on function public.notify_upcoming_draws() from public, anon, authenticated;
revoke execute on function public.notify(uuid,text,text,text,text) from public, anon, authenticated;
revoke execute on function public.audit(text,text,text,jsonb) from public, anon, authenticated;
revoke execute on function public.reserve_numbers(uuid,int[],int,text) from public, anon;
revoke execute on function public.cancel_order(uuid) from public, anon;
revoke execute on function public.create_draw(uuid,text,date,text[]) from public, anon;
revoke execute on function public.publish_draw(uuid) from public, anon;
revoke execute on function public.admin_dashboard() from public, anon;
grant execute on function public.reserve_numbers(uuid,int[],int,text), public.cancel_order(uuid), public.create_draw(uuid,text,date,text[]),
  public.publish_draw(uuid), public.admin_dashboard(), public.expire_reservations(uuid) to authenticated;
grant execute on function public.public_winners() to anon, authenticated;

alter table public.app_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_numbers enable row level security;
alter table public.orders enable row level security;
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;
alter table public.draws enable row level security;
alter table public.notifications enable row level security;
alter table public.support_tickets enable row level security;
alter table public.audit_logs enable row level security;

create policy settings_read on public.app_settings for select using (true);
create policy settings_admin on public.app_settings for update using (public.is_admin()) with check (public.is_admin());

create policy profiles_self on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy profiles_update on public.profiles for update using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

create policy campaigns_read on public.campaigns for select using (status in ('published','closed','drawn') or public.is_admin());
create policy campaigns_insert on public.campaigns for insert with check (public.is_admin());
create policy campaigns_update on public.campaigns for update using (public.is_admin()) with check (public.is_admin());
create policy campaigns_delete on public.campaigns for delete using (public.is_admin() and status = 'draft');

create policy numbers_read on public.campaign_numbers for select using (
  exists(select 1 from public.campaigns c where c.id = campaign_id and (c.status in ('published','closed','drawn') or public.is_admin())));

create policy orders_read on public.orders for select using (user_id = auth.uid() or public.is_admin());
create policy payments_read on public.payments for select using (user_id = auth.uid() or public.is_admin());
create policy events_read on public.payment_events for select using (public.is_admin());
create policy draws_read on public.draws for select using (published_at is not null or public.is_admin());
create policy notif_read on public.notifications for select using (user_id = auth.uid());
create policy notif_update on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy tickets_read on public.support_tickets for select using (user_id = auth.uid() or public.is_admin());
create policy tickets_insert on public.support_tickets for insert with check (user_id = auth.uid() and status = 'open' and admin_reply is null);
create policy tickets_admin on public.support_tickets for update using (public.is_admin()) with check (public.is_admin());
create policy audit_read on public.audit_logs for select using (public.is_admin());

-- clientes nunca escrevem direto em tabelas sensíveis; colunas privadas ficam ocultas
revoke insert, update, delete on public.campaign_numbers, public.orders, public.payments, public.payment_events, public.draws, public.audit_logs from anon, authenticated;
revoke insert, delete on public.notifications, public.profiles from anon, authenticated;
revoke all on public.campaign_numbers from anon, authenticated;
grant select (campaign_id, number, status) on public.campaign_numbers to anon, authenticated;
revoke all on public.payments from anon, authenticated;
grant select (id, order_id, user_id, provider, provider_payment_id, status, status_detail, amount_cents, qr_code, qr_code_base64, ticket_url, expires_at, approved_at, created_at) on public.payments to authenticated;
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;
revoke update on public.profiles from anon;
revoke all on public.payment_events, public.audit_logs, public.draws from anon;
grant select on public.draws, public.payment_events, public.audit_logs to authenticated;
revoke all on public.support_tickets from anon;
revoke update on public.campaigns, public.app_settings from anon;
revoke insert, delete on public.campaigns from anon;

-- ============ STORAGE ============
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('campaign-images', 'campaign-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy "imagens admin insert" on storage.objects for insert to authenticated with check (bucket_id = 'campaign-images' and public.is_admin());
create policy "imagens admin update" on storage.objects for update to authenticated using (bucket_id = 'campaign-images' and public.is_admin());
create policy "imagens admin delete" on storage.objects for delete to authenticated using (bucket_id = 'campaign-images' and public.is_admin());

-- ============ TAREFAS AGENDADAS ============
create extension if not exists pg_cron;
select cron.schedule('rifa-expirar-reservas', '* * * * *', $cron$select public.expire_reservations(null)$cron$);
select cron.schedule('rifa-lembrete-sorteio', '*/15 * * * *', $cron$select public.notify_upcoming_draws()$cron$);
