-- RIFA PREMIUM — 0001: esquema base
create extension if not exists pgcrypto;

-- ============ CONFIGURAÇÃO GLOBAL ============
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.app_settings(key, value) values
  ('platform', '{"name":"RIFA PREMIUM","support_whatsapp":"","support_email":"","reservation_minutes":15}'),
  ('legal', '{"terms_version":"1.0","privacy_version":"1.0","min_age":18}');

-- ============ VALIDAÇÃO DE CPF ============
create or replace function public.is_valid_cpf(p text) returns boolean
language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p,''), '\D', '', 'g'); s int; r int; i int;
begin
  if length(d) <> 11 or d ~ '^(\d)\1{10}$' then return false; end if;
  s := 0; for i in 1..9 loop s := s + substr(d,i,1)::int * (11-i); end loop;
  r := (s*10) % 11; if r = 10 then r := 0; end if;
  if r <> substr(d,10,1)::int then return false; end if;
  s := 0; for i in 1..10 loop s := s + substr(d,i,1)::int * (12-i); end loop;
  r := (s*10) % 11; if r = 10 then r := 0; end if;
  return r = substr(d,11,1)::int;
end $$;

-- ============ PERFIS ============
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (length(trim(full_name)) between 5 and 120),
  cpf text not null unique check (public.is_valid_cpf(cpf)),
  phone text not null check (regexp_replace(phone,'\D','','g') ~ '^\d{10,13}$'),
  email text not null,
  birth_date date not null,
  role text not null default 'customer' check (role in ('customer','admin')),
  terms_accepted_at timestamptz not null default now(),
  terms_version text not null default '1.0',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

-- cria o perfil a partir dos metadados do cadastro (Supabase Auth)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare m jsonb := new.raw_user_meta_data;
begin
  insert into public.profiles(id, full_name, cpf, phone, email, birth_date, terms_version)
  values (new.id,
          trim(m->>'full_name'),
          regexp_replace(m->>'cpf','\D','','g'),
          regexp_replace(m->>'phone','\D','','g'),
          new.email,
          (m->>'birth_date')::date,
          coalesce(m->>'terms_version','1.0'));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- impede o cliente de mudar o próprio papel, CPF ou e-mail
create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and current_user not in ('postgres','service_role','supabase_admin') then
    if new.role <> old.role or new.cpf <> old.cpf or new.email <> old.email or new.birth_date <> old.birth_date then
      raise exception 'CAMPO_PROTEGIDO';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger profiles_protect before update on public.profiles
  for each row execute function public.protect_profile();

-- ============ CAMPANHAS ============
create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
  title text not null,
  prize text not null,
  description text not null default '',
  regulation text not null default '',
  category text not null default 'Geral',
  images text[] not null default '{}',
  price_cents int not null check (price_cents >= 1),
  total_numbers int not null check (total_numbers between 10 and 100000),
  max_per_order int not null default 200 check (max_per_order >= 1),
  min_age int not null default 18,
  draw_date timestamptz,
  draw_modality text not null default 'loteria_federal' check (draw_modality in ('loteria_federal')),
  organizer_name text not null default '',
  organizer_document text not null default '',
  organizer_contact text not null default '',
  authorization_type text not null default '',
  authorization_number text not null default '',
  compliance_confirmed_at timestamptz,
  compliance_confirmed_by uuid references auth.users(id),
  status text not null default 'draft' check (status in ('draft','published','closed','drawn','archived')),
  featured boolean not null default false,
  sold_count int not null default 0,
  reserved_count int not null default 0,
  published_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.campaigns(status, published_at desc);

-- regras para publicar (conformidade legal) e para mexer em campanha com vendas
create or replace function public.campaign_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare has_sales boolean;
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    select exists(select 1 from public.orders where campaign_id = new.id and status in ('pending','paid')) into has_sales;
    if has_sales and (new.total_numbers <> old.total_numbers or new.price_cents <> old.price_cents or new.draw_modality <> old.draw_modality) then
      raise exception 'CAMPANHA_COM_VENDAS: quantidade, valor e modalidade não podem mudar após a primeira reserva';
    end if;
    if new.total_numbers <> old.total_numbers then
      delete from public.campaign_numbers where campaign_id = new.id;
      insert into public.campaign_numbers(campaign_id, number) select new.id, g from generate_series(0, new.total_numbers-1) g;
    end if;
    if old.status = 'drawn' and new.status not in ('drawn','archived') then
      raise exception 'CAMPANHA_SORTEADA';
    end if;
  end if;
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    if length(trim(new.regulation)) < 200 then raise exception 'PUBLICACAO_BLOQUEADA: regulamento ausente ou curto demais'; end if;
    if new.draw_date is null or new.draw_date < now() then raise exception 'PUBLICACAO_BLOQUEADA: data do sorteio inválida'; end if;
    if length(trim(new.organizer_name)) < 3 or length(regexp_replace(new.organizer_document,'\D','','g')) not in (11,14) then
      raise exception 'PUBLICACAO_BLOQUEADA: identificação do organizador incompleta'; end if;
    if length(trim(new.authorization_type)) < 3 or length(trim(new.authorization_number)) < 3 then
      raise exception 'PUBLICACAO_BLOQUEADA: informe a autorização aplicável (órgão e número)'; end if;
    if new.compliance_confirmed_at is null then raise exception 'PUBLICACAO_BLOQUEADA: confirmação de conformidade legal pendente'; end if;
    if coalesce(array_length(new.images,1),0) = 0 then raise exception 'PUBLICACAO_BLOQUEADA: adicione ao menos uma foto'; end if;
    new.published_at := coalesce(new.published_at, now());
  end if;
  return new;
