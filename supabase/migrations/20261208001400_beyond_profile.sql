begin;
create table forge_beyond.cosmetics(
 id text primary key,name text not null,kind text not null check(kind in ('banner','background','frame')),
 rarity text not null, description text not null, metric text not null check(metric in ('level','rank','wins','titles')),
 target integer not null check(target>0), accent text not null check(accent ~ '^#[a-f0-9]{6}$')
);
insert into forge_beyond.cosmetics values
 ('forge','La Forja','banner','common','Placas de acero y brasas en el centro.','level',1,'#b9f45d'),
 ('molten','Hierro Fundido','banner','uncommon','Metal líquido atravesado por chispas.','rank',10,'#b98878'),
 ('imperial','Bronce Imperial','banner','uncommon','Medallones grabados en bronce envejecido.','rank',13,'#c8835b'),
 ('silver','Acero Plateado','banner','rare','Reflejos sobre acero pulido.','rank',16,'#c6dae8'),
 ('gold','Imperio Dorado','banner','epic','Arcos inspirados en una corona.','rank',19,'#e1b458'),
 ('platinum','Núcleo de Platino','banner','epic','Energía turquesa sobre placas facetadas.','rank',22,'#54d4bd'),
 ('abyss','Abismo de Diamante','banner','legendary','Cristales azules en una caverna oscura.','rank',25,'#68bbff'),
 ('instinct','Instinto Gorila','banner','legendary','Rastros de energía naranja.','rank',28,'#ed935c'),
 ('storm','Tormenta del Titán','banner','legendary','Descargas violetas sobre una placa de forja.','rank',31,'#af87ff'),
 ('ascent','Ascensión al Olimpo','banner','mythic','Alas doradas y un halo de luz.','rank',34,'#f3d683'),
 ('croquette','Imperio de Croquetas','banner','uncommon','Patrón dorado y detalles crujientes.','rank',4,'#e6a862'),
 ('cosmic','Dedeador Cósmico','banner','rare','Destellos rosas en un cielo profundo.','rank',7,'#f08db7'),
 ('sparta','Sangre de Espartano','banner','rare','Rojo mineral y líneas de batalla.','level',3,'#e87580'),
 ('eternal','Fuego Eterno','banner','epic','Brasas luminosas sobre metal oscuro.','level',4,'#fb875f'),
 ('void','Vacío Galáctico','banner','epic','Constelaciones en el borde de una órbita.','level',5,'#a69bfb'),
 ('aurora','Aurora de la Forja','banner','legendary','Bandas de luz sobre el horizonte.','level',6,'#73d3ba'),
 ('neon','Neón Competitivo','banner','rare','Ritmo geométrico y pulsos fosforescentes.','level',3,'#a2ed79'),
 ('nemesis','Némesis','banner','epic','Dos siluetas frente a un astro oscuro.','wins',3,'#d58b98'),
 ('champion','Campeón de los Duelos','banner','legendary','El laurel del enfrentamiento privado.','wins',5,'#efc862'),
 ('beyond','Más Allá del Olimpo','banner','mythic','Un horizonte estelar bajo un arco de luz.','level',8,'#e7ccff'),
 ('bg-steel','Acero templado','background','common','Fondo de acero con líneas de laminado.','level',1,'#93a7aa'),
 ('bg-dawn','Amanecer mineral','background','rare','Cristales con reflejos verdes.','level',3,'#6adaae'),
 ('bg-astral','Órbita astral','background','epic','Fondo nocturno atravesado por luz.','level',5,'#9275d6'),
 ('frame-steel','Marco de acero','frame','common','Borde metálico compacto.','level',1,'#9dacb0'),
 ('frame-prism','Marco prisma','frame','rare','Esquinas facetadas de cristal.','rank',19,'#73cbf4'),
 ('frame-wings','Marco alado','frame','legendary','Arcos alados para el rango máximo.','rank',34,'#efd16f'),
 ('frame-duel','Marco de arena','frame','epic','Doble borde geométrico de duelo.','wins',3,'#f18587');

