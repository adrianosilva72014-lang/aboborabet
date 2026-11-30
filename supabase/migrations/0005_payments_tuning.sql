-- Pix do Mercado Pago exige no mínimo 30 minutos de validade
update public.app_settings set value = jsonb_set(value, '{reservation_minutes}', '30') where key = 'platform';
alter table public.orders drop constraint orders_status_check;
alter table public.orders add constraint orders_status_check check (status in ('pending','paid','expired','cancelled','refund_needed','refunded'));

create or replace function public.mark_refunded(p_order uuid, p_refund_id text) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or o.status <> 'refund_needed' then raise exception 'PEDIDO_NAO_ESTORNAVEL'; end if;
  update public.orders set status = 'refunded', updated_at = now() where id = o.id;
  perform public.notify(o.user_id, 'refunded', 'Estorno realizado', 'O valor do pedido ' || o.code || ' foi devolvido pelo Pix.', '/meus-numeros');
  perform public.audit('refunded', 'order', o.id::text, jsonb_build_object('refund', p_refund_id));
end $$;
revoke execute on function public.mark_refunded(uuid,text) from public, anon, authenticated;
grant execute on function public.mark_refunded(uuid,text) to service_role;
