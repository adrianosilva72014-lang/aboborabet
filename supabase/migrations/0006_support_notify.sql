-- avisa o cliente quando o atendimento responde
create or replace function public.ticket_replied() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.admin_reply is not null and new.admin_reply is distinct from old.admin_reply then
    perform public.notify(new.user_id, 'support_reply', 'Atendimento respondeu', left(new.admin_reply, 140), '/perfil/atendimento');
  end if;
  return new;
end $$;
create trigger tickets_replied after update on public.support_tickets for each row execute function public.ticket_replied();
revoke execute on function public.ticket_replied() from public, anon, authenticated;