create table forge_beyond.cosmetic_earned(
 owner uuid references forge_private.members(uid) on delete cascade, cosmetic text references forge_beyond.cosmetics(id),
 earned timestamptz not null default now(), seen boolean not null default false, primary key(owner,cosmetic)
);
create table forge_beyond.player_cards(
 owner uuid primary key references forge_private.members(uid) on delete cascade,
 banner text, background text, frame text, badges jsonb not null default '[]', visible_stats jsonb not null default '[]',
 motion boolean not null default true,
 position_x smallint not null default 50 check(position_x between 0 and 100), position_y smallint not null default 50 check(position_y between 0 and 100)
);
alter table forge_beyond.cosmetics enable row level security;
alter table forge_beyond.cosmetic_earned enable row level security;
alter table forge_beyond.player_cards enable row level security;

create function forge_beyond.cosmetic_progress(p_owner uuid)
returns table(id text,value int) language sql set search_path='' as $$
 with stats as (
  select forge_beyond.level(forge_beyond.xp(p_owner)) lv,
   (select coalesce(max((s->>'rank')::int),0) from jsonb_array_elements(forge_ranked.view_period(p_owner,'historical')) s
    where s->'official'='true' and s->>'mode'='absolute') rank,
   (select progress from forge_beyond.duel_titles(p_owner) where id='duel-king') wins,
   (select count(*)::int from forge_ranked.user_titles where owner=p_owner) titles
 )
 select c.id,case c.metric when 'level' then stats.lv when 'rank' then stats.rank when 'wins' then stats.wins else stats.titles end
 from forge_beyond.cosmetics c cross join stats
$$;
create function forge_beyond.showcase(p_owner uuid) returns jsonb language sql stable set search_path='' as $$
 with badges as (
  select 'title:'||t.id id,t.title label,'title' kind,t.id asset,t.rarity
   from forge_ranked.user_titles u join forge_ranked.titles t on t.id=u.title where u.owner=p_owner
  union all
  select 'season:'||s.id,s.name,'season',r.rank::text,'rare'
   from forge_ranked.season_rewards r join forge_ranked.seasons s on s.id=r.season where r.owner=p_owner
  union all
  select 'cosmetic:'||c.id,c.name,'cosmetic',c.id,c.rarity
   from forge_beyond.cosmetic_earned e join forge_beyond.cosmetics c on c.id=e.cosmetic where e.owner=p_owner
 )
 select coalesce(jsonb_agg(to_jsonb(badges) order by label),'[]') from badges
$$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('forge-banners','forge-banners',false,750000,array['image/jpeg']);

create function public.forge_banner_access(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from forge_beyond.player_cards c where c.owner::text||'/banner.jpg'=p_name and c.banner='custom'
   and forge_private.can_view(auth.uid(),c.owner,'achievements'))
   or (auth.uid() is not null and auth.uid()::text||'/banner.jpg'=p_name)
$$;
create policy forge_banners_select on storage.objects for select to authenticated
 using (bucket_id='forge-banners' and public.forge_banner_access(name));
create policy forge_banners_insert on storage.objects for insert to authenticated
 with check(bucket_id='forge-banners' and name=auth.uid()::text||'/banner.jpg'
   and coalesce(metadata->>'size','') ~ '^[0-9]{1,6}$' and (metadata->>'size')::integer between 4 and 750000
   and metadata->>'mimetype'='image/jpeg');
create policy forge_banners_update on storage.objects for update to authenticated
 using(bucket_id='forge-banners' and name=auth.uid()::text||'/banner.jpg')
 with check(bucket_id='forge-banners' and name=auth.uid()::text||'/banner.jpg'
   and coalesce(metadata->>'size','') ~ '^[0-9]{1,6}$' and (metadata->>'size')::integer between 4 and 750000
   and metadata->>'mimetype'='image/jpeg');
