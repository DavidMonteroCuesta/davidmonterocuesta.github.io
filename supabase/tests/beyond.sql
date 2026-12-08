begin;
insert into auth.users(id,email) values
 ('50000000-0000-4000-8000-000000000001','beyond-a@example.invalid'),
 ('50000000-0000-4000-8000-000000000002','beyond-b@example.invalid'),
 ('50000000-0000-4000-8000-000000000003','beyond-c@example.invalid');
insert into forge_private.members(uid,id,username,profile) overriding system value values
 ('50000000-0000-4000-8000-000000000001',51,'Atenea','{"discoverable":true,"relative":true,"visibility":{"achievements":"friends"}}'),
 ('50000000-0000-4000-8000-000000000002',52,'Atlas','{"discoverable":true,"relative":true}'),
 ('50000000-0000-4000-8000-000000000003',53,'Nyx','{"discoverable":true}');
insert into forge_private.friends(sender,recipient,accepted) values
 ('50000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002',true);
update forge_beyond.release_config set installed=forge_ranked.today()-7;
create temp table fixture(id text primary key,value jsonb);
grant all on pg_temp.fixture to authenticated;
create function pg_temp.beyond_workout(offset_days int,kg numeric,extra jsonb default '{}') returns jsonb language sql stable as $$
 select jsonb_build_object('name','Sesión de prueba','started',((now() at time zone 'Europe/Madrid')::date-offset_days+time '09:00') at time zone 'Europe/Madrid',
  'ended',((now() at time zone 'Europe/Madrid')::date-offset_days+time '10:00') at time zone 'Europe/Madrid','bodyWeight',82,
  'exercises',jsonb_build_array(jsonb_build_object('id','bench','exercise',(select detail from public.forge_catalog where id='ex-003'),
  'sets',jsonb_build_array(jsonb_build_object('id','serie','weight',kg,'reps',6,'done',true)))))||extra
$$;

do $$
begin
 if exists(select from pg_tables where schemaname='forge_beyond' and not rowsecurity) then raise exception 'Tablas sin RLS'; end if;
 if (select count(*) from forge_beyond.cosmetics where kind='banner')<>20
   or (select count(*) from forge_ranked.titles where id like 'duel-%')<>12 then raise exception 'Catálogo Beyond incompleto'; end if;
 if has_function_privilege('anon','public.forge_duels(text,jsonb)','execute')
   or has_function_privilege('anon','public.forge_sharing(text,jsonb)','execute')
   or has_function_privilege('anon','public.forge_cosmetics(text,jsonb)','execute')
   or has_schema_privilege('authenticated','forge_beyond','usage') then raise exception 'Privilegios Beyond incorrectos'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
do $$
declare today text:=(now() at time zone 'Europe/Madrid')::date::text; result jsonb;
begin
 result:=public.forge_write('recovery',today,jsonb_build_object('date',today,'sleep',7.5,'energy',4,'soreness','{"quads":2}'::jsonb),0);
 if result->'data'->'sleep'<>'7.5' then raise exception 'Diario perdió el decimal'; end if;
 begin
  perform public.forge_write('recovery',today,jsonb_build_object('date',today,'energy',9),1);
  raise exception 'Escala inválida aceptada';
 exception when sqlstate 'PT422' then null;
 end;
 perform public.forge_write('recovery',today,jsonb_build_object('date',today,'energy',5),1);
 perform public.forge_write('exercise','custom-press','{"id":"custom-press","name":"Press privado","mode":"total","group":"Pecho","equipment":"Barra","side":"Bilateral","notes":"no se comparte"}',0);
 perform public.forge_write('routine','private-routine','{"name":"Fuerza","description":"Descripción compartible","notes":"privada","exercises":[{"exerciseId":"custom-press","sets":3,"reps":8,"rest":90,"weight":50,"note":"privada"}]}',0);
 perform public.forge_write('program','private-program',jsonb_build_object('name','Bloque de fuerza','status','active','start',today,
   'notes','privada','weeks','[{"kg":5,"slots":[{"id":"bench-day","day":0,"routine":"private-routine"},{"id":"rest","day":1}]}]'::jsonb),0);
 begin
  perform public.forge_write('program','bad-program','{"name":"Inválido","status":"active","weeks":[{"slots":[{"id":"same","day":7}]}]}',0);
  raise exception 'Día inválido aceptado';
 exception when sqlstate 'PT422' then null;
 end;
 result:=public.forge_sharing('send','{"friend":52,"source":"private-program","kind":"program"}');
 insert into pg_temp.fixture values('share',result);
 result:=public.forge_duels('create','{"friend":52,"days":7,"mode":"goals","scope":"global","subject":"global","name":"Primera ronda","target":2}');
 insert into pg_temp.fixture values('duel',result);
