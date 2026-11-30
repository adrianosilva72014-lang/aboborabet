create or replace function public.protect_profile() returns trigger
language plpgsql set search_path = public as $$
begin
  -- roda com o papel de quem chamou (sem security definer), então current_user é 'authenticated' para clientes
  if current_user in ('authenticated','anon') and not public.is_admin() then
    if new.role <> old.role or new.cpf <> old.cpf or new.email <> old.email or new.birth_date <> old.birth_date then
      raise exception 'CAMPO_PROTEGIDO';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