create policy forge_banners_delete on storage.objects for delete to authenticated
 using(bucket_id='forge-banners' and name=auth.uid()::text||'/banner.jpg');

create function public.forge_cosmetics(p_action text default 'list',p_args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me(); target_id uuid:=u; card forge_beyond.player_cards%rowtype;
 choose_badges jsonb:=coalesce(p_args->'badges','[]'); show_stats jsonb:=coalesce(p_args->'stats','[]');
 choices jsonb; choice record; avatar_banner text; stats jsonb:='{}'; rank jsonb; total int; earned jsonb;
begin
 if p_args is null or octet_length(p_args::text)>4000 then raise sqlstate 'PT422' using message='Configuración de perfil no válida'; end if;
 if p_action='profile' then
   if p_args ? 'user' then select uid into target_id from forge_private.members where id=(p_args->>'user')::bigint; end if;
   if target_id is null or forge_private.blocked(u,target_id) then return '{}'::jsonb; end if;
   if not coalesce(forge_private.can_view(u,target_id,'achievements'),false) then return '{}'::jsonb; end if;
   select * into card from forge_beyond.player_cards where owner=target_id;
   if card.banner='custom' then avatar_banner:=target_id::text||'/banner.jpg';end if;
   if forge_private.can_view(u,target_id,'rankings') then
    select s into rank from jsonb_array_elements(forge_ranked.view_period(target_id,'current')) s
     where s->>'scope'='global' and s->>'mode'='absolute' limit 1;
   end if;
   if card.visible_stats ? 'workouts' and forge_private.can_view(u,target_id,'workouts') then
    stats:=stats||jsonb_build_object('Entrenamientos',(select count(*) from forge_private.workouts(target_id))); end if;
   if card.visible_stats ? 'records' and forge_private.can_view(u,target_id,'records') then
    stats:=stats||jsonb_build_object('Récords',(select count(*) from forge_private.records(target_id)));end if;
   if card.visible_stats ? 'wins' then
    stats:=stats||jsonb_build_object('Victorias válidas',(select progress from forge_beyond.duel_titles(target_id) where id='duel-king'));end if;
   return jsonb_build_object('card',to_jsonb(card)-'owner','bannerPath',avatar_banner,'rank',rank,
    'level',forge_beyond.level(forge_beyond.xp(target_id)),
    'stats',stats,'badges',(select coalesce(jsonb_agg(b order by i),'[]') from jsonb_array_elements(forge_beyond.showcase(target_id)) b
        join jsonb_array_elements_text(coalesce(card.badges,'[]')) with ordinality x(key,i) on b->>'id'=x.key),
    'cosmetics',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'accent',accent,'rarity',rarity)),'[]')
     from forge_beyond.cosmetics where id in (card.banner,card.background,card.frame)));
 end if;
 if p_action not in ('list','equip','claim') then raise sqlstate 'PT422' using message='Acción de perfil no válida'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 insert into forge_beyond.cosmetic_earned(owner,cosmetic,seen)
  select u,c.id,c.target=1 and c.metric='level' from forge_beyond.cosmetics c join forge_beyond.cosmetic_progress(u) p using(id)
   where p.value>=c.target on conflict do nothing;
 if p_action='equip' then
   if jsonb_typeof(choose_badges)<>'array' or jsonb_array_length(choose_badges)>5 or jsonb_typeof(show_stats)<>'array'
     or jsonb_array_length(show_stats)>3 or exists(select from jsonb_array_elements_text(show_stats) k where k not in ('workouts','records','wins'))
    then raise sqlstate 'PT422' using message='Selección de vitrina no válida';end if;
   if jsonb_array_length(choose_badges)<>(select count(distinct value) from jsonb_array_elements_text(choose_badges)) then
    raise sqlstate 'PT422' using message='Cada insignia puede aparecer una vez';end if;
   choices:=forge_beyond.showcase(u);
   for choice in select value as key from jsonb_array_elements_text(choose_badges) loop
    if not exists(select from jsonb_array_elements(choices) b where b->>'id'=choice.key) then
      raise sqlstate 'PT403' using message='La insignia todavía está bloqueada';end if;
   end loop;
   for choice in select k, p_args->>k as value from unnest(array['banner','background','frame']) k loop
    if choice.value is null then continue; end if;
    if choice.k='banner' and choice.value='custom' and exists(
      select from storage.objects where bucket_id='forge-banners' and name=u::text||'/banner.jpg') then continue; end if;
    if not exists(select from forge_beyond.cosmetic_earned e join forge_beyond.cosmetics c on c.id=e.cosmetic
      where e.owner=u and c.id=choice.value and c.kind=choice.k) then
      raise sqlstate 'PT403' using message='El elemento cosmético todavía está bloqueado';end if;
   end loop;
   insert into forge_beyond.player_cards(owner,banner,background,frame,badges,visible_stats,motion,position_x,position_y)
    values(u,p_args->>'banner',p_args->>'background',p_args->>'frame',choose_badges,show_stats,
     coalesce(p_args->'motion'<>'false',true),coalesce((p_args->>'position_x')::smallint,50),coalesce((p_args->>'position_y')::smallint,50))
    on conflict(owner) do update set banner=excluded.banner,background=excluded.background,frame=excluded.frame,
      badges=excluded.badges,visible_stats=excluded.visible_stats,motion=excluded.motion,position_x=excluded.position_x,position_y=excluded.position_y;
 end if;
 earned:='[]';
 if p_action='claim' then
  with x as (update forge_beyond.cosmetic_earned set seen=true where owner=u and not seen returning cosmetic)
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'kind',c.kind)),'[]') into earned
   from x join forge_beyond.cosmetics c on c.id=x.cosmetic;
 end if;
 select * into card from forge_beyond.player_cards where owner=u;
 total:=forge_beyond.xp(u);
 return jsonb_build_object('card',to_jsonb(card)-'owner','xp',total,'level',forge_beyond.level(total),'awards',earned,
   'badges',forge_beyond.showcase(u),'catalog',(select coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('progress',p.value,'earned',e.earned)
        order by c.kind,c.target,c.id),'[]') from forge_beyond.cosmetics c join forge_beyond.cosmetic_progress(u) p using(id)
        left join forge_beyond.cosmetic_earned e on e.cosmetic=c.id and e.owner=u));