end $$;

select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000003',true);
do $$
begin
 if exists(select from public.forge_records where kind in ('program','recovery')) then raise exception 'Se filtraron registros privados'; end if;
 if jsonb_array_length(public.forge_sharing())<>0 or jsonb_array_length(public.forge_duels())<>0 then raise exception 'Se filtraron duelos o envíos'; end if;
 begin
  perform public.forge_duels('detail',jsonb_build_object('id',(select value->>'id' from pg_temp.fixture where id='duel')));
  raise exception 'Duelo ajeno accesible';
 exception when sqlstate 'PT404' then null;
 end;
 begin
  perform public.forge_sharing('detail',jsonb_build_object('id',(select value->>'id' from pg_temp.fixture where id='share')));
  raise exception 'Envío ajeno accesible';
 exception when sqlstate 'PT404' then null;
 end;
end $$;

select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000002',true);
do $$
declare packed jsonb; shared_id text:=(select value->>'id' from pg_temp.fixture where id='share');
 args jsonb:=jsonb_build_object('id',shared_id); receipt jsonb; rival jsonb;
begin
 packed:=public.forge_sharing('detail',args);
 if packed->'payload' ? 'notes' or packed::text like '%"weight"%' or packed::text like '%custom-press%' or packed::text like '%no se comparte%' then
  raise exception 'El envío contiene datos privados o cargas sin permiso'; end if;
 if public.forge_sharing('accept',args)->>'status'<>'accepted' then raise exception 'Aceptación no persistida'; end if;
 receipt:=public.forge_sharing('import',args);
 if receipt<>public.forge_sharing('import',args) then raise exception 'La importación creó duplicados'; end if;
 if (select count(*) from public.forge_records where kind='exercise' and data->>'name'='Press privado')<>1
   or (select count(*) from public.forge_records where kind='program' and id<> 'private-program')<>1 then raise exception 'Importación incompleta'; end if;
 rival:=public.forge_duels('accept',jsonb_build_object('id',(select value->>'id' from pg_temp.fixture where id='duel')));
 if rival->>'state'<>'scheduled' then raise exception 'Se esperaba un duelo programado'; end if;
 perform public.forge_write('workout','b-day-1',pg_temp.beyond_workout(1,65),0);
 perform public.forge_write('workout','b-day-2',pg_temp.beyond_workout(2,70),0);
end $$;
reset role;
update forge_beyond.duels set starts=forge_ranked.today()-duration,ends=forge_ranked.today() where name='Primera ronda';
set constraints all immediate;

set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
select public.forge_write('workout','a-day-1',pg_temp.beyond_workout(1,70),0)->>'revision';
do $$
declare duel_id jsonb:=jsonb_build_object('id',(select value->>'id' from pg_temp.fixture where id='duel'));
 detail jsonb; mission jsonb; points jsonb; today text:=(now() at time zone 'Europe/Madrid')::date::text; cosmetics jsonb;
