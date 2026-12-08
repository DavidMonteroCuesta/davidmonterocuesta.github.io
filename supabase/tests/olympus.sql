begin;
insert into auth.users(id,email) values
 ('20000000-0000-4000-8000-000000000001','olympus-a@example.invalid'),
 ('20000000-0000-4000-8000-000000000002','olympus-b@example.invalid');
insert into forge_private.members(uid,id,username) overriding system value values
 ('20000000-0000-4000-8000-000000000001',11,'Atenea'),
 ('20000000-0000-4000-8000-000000000002',12,'Atlas');

do $$
begin
 if (select count(*) from forge_ranked.divisions)<>34 or (select count(*) from forge_ranked.titles where id not like 'duel-%')<>56
   or (select count(*) from forge_ranked.exercise_rules where version=1)<>186 then
   raise exception 'Catálogo competitivo incorrecto';
 end if;
 if exists(select from generate_series(0,1000) score where forge_ranked.division(score) is null)
   or forge_ranked.division(26)<>1 or forge_ranked.division(27)<>2 or forge_ranked.division(54)<>3
   or forge_ranked.division(879)<>33 or forge_ranked.division(880)<>34 then raise exception 'Límites de división incorrectos'; end if;
 if (select count(*) from (
     select f.muscle from forge_ranked.families f where f.muscle<>'Cardio' and exists(
       select from forge_ranked.exercise_rules r where (r.version,r.family)=(f.version,f.id)
        and r.calibration='game' and r.relative_reference is not null)
     group by f.muscle having sum(f.weight)>=.60 and count(*)>=2
    ) groups)<>9 then raise exception 'La versión 1 no permite completar el rango relativo global'; end if;
 if forge_ranked.epley(100,1)<>100 or abs(forge_ranked.epley(90,10)-120)>.0001 or forge_ranked.epley(100,11) is not null
   or forge_ranked.points(100,100)<>900 or forge_ranked.points(1000,100)<>1000 then raise exception 'Fórmula incorrecta'; end if;
end $$;

create function pg_temp.workout(days_ago integer,weight numeric,finish boolean default true) returns jsonb
language sql stable as $$
 select jsonb_build_object('name','Sesión de prueba','started',((now() at time zone 'Europe/Madrid')::date-days_ago+time '09:00') at time zone 'Europe/Madrid',
  'ended',case when finish then ((now() at time zone 'Europe/Madrid')::date-days_ago+time '10:00') at time zone 'Europe/Madrid' end,
  'bodyWeight',82,'exercises',(select jsonb_agg(jsonb_build_object('id',id,'exercise',detail,'sets',jsonb_build_array(
    jsonb_build_object('id','warmup','weight',400,'reps',1,'type','Calentamiento','done',true),
    jsonb_build_object('id','work','weight',weight,'reps',6,'done',true))))
    from public.forge_catalog where id in ('ex-001','ex-002','ex-003','ex-004')));
$$;
set local role anon;
do $$
begin
 begin perform public.forge_ranked_home(); raise exception 'Lectura anónima concedida'; exception when insufficient_privilege then null; end;
 begin perform public.forge_ranked_inbox(); raise exception 'Bandeja anónima expuesta'; exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
select public.forge_write('workout','a-one',pg_temp.workout(1,30),0)->>'revision';
set constraints all immediate;
do $$
declare first jsonb:=public.forge_ranked_inbox();
begin
 if jsonb_array_length(first->'events')<>0 or not exists(select from jsonb_array_elements(first->'titles') x where x->>'id'='paso')
   then raise exception 'Un solo día clasificó o faltó el primer título'; end if;
 if jsonb_array_length(public.forge_ranked_inbox()->'titles')<>0 then raise exception 'Título repetido'; end if;
 begin perform public.forge_ranked_equip('reyes'); raise exception 'Título bloqueado equipado'; exception when sqlstate 'PT403' then null; end;
 if public.forge_ranked_equip('paso')->'olympusTitle'->>'title'<>'Primer paso' then raise exception 'Título obtenido no equipado'; end if;
 begin select * from forge_ranked.marks; raise exception 'Lectura directa permitida'; exception when insufficient_privilege then null; end;
