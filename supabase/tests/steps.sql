begin;
insert into auth.users(id,email) values
 ('60000000-0000-4000-8000-000000000001','a@example.invalid'),('60000000-0000-4000-8000-000000000002','b@example.invalid');
insert into forge_private.members(uid,id,username,admin) overriding system value values
 ('60000000-0000-4000-8000-000000000001',601,'StepsA',false),('60000000-0000-4000-8000-000000000002',602,'StepsB',false);
set local role anon;
do $$ begin
 begin perform public.forge_steps_list(7); raise exception 'expuesta a anónimo'; exception when insufficient_privilege then null; end;
 begin perform public.forge_steps_sync('[]'); raise exception 'expuesta a anónimo'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','60000000-0000-4000-8000-000000000001',true);
do $$ declare r jsonb; begin
 perform public.forge_steps_sync(jsonb_build_array(jsonb_build_object('date',current_date::text,'steps',5000)));
 perform public.forge_steps_sync(jsonb_build_array(jsonb_build_object('date',current_date::text,'steps',3000)));
 r:=public.forge_steps_list(7);
 if (r->0->>'steps')::int<>5000 then raise exception 'Un valor menor redujo los pasos: %',r; end if;
 begin perform public.forge_steps_sync(jsonb_build_array(jsonb_build_object('date',current_date::text,'steps',-1))); raise exception 'aceptó negativos'; exception when check_violation then null; end;
 begin select count(*) from forge_private.step_days; raise exception 'acceso directo a tabla'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','60000000-0000-4000-8000-000000000002',true);
do $$ begin
 if jsonb_array_length(public.forge_steps_list(7))<>0 then raise exception 'Fuga de pasos entre usuarios'; end if;
end $$;
rollback;
