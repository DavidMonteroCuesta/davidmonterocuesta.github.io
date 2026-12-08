begin;
create table forge_beyond.release_config(singleton boolean primary key default true check(singleton), installed date not null, level_factor int not null check(level_factor>0));
insert into forge_beyond.release_config values(true,forge_ranked.today(),150);
create table forge_beyond.missions(
 id text primary key,name text not null,description text not null,
 cadence text not null check(cadence in ('week','month','season','personal')),
 metric text not null, target int not null check(target>0), xp int not null check(xp between 10 and 250), rarity text not null
);
insert into forge_beyond.missions values
 ('weekly-days','Ritmo constante','Completa dos entrenamientos efectivos en fechas distintas.','week','days',2,45,'common'),
 ('weekly-plan','Plan en marcha','Completa dos sesiones asociadas a días de un programa.','week','planned',2,60,'uncommon'),
 ('weekly-legs','Base sólida','Registra series de pierna en dos días distintos.','week','legs',2,45,'common'),
 ('weekly-rest','Espacio para descansar','Termina una sesión planificada y conserva un día de descanso programado.','week','rest',1,35,'common'),
 ('monthly-muscles','Forja equilibrada','Trabaja de forma directa seis grupos musculares diferentes.','month','muscles',6,80,'rare'),
 ('monthly-record','Una marca nueva','Marca un nuevo récord personal reconocido por FORGE.','month','record',1,65,'rare'),
 ('monthly-recovery','Un momento para ti','Escribe dos entradas voluntarias en el diario privado.','month','recovery',2,30,'common'),
 ('monthly-duel','Cruce de caminos','Termina un duelo con resultado válido.','month','duel',1,75,'rare'),
 ('season-ascent','Paso firme','Consigue un ascenso competitivo confirmado.','season','promotion',1,100,'epic'),
 ('season-rank','Contendiente','Clasifica tres ejercicios oficiales dentro de la temporada.','season','rank',3,110,'epic'),
 ('season-win','Victoria de temporada','Gana un duelo válido.','season','win',1,120,'epic'),
 ('personal-program','Plan cumplido','Completa todas las sesiones previstas de uno de tus programas.','personal','program',1,140,'legendary');

create table forge_beyond.challenges(
 id uuid primary key default gen_random_uuid(), club bigint not null references forge_private.clubs(id) on delete cascade,
 creator uuid references forge_private.members(uid) on delete set null, name text not null check(length(name) between 1 and 90),
 starts date not null, ends date not null, target smallint not null check(target between 1 and 4), check(ends=starts+7),
 unique(club,starts)
);
create table forge_beyond.xp_awards(
 owner uuid references forge_private.members(uid) on delete cascade,
 mission text not null, period date not null, xp int not null check(xp between 10 and 250),
 earned timestamptz not null default now(), seen boolean not null default false,
 primary key(owner,mission,period)
);
create index forge_beyond_xp_inbox on forge_beyond.xp_awards(owner,earned desc) where not seen;

create function forge_beyond.plan_slots(p_owner uuid)
returns table(program text,slot text,day date,routine text)
language sql stable set search_path='' as $$
 select r.id,s.value->>'id',
  coalesce(nullif(s.value->>'date','')::date,nullif(r.data->>'start','')::date+((w.ordinality-1)*7)::int+(s.value->>'day')::int),
  s.value->>'routine'
 from public.forge_records r
 cross join lateral jsonb_array_elements(r.data->'weeks') with ordinality w
 cross join lateral jsonb_array_elements(w.value->'slots') s
 where r.owner=p_owner and r.kind='program'
$$;