end $$;
set constraints all deferred;
select public.forge_write('workout','a-two',pg_temp.workout(0,40,false),0)->>'revision';
set constraints all immediate;
do $$ begin
 if jsonb_array_length(public.forge_ranked_inbox()->'events')<>0 then raise exception 'Borrador generó un ascenso'; end if;
end $$;
set constraints all deferred;
select public.forge_write('workout','a-two',pg_temp.workout(0,40),1,'40000000-0000-4000-8000-000000000001')->>'revision';
set constraints all immediate;
do $$
declare
 home jsonb:=public.forge_ranked_home();
 inbox jsonb:=public.forge_ranked_inbox();
 score jsonb;
begin
 select x into score from jsonb_array_elements(home->'scores') x where x->>'subject'='ex-001';
 if score is null or score->'official'<>'true' or (score->'record'->>'kg')::numeric<>40
    or (score->>'points')::int<>round(900*power((48::numeric/65),.85))::int then
   raise exception 'No clasificó con dos días o mezcló la serie de calentamiento';
 end if;
 if not exists(select from jsonb_array_elements(home->'scores') x where x->>'subject'='Pecho' and x->'official'='true')
   or exists(select from jsonb_array_elements(home->'scores') x where x->>'subject' in ('ex-002','global') and x->'official'='true')
   then raise exception 'Cobertura por familias o calibración incorrecta'; end if;
 if exists(select from jsonb_array_elements(home->'scores') x where x->>'mode'='relative') then raise exception 'Fuerza relativa sin consentimiento'; end if;
 if jsonb_array_length(inbox->'events')<3 or jsonb_array_length(public.forge_ranked_inbox()->'events')<>0 then raise exception 'Fallo en agrupación o idempotencia'; end if;
 if jsonb_array_length(public.forge_ranked_exercise_history('ex-001')->'timeline')=0 then raise exception 'Historial semanal vacío'; end if;
 if public.forge_write('workout','a-two',pg_temp.workout(0,40),1,'40000000-0000-4000-8000-000000000001')->>'revision'<>'2' then raise exception 'Reintento no idempotente'; end if;
 perform public.forge_social('profile_save','{"discoverable":true,"relative":true,"visibility":{"rankings":"friends","achievements":"friends","statistics":"private","records":"friends"}}');
end $$;
set constraints all deferred;

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',true);
select public.forge_social('friend_change','{"other":11,"action":"request"}');
select public.forge_write('workout','b-one',pg_temp.workout(1,45),0)->>'revision';
select public.forge_write('workout','b-two',pg_temp.workout(0,48),0)->>'revision';
set constraints all immediate;
do $$ begin
 if (select count(*) from jsonb_array_elements(public.forge_ranked_board('exercise','ex-001')->'entries') x where x->>'id'='11')<>0 then raise exception 'Privacidad de ranking rota'; end if;
 if jsonb_array_length(public.forge_ranked_inbox()->'events')<>0 or jsonb_array_length(public.forge_ranked_inbox()->'titles')<>0
   then raise exception 'Importación por lotes generó avisos retroactivos'; end if;
end $$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
select public.forge_social('friend_change','{"other":12,"action":"accept"}');

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',true);
do $$
declare e jsonb;
begin
 select x into e from jsonb_array_elements(public.forge_ranked_board('exercise','ex-001','relative')->'entries') x where x->>'id'='11';
 if e is null or e->'olympusTitle'->>'id'<>'paso' or e->'record'->>'description' is distinct from 'Marca relativa autorizada' or e->'record' ? 'kg' or e ? 'workout' then
   raise exception 'La visibilidad acordada o el anonimato del peso relativo falló';
 end if;
 if exists(select from jsonb_array_elements(public.forge_ranked_board('exercise','ex-001',p_compare=>true)->'entries') x where x->>'id'='11') then
   raise exception 'Las gráficas revelaron estadísticas privadas';
 end if;
