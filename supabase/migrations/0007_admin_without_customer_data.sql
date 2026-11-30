-- administradores não precisam de CPF/telefone/nascimento (não compram); clientes continuam obrigados
alter table public.profiles alter column cpf drop not null, alter column phone drop not null, alter column birth_date drop not null;
alter table public.profiles add constraint profiles_customer_data check (role = 'admin' or (cpf is not null and phone is not null and birth_date is not null));
alter table public.profiles drop constraint profiles_cpf_check;
alter table public.profiles add constraint profiles_cpf_check check (cpf is null or public.is_valid_cpf(cpf));

-- cadastro sem os dados obrigatórios não cria perfil (a conta fica sem acesso a compras)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare m jsonb := new.raw_user_meta_data;
begin
  if coalesce(m->>'cpf','') = '' then return new; end if;
  insert into public.profiles(id, full_name, cpf, phone, email, birth_date, terms_version)
  values (new.id, trim(m->>'full_name'), regexp_replace(m->>'cpf','\D','','g'), regexp_replace(m->>'phone','\D','','g'),
          new.email, (m->>'birth_date')::date, coalesce(m->>'terms_version','1.0'));
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
