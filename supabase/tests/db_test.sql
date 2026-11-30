-- Teste integrado do banco. Roda tudo e no fim lança uma exceção com o relatório,
-- o que desfaz (rollback) todos os dados de teste.
do $test$
declare
  a uuid := gen_random_uuid(); u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid();
  camp uuid; r jsonb; o1 uuid; o2 uuid; o3 uuid; o4 uuid; res text; cnt int; log text := ''; ok int := 0; bad int := 0; d uuid; free_n int;
begin
  -- 1) cadastro
  insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (a, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','admin@teste.dev',
          '{"full_name":"Admin Teste","cpf":"466.066.744-84","phone":"(11) 99999-0000","birth_date":"1990-01-01"}', now(), now()),
         (u1, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','u1@teste.dev',
          '{"full_name":"Maria Souza","cpf":"99121063508","phone":"21988887777","birth_date":"1995-05-05"}', now(), now()),
         (u2, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','u2@teste.dev',
          '{"full_name":"Joao Pereira","cpf":"82908148366","phone":"31977776666","birth_date":"2000-02-02"}', now(), now());
  select count(*) into cnt from public.profiles where id in (a,u1,u2);
  if cnt = 3 then ok := ok+1; log := log || E'\nOK  cadastro cria 3 perfis'; else bad := bad+1; log := log || E'\nERR cadastro'; end if;

  begin
    insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data) values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000','authenticated','authenticated','x@teste.dev',
      '{"full_name":"Cpf Invalido","cpf":"11111111111","phone":"11999990000","birth_date":"1990-01-01"}');
    bad := bad+1; log := log || E'\nERR CPF inválido aceito';
  exception when others then ok := ok+1; log := log || E'\nOK  CPF inválido recusado';
  end;
  update public.profiles set role = 'admin' where id = a;

  -- 2) admin cria campanha (rascunho)
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.campaigns(slug, title, prize, price_cents, total_numbers, max_per_order, draw_date)
  values ('moto-teste','Moto Teste','Moto 0 km', 1000, 100, 50, now() + interval '7 days') returning id into camp;
  select count(*) into cnt from public.campaign_numbers where campaign_id = camp;
  if cnt = 100 then ok := ok+1; log := log || E'\nOK  100 números gerados'; else bad := bad+1; log := log || E'\nERR números: '||cnt; end if;

  begin
    update public.campaigns set status = 'published' where id = camp;
    bad := bad+1; log := log || E'\nERR publicou sem conformidade';
  exception when others then ok := ok+1; log := log || E'\nOK  publicação bloqueada: ' || left(sqlerrm, 70);
  end;
  update public.campaigns set regulation = repeat('Regulamento de teste. ', 12), organizer_name = 'Org Teste', organizer_document = '12.345.678/0001-90',
         authorization_type = 'SPA/MF', authorization_number = 'CA 01.234/2026', compliance_confirmed_at = now(), compliance_confirmed_by = a,
         images = array['https://exemplo/img.jpg'], status = 'published' where id = camp;
  ok := ok+1; log := log || E'\nOK  publicação com requisitos completos';

  -- 3) cliente U1 reserva
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role','authenticated')::text, true);
  r := public.reserve_numbers(camp, array[1,2,3], null, 'chave-u1-0001'); o1 := (r->>'order_id')::uuid;
  if (r->>'amount_cents')::int = 3000 then ok := ok+1; log := log || E'\nOK  reserva [1,2,3] = R$30'; else bad := bad+1; log := log || E'\nERR valor'; end if;
  r := public.reserve_numbers(camp, array[1,2,3], null, 'chave-u1-0001');
  if (r->>'order_id')::uuid = o1 then ok := ok+1; log := log || E'\nOK  idempotência (mesma chave = mesmo pedido)'; else bad := bad+1; log := log || E'\nERR idempotência'; end if;

  begin
    perform public.confirm_payment(o1, 'fake', 3000);
    bad := bad+1; log := log || E'\nERR cliente confirmou pagamento';
  exception when insufficient_privilege then ok := ok+1; log := log || E'\nOK  cliente não pode confirmar pagamento';
  end;
  begin
    perform user_id from public.campaign_numbers limit 1;
    bad := bad+1; log := log || E'\nERR cliente leu user_id dos números';
  exception when insufficient_privilege then ok := ok+1; log := log || E'\nOK  coluna user_id dos números protegida';
  end;
  begin
    update public.profiles set role = 'admin' where id = u1;
    bad := bad+1; log := log || E'\nERR cliente virou admin';
  exception when others then ok := ok+1; log := log || E'\nOK  cliente não pode virar admin';
  end;
  begin
    insert into public.campaigns(slug,title,prize,price_cents,total_numbers) values ('hack','x','x',1,10);
    bad := bad+1; log := log || E'\nERR cliente criou campanha';
  exception when others then ok := ok+1; log := log || E'\nOK  cliente não cria campanha';
  end;

  -- 4) U2 tenta número já reservado
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role','authenticated')::text, true);
  begin
    perform public.reserve_numbers(camp, array[3,4], null, 'chave-u2-0001');
    bad := bad+1; log := log || E'\nERR número duplicado vendido';
  exception when others then ok := ok+1; log := log || E'\nOK  número 3 bloqueado para U2: ' || sqlerrm;
  end;
  select count(*) into cnt from public.orders where id = o1;
  if cnt = 0 then ok := ok+1; log := log || E'\nOK  U2 não enxerga pedido de U1'; else bad := bad+1; log := log || E'\nERR RLS pedidos'; end if;
  r := public.reserve_numbers(camp, null, 5, 'chave-u2-0002'); o2 := (r->>'order_id')::uuid;
  if not (r->'numbers') ?| array['1','2','3'] and jsonb_array_length(r->'numbers') = 5 then ok := ok+1; log := log || E'\nOK  5 aleatórios sem conflito: ' || (r->>'numbers'); else bad := bad+1; log := log || E'\nERR aleatórios'; end if;
  r := public.reserve_numbers(camp, array[50], null, 'chave-u2-0003'); o3 := (r->>'order_id')::uuid;
  begin
    perform public.reserve_numbers(camp, array[60], null, 'chave-u2-0004');
    perform public.reserve_numbers(camp, array[61], null, 'chave-u2-0005');
    bad := bad+1; log := log || E'\nERR limite de pendentes';
  exception when others then ok := ok+1; log := log || E'\nOK  limite de 3 Pix pendentes: ' || sqlerrm;
  end;

  -- 5) backend (service role) confirma pagamentos
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  res := public.confirm_payment(o1, 'mp-1', 3000);
  if res = 'confirmed' then ok := ok+1; log := log || E'\nOK  pagamento U1 confirmado'; else bad := bad+1; log := log || E'\nERR confirmar: '||res; end if;
  res := public.confirm_payment(o1, 'mp-1', 3000);
  if res = 'already_paid' then ok := ok+1; log := log || E'\nOK  webhook repetido não duplica'; else bad := bad+1; log := log || E'\nERR duplicado: '||res; end if;
  res := public.confirm_payment(o2, 'mp-2', 1);
  if res = 'amount_mismatch' then ok := ok+1; log := log || E'\nOK  valor divergente recusado'; else bad := bad+1; log := log || E'\nERR valor divergente: '||res; end if;

  -- 6) expiração + pagamento atrasado
  update public.orders set expires_at = now() - interval '1 minute' where id in (o2, o3);
  cnt := public.expire_reservations(camp);
  select count(*) into free_n from public.campaign_numbers where order_id in (o2,o3);
  if cnt >= 2 and free_n = 0 then ok := ok+1; log := log || E'\nOK  reservas expiradas liberam números'; else bad := bad+1; log := log || E'\nERR expiração'; end if;
  res := public.confirm_payment(o2, 'mp-2', 5000);
  if res = 'confirmed' then ok := ok+1; log := log || E'\nOK  Pix atrasado com números livres é aceito'; else bad := bad+1; log := log || E'\nERR atrasado: '||res; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.reserve_numbers(camp, array[50], null, 'chave-u1-0002'); o4 := (r->>'order_id')::uuid;
  execute 'reset role';
  res := public.confirm_payment(o3, 'mp-3', 1000);
  if res = 'refund_needed' then ok := ok+1; log := log || E'\nOK  Pix atrasado com número ocupado → estorno'; else bad := bad+1; log := log || E'\nERR conflito: '||res; end if;
  res := public.confirm_payment(o4, 'mp-4', 1000);

  select sold_count, reserved_count into cnt, free_n from public.campaigns where id = camp;
  if cnt = 9 and free_n = 0 then ok := ok+1; log := log || E'\nOK  contadores: 9 vendidos, 0 reservados'; else bad := bad+1; log := log || E'\nERR contadores ' || cnt || '/' || free_n; end if;

  -- 7) sorteio pela Loteria Federal
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  d := public.create_draw(camp, '6012', current_date, array['12302','99999','55598','44497','33396']);
  select count(*) into cnt from public.draws where id = d and winning_number = 2 and winner_user_id = u1;
  if cnt = 1 then ok := ok+1; log := log || E'\nOK  1º prêmio 12302 → número 02 (U1)'; else bad := bad+1; log := log || E'\nERR sorteio'; end if;
  begin
    update public.draws set winning_number = 7 where id = d;
    bad := bad+1; log := log || E'\nERR resultado alterado';
  exception when others then ok := ok+1; log := log || E'\nOK  resultado imutável';
  end;
  begin
    perform public.create_draw(camp, '6013', current_date, array['00001','00002','00003','00004','00005']);
    bad := bad+1; log := log || E'\nERR sorteio duplicado';
  exception when others then ok := ok+1; log := log || E'\nOK  segundo sorteio bloqueado';
  end;
  perform public.publish_draw(d);
  execute 'set local role anon';
  perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
  select count(*) into cnt from public.public_winners() where draw_id = d and winner_name = 'Maria S.';
  if cnt = 1 then ok := ok+1; log := log || E'\nOK  ganhador público com nome mascarado (Maria S.)'; else bad := bad+1; log := log || E'\nERR ganhadores'; end if;
  select count(*) into cnt from public.profiles;
  if cnt = 0 then ok := ok+1; log := log || E'\nOK  visitante não lê perfis'; else bad := bad+1; log := log || E'\nERR perfis expostos'; end if;
  execute 'reset role';

  -- 8) sorteio com fallback (nenhum prêmio vendido)
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.campaigns(slug, title, prize, price_cents, total_numbers, draw_date, regulation, organizer_name, organizer_document,
     authorization_type, authorization_number, compliance_confirmed_at, images, status)
  values ('fallback-teste','Fallback','Pix', 500, 100, now()+interval '1 day', repeat('Regulamento de teste. ',12), 'Org', '12345678000190',
     'SPA/MF','CA 9', now(), array['x'], 'published') returning id into camp;
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role','authenticated')::text, true);
  r := public.reserve_numbers(camp, array[40, 90], null, 'chave-u2-fb01');
  execute 'reset role';
  perform public.confirm_payment((r->>'order_id')::uuid, 'mp-fb', 1000);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  d := public.create_draw(camp, '6014', current_date, array['10055','20011','30012','40013','50014']);
  select count(*) into cnt from public.draws where id = d and winning_number = 90;
  if cnt = 1 then ok := ok+1; log := log || E'\nOK  fallback: após 55 o próximo vendido é 90'; else bad := bad+1; log := log || E'\nERR fallback'; end if;
  execute 'reset role';

  raise exception 'RELATORIO % ok, % falhas%', ok, bad, log;
end $test$;