end $$;

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
set constraints all deferred;
select public.forge_delete('workout','a-two',2);
set constraints all immediate;
do $$ begin
 if exists(select from jsonb_array_elements(public.forge_ranked_home('historical')->'scores') x where x->>'subject'='ex-001' and x->'official'='true')
   or exists(select from jsonb_array_elements(public.forge_ranked_home()->'events') x where x->>'workout'='a-two')
 then raise exception 'Clasificación o avisos obsoletos tras corregir una sesión'; end if;
end $$;

select public.forge_social('profile_save','{"discoverable":true,"relative":false,"visibility":{"rankings":"friends","achievements":"private"}}');
do $$ begin
 if exists(select from jsonb_array_elements(public.forge_ranked_home()->'scores') x where x->>'mode'='relative') then
   raise exception 'La retirada no invalidó la fuerza relativa';
 end if;
end $$;

-- Dos marcas anteriores de dos familias se conservan al cerrar su temporada.
set constraints all deferred;
select public.forge_write('workout','a-season-one',pg_temp.workout(
  ((now() at time zone 'Europe/Madrid')::date-date_trunc('quarter',now() at time zone 'Europe/Madrid')::date)+3,44),0)->>'revision';
select public.forge_write('workout','a-season-two',pg_temp.workout(
  ((now() at time zone 'Europe/Madrid')::date-date_trunc('quarter',now() at time zone 'Europe/Madrid')::date)+2,45),0)->>'revision';
set constraints all immediate;
do $$
declare home jsonb:=public.forge_ranked_home();
 closed text:=to_char(date_trunc('quarter',now() at time zone 'Europe/Madrid')-interval '1 day','YYYY')
   ||'-t'||extract(quarter from date_trunc('quarter',now() at time zone 'Europe/Madrid')-interval '1 day')::int;
begin
 if not exists(select from jsonb_array_elements(home->'rewards') r where r->>'season'=closed) then raise exception 'Recompensa de temporada cerrada ausente'; end if;
 if not exists(select from jsonb_array_elements(public.forge_ranked_home(closed)->'scores') s where s->>'subject'='Pecho' and s->'official'='true')
   or (public.forge_ranked_home(closed)->>'version')::int<>1 then raise exception 'Instantánea de temporada o versión incorrecta'; end if;
end $$;

reset role;
do $$
declare u uuid:='20000000-0000-4000-8000-000000000002'; t date:=forge_ranked.today(); total numeric; global numeric;
begin
 if exists(select from forge_ranked.marks where owner='20000000-0000-4000-8000-000000000001' and mode='relative') then
   raise exception 'Persisten marcas relativas tras retirar el consentimiento'; end if;
 -- Aísla la agregación de las validaciones anteriores de series.
 insert into forge_ranked.marks(owner,workout,version,exercise,mode,day,points,calibrated,record)
 select u,'fixture-'||days,1,e.exercise,'absolute',t-days,450+days*10+length(f.muscle)*20,true,'{}'
 from (select distinct on (family) * from forge_ranked.exercise_rules where version=1 order by family,exercise) e
 join forge_ranked.families f on (f.version,f.id)=(e.version,e.family) cross join generate_series(0,1) days;
 with scores as (select x from jsonb_array_elements(forge_ranked.scores(u,1::smallint,t-89,t)) x)
 select round(avg((x->>'points')::numeric) filter(where x->>'scope'='muscle' and x->>'subject'<>'Cardio')),
  max((x->>'points')::numeric) filter(where x->>'scope'='global' and x->'official'='true') into total,global
 from scores;
 if global is null or global<>total then raise exception 'El rango global no es el promedio de los nueve grupos de fuerza'; end if;
end $$;
rollback;
