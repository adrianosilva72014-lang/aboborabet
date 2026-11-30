alter function public.is_valid_cpf(text) set search_path = public;
alter function public.draws_immutable() set search_path = public;
alter function public.audit_immutable() set search_path = public;
revoke execute on function public.campaign_audit(), public.campaign_guard(), public.campaign_numbers_seed(), public.handle_new_user(), public.protect_profile() from public, anon, authenticated;
revoke execute on function public.expire_reservations(uuid) from authenticated;
-- Os avisos restantes do linter são intencionais: reserve_numbers, cancel_order, create_draw, publish_draw,
-- admin_dashboard e public_winners são a API pública e checam permissão internamente. is_admin é usada pelas políticas RLS.