end $$;
create trigger campaigns_guard before insert or update on public.campaigns
  for each row execute function public.campaign_guard();

-- ============ NÚMEROS ============
create table public.campaign_numbers (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  number int not null,
  status text not null default 'available' check (status in ('available','reserved','sold')),
  order_id uuid,
  user_id uuid references auth.users(id),
  reserved_until timestamptz,
  primary key (campaign_id, number)
);
create index on public.campaign_numbers(campaign_id, status);
create index on public.campaign_numbers(order_id);

create or replace function public.campaign_numbers_seed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.campaign_numbers(campaign_id, number)
  select new.id, g from generate_series(0, new.total_numbers-1) g;
  return new;
end $$;
create trigger campaigns_seed after insert on public.campaigns
  for each row execute function public.campaign_numbers_seed();

-- ============ PEDIDOS E PAGAMENTOS ============
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)),
  campaign_id uuid not null references public.campaigns(id),
  user_id uuid not null references auth.users(id),
  numbers int[] not null,
  quantity int not null,
  amount_cents int not null,
  status text not null default 'pending' check (status in ('pending','paid','expired','cancelled','refund_needed')),
  idempotency_key text not null,
  expires_at timestamptz not null,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);
create index on public.orders(user_id, created_at desc);
create index on public.orders(status, expires_at);
create index on public.orders(campaign_id, status);
alter table public.campaign_numbers add constraint campaign_numbers_order_fk foreign key (order_id) references public.orders(id) on delete set null;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  user_id uuid not null references auth.users(id),
  provider text not null default 'mercadopago',
  provider_payment_id text unique,
  status text not null default 'pending',
  status_detail text,
  amount_cents int not null,
  qr_code text,
  qr_code_base64 text,
  ticket_url text,
  expires_at timestamptz,
  approved_at timestamptz,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.payments(order_id);
create index on public.payments(status);

create table public.payment_events (
  id bigint generated always as identity primary key,
  provider text not null default 'mercadopago',
  request_id text,
  topic text,
  resource_id text,
  signature_valid boolean not null,
  payload jsonb,
  result text,
  created_at timestamptz not null default now()
);

-- ============ SORTEIOS ============
create table public.draws (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null unique references public.campaigns(id),
  modality text not null,
  contest_number text not null,
  contest_date date not null,
  federal_results text[] not null,
  rule text not null,
  eligible_count int not null,
  eligible_hash text not null,
  winning_number int not null,
  winner_user_id uuid not null references auth.users(id),
  winner_order_id uuid not null references public.orders(id),
  explanation text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  published_at timestamptz
);

-- resultados são imutáveis: só é permitido publicar uma vez
create or replace function public.draws_immutable() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'RESULTADO_IMUTAVEL'; end if;
  if (to_jsonb(new) - 'published_at') <> (to_jsonb(old) - 'published_at')
     or (old.published_at is not null and new.published_at is distinct from old.published_at) then
    raise exception 'RESULTADO_IMUTAVEL';
  end if;
  return new;
end $$;
create trigger draws_lock before update or delete on public.draws
  for each row execute function public.draws_immutable();

-- ============ NOTIFICAÇÕES, ATENDIMENTO, AUDITORIA ============
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null default '',
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications(user_id, created_at desc);

create table public.support_tickets (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null check (length(subject) between 3 and 120),
  message text not null check (length(message) between 5 and 4000),
  status text not null default 'open' check (status in ('open','answered','closed')),
  admin_reply text,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor uuid,
  action text not null,
  entity text not null,
  entity_id text,
  data jsonb,
  created_at timestamptz not null default now()
);
create or replace function public.audit_immutable() returns trigger language plpgsql as $$
begin raise exception 'AUDITORIA_IMUTAVEL'; end $$;
create trigger audit_lock before update or delete on public.audit_logs
  for each row execute function public.audit_immutable();

create or replace function public.audit(p_action text, p_entity text, p_id text, p_data jsonb default null)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_logs(actor, action, entity, entity_id, data) values (auth.uid(), p_action, p_entity, p_id, p_data);
$$;

create or replace function public.notify(p_user uuid, p_type text, p_title text, p_body text, p_link text default null)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications(user_id, type, title, body, link) values (p_user, p_type, p_title, p_body, p_link);
$$;

-- auditoria automática de campanhas
create or replace function public.campaign_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare ch jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, to_jsonb(new)->k) into ch from jsonb_object_keys(to_jsonb(new)) k
     where to_jsonb(new)->k is distinct from to_jsonb(old)->k and k not in ('updated_at','sold_count','reserved_count');
    if ch is null then return new; end if;
  end if;
  perform public.audit(lower(tg_op), 'campaign', new.id::text,
    jsonb_build_object('status', new.status, 'title', new.title, 'changed', ch));
  return new;
end $$;
create trigger campaigns_audit after insert or update on public.campaigns
  for each row execute function public.campaign_audit();