end $$;

create function public.forge_beyond_simulate(p_exercise text,p_mark jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=forge_private.me(); v smallint:=forge_ranked.active_version(); today date:=forge_ranked.today();
 r forge_ranked.exercise_rules%rowtype; kg numeric; reps numeric; seconds numeric; km numeric; performance numeric;
 points int; before_m int; after_m int; muscle_name text; previous jsonb;
begin
 if p_mark is null or jsonb_typeof(p_mark)<>'object' or octet_length(p_mark::text)>1000 or
   not forge_private.number_between(p_mark,'kg',0,1000000) or not forge_private.number_between(p_mark,'reps',1,100000,true)
   or not forge_private.number_between(p_mark,'rightKg',0,1000000) or not forge_private.number_between(p_mark,'rightReps',1,10,true)
   or not forge_private.number_between(p_mark,'seconds',1,86400) or not forge_private.number_between(p_mark,'km',0,300) then
   raise sqlstate 'PT422' using message='Marca hipotética no válida'; end if;
 select * into r from forge_ranked.exercise_rules where version=v and exercise=p_exercise;
 if not found then raise sqlstate 'PT404' using message='Ejercicio sin regla competitiva'; end if;
 select muscle into muscle_name from forge_ranked.families where version=v and id=r.family;
 kg:=(p_mark->>'kg')::numeric;reps:=(p_mark->>'reps')::numeric;seconds:=(p_mark->>'seconds')::numeric;km:=(p_mark->>'km')::numeric;
 performance:=case r.model when 'external' then forge_ranked.epley(kg,reps)
   when 'unilateral' then case when p_mark->>'rightKg' is not null and p_mark->>'rightReps' is not null
     then least(forge_ranked.epley(kg,reps),forge_ranked.epley((p_mark->>'rightKg')::numeric,(p_mark->>'rightReps')::numeric)) end
   when 'body' then reps when 'weighted' then case when kg>=0 then reps*(1+kg/40) end
   when 'assisted' then case when kg>=0 then reps/(1+kg/30) end
   when 'isometric' then case when seconds between 5 and 900 then seconds*(1+case when r.mode='loaded_duration' then coalesce(kg,0)/40 else 0 end) end
   when 'cardio_duration' then case when seconds between 180 and 7200 then seconds end
   when 'cardio' then case when seconds between 180 and 86400 and km between .1 and 300 and km*3600/seconds<=r.reference*1.35 then km*3600/seconds end end;
 if r.model in ('external','unilateral') and (reps not between 1 and 10 or performance>r.reference*3) then performance:=null; end if;
 points:=forge_ranked.points(performance,r.reference);
 if points is null then raise sqlstate 'PT422' using message='Esa marca no cumple la regla de la variante seleccionada'; end if;
 previous:=forge_ranked.scores(u,v,today-(select recent_days from forge_ranked.versions where id=v)+1,today);
 with families as (
   select f.id,f.weight,(s->>'points')::int as old_points,s->'official'='true' as official
   from forge_ranked.families f left join lateral(select value s from jsonb_array_elements(previous)
     where value->>'scope'='family' and value->>'mode'='absolute' and value->>'subject'=f.id limit 1) x on true
   where f.version=v and f.muscle=muscle_name
 )
 select round(sum(old_points*weight) filter(where official)/nullif(sum(weight) filter(where official),0))::int,
   round(sum((case when id=r.family then greatest(old_points,points) else old_points end)*weight) filter(where official)/
      nullif(sum(weight) filter(where official),0))::int into before_m,after_m from families;
 return jsonb_build_object('points',points,'rank',forge_ranked.division(points),'version',v,'muscle',muscle_name,
   'provisional',r.calibration<>'game','muscleBefore',before_m,'muscleAfter',case when r.calibration='game' then after_m end);
end $$;

create or replace function public.forge_ranked_summary()
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me(); scores jsonb;
begin
 scores:=forge_ranked.view_period(u,'current');
 return jsonb_build_object('scores',(select coalesce(jsonb_agg(x||jsonb_build_object('gain',growth.gain)),'[]')
     from jsonb_array_elements(scores) x
     left join lateral (select e.after_points-coalesce(e.before_points,0) as gain from forge_ranked.events e
          where e.owner=u and e.scope='exercise' and e.mode='absolute' and e.subject=x->>'subject'
            and e.captured>=now()-interval '90 days' order by e.captured desc,e.id desc limit 1) growth on x->>'scope'='exercise'
     where x->>'mode'='absolute' and x->>'scope' in ('exercise','muscle','global')),
 'rules',(select coalesce(jsonb_agg(jsonb_build_object('exercise',exercise,'calibration',calibration,'model',model)),'[]')
     from forge_ranked.exercise_rules where version=forge_ranked.active_version()));
end $$;

revoke all on all tables in schema forge_beyond from public,anon,authenticated;
revoke all on all functions in schema forge_beyond from public,anon,authenticated;
revoke all on function public.forge_cosmetics(text,jsonb),public.forge_banner_access(text),public.forge_beyond_simulate(text,jsonb) from public,anon,authenticated;
grant execute on function public.forge_cosmetics(text,jsonb),public.forge_banner_access(text),public.forge_beyond_simulate(text,jsonb) to authenticated;
commit;
