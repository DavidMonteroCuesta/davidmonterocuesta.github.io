begin;
insert into auth.users(id,email) values
 ('60000000-0000-4000-8000-000000000001','ascension@example.invalid');
insert into forge_private.members(uid,id,username) overriding system value values
 ('60000000-0000-4000-8000-000000000001',61,'Ascension');

set local role authenticated;
select set_config('request.jwt.claim.sub','60000000-0000-4000-8000-000000000001',true);
do $$
declare
 legacy_set jsonb:='{"id":"series-a","weight":60,"reps":6,"done":true}';
 ascension_set jsonb:='{"id":"series-a","type":"Drop set","toFailure":true,"rir":0,"weight":60,"reps":6,"done":true,
  "drops":[{"id":"drop-a","weight":45,"reps":4,"rir":1,"done":true},{"id":"drop-b","weight":35,"reps":3,"done":false}]}';
 routine jsonb:='{"name":"Fuerza","exercises":[{"exerciseId":"ex-003","sets":3,"weight":60,"reps":6,"type":"Drop set",
  "drops":[{"id":"drop-a","weight":45,"reps":4,"rir":1}]}]}';
 untyped jsonb;
 with_drops jsonb;
 backup jsonb;
begin
 untyped:=jsonb_build_object('name','Sesión histórica','started',now()-interval '2 days 1 hour','ended',now()-interval '2 days',
  'exercises',jsonb_build_array(jsonb_build_object('id','bench','exercise',(select detail from public.forge_catalog where id='ex-003'),
  'sets',jsonb_build_array(legacy_set))));
 with_drops:=jsonb_set(jsonb_set(untyped,'{name}','"Sesión Ascension"'),'{exercises,0,sets,0}',ascension_set);
 perform public.forge_write('workout','asc-old',untyped,0);
 perform public.forge_write('workout','asc-new',with_drops,0);
 perform public.forge_write('routine','asc-routine',routine,0);
 backup:=public.forge_personal_snapshot()->'records';
 if (select value #> '{data,exercises,0,sets,0}' from jsonb_array_elements(backup) where value->>'id'='asc-old') is distinct from legacy_set
  or (select value #> '{data,exercises,0,sets,0}' from jsonb_array_elements(backup) where value->>'id'='asc-new') is distinct from ascension_set
 then raise exception 'La copia personal alteró las series'; end if;
 perform public.forge_restore(backup,'[]',true);
 if (select data from public.forge_records where id='asc-old') is distinct from untyped
  or (select data from public.forge_records where id='asc-new') is distinct from with_drops
  or (select data from public.forge_records where id='asc-routine') is distinct from routine
 then raise exception 'La restauración alteró los documentos'; end if;
end $$;

reset role;
do $$
declare original record; extended record; actor uuid:='60000000-0000-4000-8000-000000000001';
begin
 perform forge_ranked.index_workout(actor,id,data,1::smallint)
 from public.forge_records where owner=actor and kind='workout';
 select * into strict original from forge_ranked.marks where owner=actor and workout='asc-old' and mode='absolute';
 select * into strict extended from forge_ranked.marks where owner=actor and workout='asc-new' and mode='absolute';
 if original.points is distinct from extended.points or original.record is distinct from extended.record
 then raise exception 'Los descensos alteraron la marca histórica de Olympus'; end if;
end $$;
rollback;