create function forge_beyond.mission_progress(p_owner uuid,p_metric text,p_from date,p_through date)
returns integer language plpgsql stable set search_path='' as $$
declare n integer; v smallint:=forge_ranked.active_version();
begin
 if p_through<p_from then return 0; end if;
 if p_metric='days' then
  select count(distinct day) into n from forge_beyond.valid_days(p_owner,p_from,p_through);
 elsif p_metric in ('planned','program','rest') then
  with planned as (select * from forge_beyond.plan_slots(p_owner)),
  matched as (
   select distinct p.program,p.slot from planned p join forge_beyond.valid_days(p_owner,p_from,p_through) w
    on w.data->'program'->>'slot'=p.slot and w.data->'program'->>'id'=p.program and w.data->>'routineId'=p.routine
  )
  select case p_metric when 'planned' then (select count(*) from matched)
   when 'rest' then (select count(distinct p.day) from planned p where p.routine is null and p.day between p_from and p_through
      and exists(select from matched m where m.program=p.program)
      and not exists(select from forge_beyond.valid_days(p_owner,p.day,p.day)))
   else (select count(*) from (select p.program from planned p where p.routine is not null group by p.program
     having bool_and(exists(select from matched m where m.program=p.program and m.slot=p.slot))) done)
  end into n;
 elsif p_metric in ('legs','muscles') then
  select case when p_metric='legs' then count(distinct s.day) filter(where (e.value->'exercise'->>'group')='Pierna')
    else count(distinct e.value->'exercise'->>'group') end into n
  from forge_beyond.valid_days(p_owner,p_from,p_through) s cross join lateral jsonb_array_elements(s.data->'exercises') e
  where e.value->'exercise'->>'group' in ('Pecho','Espalda','Bíceps','Tríceps','Hombros','Pierna','Antebrazos','Trapecios','Abdominales')
    and exists(select from jsonb_array_elements(e.value->'sets') x
      where x->'done'='true' and coalesce(x->>'type','') not in ('Calentamiento','Aproximación')
      and (coalesce((x->>'reps')::numeric,0)>0 or coalesce((x->>'duration')::numeric,0)>0));
 elsif p_metric='record' then
  select count(distinct workout) into n from forge_private.records(p_owner) r where r.day between p_from and p_through;
 elsif p_metric='recovery' then
  select count(*) into n from public.forge_records where owner=p_owner and kind='recovery' and id between p_from::text and p_through::text
    and (jsonb_strip_nulls(data)-'date'-'soreness'<>'{}' or data->'soreness'<>'{}');
 elsif p_metric in ('duel','win') then
  select count(distinct case when creator=p_owner then rival else creator end) into n from forge_beyond.duels
   where (creator=p_owner or rival=p_owner) and status in ('finished','tie') and ends between p_from and p_through
       and (p_metric='duel' or winner=p_owner);
 elsif p_metric='promotion' then
  select count(*) into n from forge_ranked.events where owner=p_owner and mode='absolute'
   and (captured at time zone 'Europe/Madrid')::date between p_from and p_through;
 elsif p_metric='rank' then
  select count(*) into n from jsonb_array_elements(forge_ranked.scores(p_owner,v,p_from,p_through)) x
   where x->>'scope'='exercise' and x->>'mode'='absolute' and x->'official'='true';
 end if;
 return coalesce(n,0);
end $$;

create function forge_beyond.xp(p_owner uuid) returns integer language sql stable set search_path='' as $$
 select coalesce(sum(xp),0)::int from forge_beyond.xp_awards where owner=p_owner
$$;
create function forge_beyond.level(p_xp int) returns integer language sql stable set search_path='' as $$
 select greatest(1,1+floor(sqrt(greatest(0,p_xp)::decimal/level_factor)))::int from forge_beyond.release_config
$$;