begin
 detail:=public.forge_duels('detail',duel_id);
 if detail->>'state'<>'finished' or detail->>'outcome'<>'loss' or (detail->'b'->>'score')::numeric<=(detail->'a'->>'score')::numeric then
  raise exception 'Cierre o resultado de duelo incorrecto: %',detail; end if;
 mission:=public.forge_missions('claim');
 if jsonb_array_length(public.forge_missions('claim')->'awards')<>0 or mission->'xp'<>public.forge_missions('list')->'xp' then
  raise exception 'XP duplicada al consultar';
 end if;
 points:=public.forge_beyond_simulate('ex-003','{"kg":80,"reps":6}');
 if (points->>'points')::int<=0 or public.forge_ranked_summary()->'rules'->0->>'model' is null then raise exception 'Simulador sin resultado'; end if;
 cosmetics:=public.forge_cosmetics('list');
 if not exists(select from jsonb_array_elements(cosmetics->'catalog') x where x->>'id'='forge' and x->>'earned' is not null)
   then raise exception 'Banner inicial no obtenido'; end if;
 begin
  perform public.forge_cosmetics('equip','{"banner":"beyond","badges":[]}');
  raise exception 'Equipamiento de banner bloqueado';
 exception when sqlstate 'PT403' then null;
 end;
 begin
  perform public.forge_cosmetics('equip','{"badges":["title:duel-king"]}');
  raise exception 'Vitrina equipó un título bloqueado';
 exception when sqlstate 'PT403' then null;
 end;
 perform public.forge_cosmetics('equip','{"banner":"forge","background":"bg-steel","frame":"frame-steel","badges":[],"stats":["workouts"]}');
 insert into storage.objects(bucket_id,name,metadata) values
  ('forge-banners','50000000-0000-4000-8000-000000000001/banner.jpg','{"size":2000,"mimetype":"image/jpeg"}');
 perform public.forge_cosmetics('equip','{"banner":"custom","badges":["title:duel-first"],"stats":["workouts"]}');
 perform public.forge_delete('recovery',today,2);
 insert into pg_temp.fixture values('missions',mission);
end $$;

select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000002',true);
do $$
begin
 if public.forge_cosmetics('profile','{"user":51}')->>'bannerPath' is null
   or not exists(select from storage.objects where bucket_id='forge-banners')
   or public.forge_cosmetics('profile','{"user":51}')->'stats' ? 'Entrenamientos' then raise exception 'Privacidad de tarjeta de atleta incorrecta'; end if;
 begin
  update storage.objects set metadata='{"size":500,"mimetype":"image/jpeg"}' where bucket_id='forge-banners';
  if found then raise exception 'Edición ajena de banner permitida'; end if;
 exception when insufficient_privilege then null;
 end;
end $$;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000003',true);
do $$ begin
 if public.forge_cosmetics('profile','{"user":51}')<>'{}' or exists(select from storage.objects where bucket_id='forge-banners') then raise exception 'Banner filtrado a un tercero'; end if;
end $$;

-- Inyecta un fallo reversible en el cálculo derivado de esta base de pruebas.
reset role;
create function pg_temp.fail_rank() returns trigger language plpgsql as $$ begin raise exception 'fallo competitivo aislado'; end $$;
create trigger test_beyond_rank_failure before insert on forge_ranked.marks for each row execute function pg_temp.fail_rank();
set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
select public.forge_write('workout','survives-error',pg_temp.beyond_workout(0,72),0)->>'revision';
do $$ begin if not exists(select from public.forge_records where kind='workout' and id='survives-error') then raise exception 'Se perdió un entrenamiento válido'; end if; end $$;
reset role;
drop trigger test_beyond_rank_failure on forge_ranked.marks;
do $$ begin
 if (select count(*) from forge_beyond.ranked_retry)<>1 then raise exception 'No existe un reintento persistente'; end if;
end $$;
set local role authenticated;
do $$ begin
 if public.forge_beyond_sync()->>'ranked'<>'confirmed' then raise exception 'La reparación por propietario falló'; end if;
end $$;
reset role;
do $$ begin
 if exists(select from forge_beyond.ranked_retry) or not exists(select from forge_ranked.marks where workout='survives-error') then
  raise exception 'El reintento no reconstruyó las marcas';
 end if;
end $$;

-- Inspect the real indexed read paths in the disposable database.
explain (analyze, buffers, costs off)
select workout,day,points from forge_ranked.marks
 where owner='50000000-0000-4000-8000-000000000001' and version=1
   and day>=forge_ranked.today()-89 and mode='absolute';
explain (analyze, buffers, costs off)
select id,status from forge_beyond.duels
 where creator='50000000-0000-4000-8000-000000000001'
    or rival='50000000-0000-4000-8000-000000000001'
 order by created desc limit 60;
rollback;