create function public.forge_missions(p_action text default 'list',p_args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me(); today date:=forge_ranked.today(); installed date; m record; c record; d forge_beyond.duels%rowtype;
 starts date; ends date; n int; total int; prior int; new_titles int; list jsonb:='[]'; new_awards jsonb:='[]'; created_id uuid; club_id bigint;
begin
 if p_args is null or octet_length(p_args::text)>4000 then raise sqlstate 'PT422' using message='Solicitud de misión no válida'; end if;
 if p_action='challenge' then
  club_id:=(p_args->>'club')::bigint;
  if not exists(select from forge_private.clubs where id=club_id and owner=u) then raise sqlstate 'PT403' using message='Solo la persona propietaria del grupo puede crear un desafío'; end if;
  starts:=date_trunc('week',today::timestamp)::date;
  insert into forge_beyond.challenges(club,creator,name,starts,ends,target)
   values(club_id,u,left(btrim(p_args->>'name'),90),starts,starts+7,coalesce((p_args->>'target')::smallint,2))
   on conflict on constraint challenges_club_starts_key do nothing returning id into created_id;
  if created_id is null then raise sqlstate 'PT409' using message='El grupo ya tiene un desafío esta semana'; end if;
  return jsonb_build_object('id',created_id);
 end if;
 if p_action='overview' then
  total:=forge_beyond.xp(u);
  return jsonb_build_object('xp',total,'level',forge_beyond.level(total),'weeklyProgress',least(2,forge_beyond.mission_progress(u,'days',greatest((select config.installed from forge_beyond.release_config config),date_trunc('week',today::timestamp)::date),today)),
   'activeDuels',
   (select count(*) from forge_beyond.duels d0 where (d0.creator=u or d0.rival=u) and d0.status='accepted' and today>=d0.starts and today<d0.ends
      and not forge_private.blocked(creator,rival)));
 end if;
 if p_action not in ('list','claim') then raise sqlstate 'PT422' using message='Acción de misión no válida'; end if;
 prior:=forge_beyond.xp(u);
 for d in select d0.* from forge_beyond.duels d0 where (d0.creator=u or d0.rival=u) and d0.status='accepted' and d0.ends<=today
          order by d0.id limit 24 for update skip locked loop
  perform forge_beyond.advance_duel(d);
 end loop;
 new_titles:=forge_beyond.unlock_duel_titles(u);
 perform forge_beyond.process_ranked(u);
 select r.installed into installed from forge_beyond.release_config r;
 for m in select * from forge_beyond.missions order by cadence,id loop
   starts:=case m.cadence when 'week' then date_trunc('week',today::timestamp)::date
      when 'month' then date_trunc('month',today::timestamp)::date
      when 'season' then date_trunc('quarter',today::timestamp)::date else installed end;
   ends:=case m.cadence when 'week' then starts+7 when 'month' then (starts+interval '1 month')::date
      when 'season' then (starts+interval '3 months')::date else null end;
   n:=forge_beyond.mission_progress(u,m.metric,greatest(installed,starts),today);
   if n>=m.target then
    insert into forge_beyond.xp_awards(owner,mission,period,xp) values(u,m.id,starts,m.xp) on conflict do nothing;
   end if;
   -- Catch the immediately preceding period on return, bounded to one period per mission.
   if ends is not null and installed<starts then
    declare previous date:=case m.cadence when 'week' then starts-7 when 'month' then (starts-interval '1 month')::date else (starts-interval '3 months')::date end;
    begin
     if not exists(select from forge_beyond.xp_awards where owner=u and mission=m.id and period=previous)
       and forge_beyond.mission_progress(u,m.metric,greatest(installed,previous),starts-1)>=m.target then
      insert into forge_beyond.xp_awards(owner,mission,period,xp) values(u,m.id,previous,m.xp) on conflict do nothing;
     end if;
    end;
   end if;
   list:=list||jsonb_build_array(to_jsonb(m)||jsonb_build_object('start',starts,'end',ends,'progress',least(n,m.target),
        'earned',(select earned from forge_beyond.xp_awards where owner=u and mission=m.id and period=starts)));
 end loop;
 for c in select h.*,g.name group_name from forge_beyond.challenges h join forge_private.clubs g on g.id=h.club
   where h.ends>=today-7 and forge_private.member(h.club,u) order by h.starts desc,h.id limit 15 loop
  n:=forge_beyond.mission_progress(u,'days',greatest(installed,c.starts),least(today,c.ends-1));
  if n>=c.target then
    -- At most one private challenge awards XP per athlete per calendar week.
    insert into forge_beyond.xp_awards(owner,mission,period,xp) values(u,'community',c.starts,40) on conflict do nothing;
  end if;
  list:=list||jsonb_build_array(jsonb_build_object('id',c.id,'name',c.name,'description','Desafío privado · '||c.group_name,
   'cadence','community','metric','days','target',c.target,'xp',40,'rarity','rare','start',c.starts,'end',c.ends,
   'progress',least(n,c.target),'earned',case when n>=c.target then (select earned from forge_beyond.xp_awards where owner=u and mission='community' and period=c.starts) end));
 end loop;
 if p_action='claim' then
  with x as (update forge_beyond.xp_awards set seen=true where owner=u and not seen returning mission,xp)
  select coalesce(jsonb_agg(jsonb_build_object('id',x.mission,'name',coalesce(template.name,'Desafío de grupo'),'xp',x.xp)),'[]')
   into new_awards from x left join forge_beyond.missions template on template.id=x.mission;
 end if;
 total:=forge_beyond.xp(u);
 return jsonb_build_object('xp',total,'level',forge_beyond.level(total),'priorLevel',forge_beyond.level(prior),
   'missions',list,'awards',new_awards,'newTitles',new_titles);
end $$;

do $$
declare t record;
begin
 for t in select tablename from pg_tables where schemaname='forge_beyond' loop
  execute format('alter table forge_beyond.%I enable row level security',t.tablename);
 end loop;
end $$;
revoke all on all tables in schema forge_beyond from public,anon,authenticated;
revoke all on all functions in schema forge_beyond from public,anon,authenticated;
revoke all on function public.forge_missions(text,jsonb) from public,anon,authenticated;
grant execute on function public.forge_missions(text,jsonb) to authenticated;
commit;
