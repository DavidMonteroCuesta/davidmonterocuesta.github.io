begin;
create table forge_beyond.duels(
 id uuid primary key default gen_random_uuid(),
 creator uuid not null references forge_private.members(uid) on delete cascade,
 rival uuid not null references forge_private.members(uid) on delete cascade,
 name text not null check(length(name) between 1 and 90), description text not null default '' check(length(description)<=500),
 mode text not null check(mode in ('absolute','relative','improve','goals')),
 scope text not null check(scope in ('exercise','muscle','global')),
 subject text not null, version smallint not null references forge_ranked.versions,
 duration integer not null check(duration between 3 and 90), target integer not null check(target between 1 and 5),
 created timestamptz not null default now(), starts date not null, ends date not null, accepted_at timestamptz,
 status text not null default 'pending' check(status in ('pending','accepted','cancelled','rejected','finished','tie','invalid')),
 initial_a numeric, initial_b numeric, score_a numeric, score_b numeric, winner uuid,
 check(creator<>rival and ends=starts+duration and (winner is null or winner in (creator,rival))),
 seen_a boolean not null default false, seen_b boolean not null default false
);
create index duel_creator on forge_beyond.duels(creator,created desc);
create index duel_rival on forge_beyond.duels(rival,created desc);
create index duel_expiring on forge_beyond.duels(ends) where status='accepted';

create function forge_beyond.valid_days(p_owner uuid,p_from date,p_through date)
returns table(day date,workout text,data jsonb) language sql stable set search_path='' as $$
 select w.day,w.id,w.data from forge_private.workouts(p_owner) w
 where w.day between p_from and p_through and w.duration>=60
   and exists(select from jsonb_array_elements(w.data->'exercises') e cross join lateral jsonb_array_elements(e.value->'sets') s
    where s.value->'done'='true' and coalesce(s.value->>'type','') not in ('Calentamiento','Aproximación')
      and (coalesce((s.value->>'reps')::numeric,0)>0 or coalesce((s.value->>'duration')::numeric,0)>0))
$$;

create function forge_beyond.duel_score(p_owner uuid,p_duel forge_beyond.duels,p_from date,p_through date)
returns numeric language plpgsql stable set search_path='' as $$
declare metric text:=case when p_duel.mode='relative' then 'relative' else 'absolute' end; result numeric; goal_days integer; raw_days integer;
begin
 if p_through<p_from then return null; end if;
 if p_duel.mode='goals' then
   select count(distinct day) into raw_days from forge_beyond.valid_days(p_owner,p_from,p_through);
   goal_days:=least(p_duel.duration,p_duel.target*ceil(p_duel.duration/7.0)::int);
   return case when raw_days>0 then round(100.0*least(raw_days,goal_days)/goal_days,2) end;
 end if;
 if metric='relative' and not exists(select from forge_private.members where uid=p_owner and profile->'relative'='true') then return null; end if;
 select (s->>'points')::numeric into result from jsonb_array_elements(forge_ranked.scores(p_owner,p_duel.version,p_from,p_through)) s
 where s->>'scope'=p_duel.scope and s->>'subject'=p_duel.subject and s->>'mode'=metric and s->'official'='true';
 return result;
end $$;

create function forge_beyond.advance_duel(p_duel forge_beyond.duels) returns forge_beyond.duels
language plpgsql set search_path='' as $$
declare a numeric; b numeric; result text; leader uuid; today date:=forge_ranked.today();
begin
 if p_duel.status<>'accepted' or p_duel.ends>today then return p_duel; end if;
 if (forge_beyond.process_ranked(p_duel.creator)='pending' or forge_beyond.process_ranked(p_duel.rival)='pending') then return p_duel; end if;
 if forge_private.blocked(p_duel.creator,p_duel.rival) or not forge_private.friends(p_duel.creator,p_duel.rival) then
  result:='invalid';
 else
  a:=forge_beyond.duel_score(p_duel.creator,p_duel,p_duel.starts,p_duel.ends-1);
  b:=forge_beyond.duel_score(p_duel.rival,p_duel,p_duel.starts,p_duel.ends-1);
  if p_duel.mode='improve' then
   a:=round((a/nullif(p_duel.initial_a,0)-1)*100,2);
   b:=round((b/nullif(p_duel.initial_b,0)-1)*100,2);
  end if;
  result:=case when a is null or b is null then 'invalid' when a=b then 'tie' else 'finished' end;
  if result='finished' then leader:=case when a>b then p_duel.creator else p_duel.rival end; end if;
 end if;
 update forge_beyond.duels d set status=result,score_a=a,score_b=b,winner=leader where d.id=p_duel.id and d.status='accepted' returning * into p_duel;
 return p_duel;
end $$;

create function forge_beyond.duel_item(p_duel forge_beyond.duels,p_viewer uuid,p_detail boolean) returns jsonb language plpgsql set search_path='' as $$
declare a numeric:=p_duel.score_a; b numeric:=p_duel.score_b; d date:=forge_ranked.today(); history jsonb:='[]';
 allow_score boolean:=true; row_a jsonb; row_b jsonb;
begin
 if p_duel.mode='relative' then
  select count(*)=2 into allow_score from forge_private.members where uid in (p_duel.creator,p_duel.rival) and profile->'relative'='true';
 end if;
 if p_duel.status='accepted' and d>=p_duel.starts and allow_score then
   a:=forge_beyond.duel_score(p_duel.creator,p_duel,p_duel.starts,least(d,p_duel.ends-1));
   b:=forge_beyond.duel_score(p_duel.rival,p_duel,p_duel.starts,least(d,p_duel.ends-1));
   if p_duel.mode='improve' then a:=round((a/nullif(p_duel.initial_a,0)-1)*100,2); b:=round((b/nullif(p_duel.initial_b,0)-1)*100,2); end if;
 end if;
 if p_detail and p_duel.status in ('accepted','tie','finished','invalid') and allow_score then
  select coalesce(jsonb_agg(jsonb_build_object('date',t.day,'a',case when p_duel.mode='improve' then round((ss.mark_a/nullif(p_duel.initial_a,0)-1)*100,2) else ss.mark_a end,
   'b',case when p_duel.mode='improve' then round((ss.mark_b/nullif(p_duel.initial_b,0)-1)*100,2) else ss.mark_b end) order by t.day),'[]')
  into history from (
   select x::date as day from generate_series(p_duel.starts::timestamp,least(d,p_duel.ends-1)::timestamp,interval '7 days') x
   union select least(d,p_duel.ends-1) where least(d,p_duel.ends-1)>=p_duel.starts
  ) t cross join lateral (select forge_beyond.duel_score(p_duel.creator,p_duel,p_duel.starts,t.day) mark_a,
    forge_beyond.duel_score(p_duel.rival,p_duel,p_duel.starts,t.day) mark_b) ss;
 end if;
 row_a:=forge_private.identity(p_duel.creator)||jsonb_build_object('own',p_duel.creator=p_viewer,
   'initial',case when allow_score then p_duel.initial_a end,'score',case when allow_score then a end);
 row_b:=forge_private.identity(p_duel.rival)||jsonb_build_object('own',p_duel.rival=p_viewer,
   'initial',case when allow_score then p_duel.initial_b end,'score',case when allow_score then b end);
 return (to_jsonb(p_duel)-'creator'-'rival'-'winner'-'initial_a'-'initial_b'-'score_a'-'score_b'-'seen_a'-'seen_b')||
  jsonb_build_object('a',row_a,'b',row_b,'today',d,'history',history,'unseen',case when p_duel.creator=p_viewer then not p_duel.seen_a else not p_duel.seen_b end,
   'state',case when p_duel.status='accepted' and p_duel.starts>d then 'scheduled' when p_duel.status='accepted' then 'active' else p_duel.status end,
   'outcome',case when p_duel.winner=p_viewer then 'win' when p_duel.winner is not null then 'loss' else p_duel.status end);
end $$;

create function public.forge_duels(p_action text default 'list',p_args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me(); opponent uuid; d forge_beyond.duels%rowtype; i uuid; today date:=forge_ranked.today();
 start_day date; span integer; target_days integer; v smallint:=forge_ranked.active_version(); result jsonb:='[]'; flag boolean;
begin
 if p_args is null or octet_length(p_args::text)>4000 then raise sqlstate 'PT422' using message='Solicitud de duelo no válida'; end if;
 if p_action='create' then
  select uid into opponent from forge_private.members where id=(p_args->>'friend')::bigint;
  if opponent is null or opponent=u or not forge_private.friends(u,opponent) or forge_private.blocked(u,opponent) then
   raise sqlstate 'PT403' using message='Selecciona una amistad aceptada'; end if;
  perform pg_advisory_xact_lock(hashtextextended(least(u,opponent)::text||greatest(u,opponent)::text,11));
  if (select count(*) from forge_beyond.duels where (creator=u or rival=u) and status in ('pending','accepted') and ends>=today)>12 or
    exists(select from forge_beyond.duels where ((creator=u and rival=opponent) or (creator=opponent and rival=u)) and status in ('pending','accepted') and ends>=today)
    then raise sqlstate 'PT409' using message='Ya tienes un duelo abierto con este rival o alcanzaste el límite'; end if;
  start_day:=coalesce(nullif(p_args->>'start','')::date,today+1);
  span:=(p_args->>'days')::integer; target_days:=coalesce((p_args->>'target')::integer,3);
  if start_day not between today+1 and today+30 or span is null or span not between 3 and 90
   or target_days not between 1 and 5 or coalesce(p_args->>'mode','') not in ('absolute','relative','improve','goals')
   or coalesce(p_args->>'scope','') not in ('global','muscle','exercise') or nullif(btrim(p_args->>'name'),'') is null then
   raise sqlstate 'PT422' using message='Duración, fecha o reglas no válidas'; end if;
  if p_args->>'mode'<>'goals' and (not coalesce(
   case p_args->>'scope' when 'exercise' then exists(select from forge_ranked.exercise_rules r where version=v and exercise=p_args->>'subject'
        and calibration='game' and (p_args->>'mode'<>'relative' or relative_reference is not null))
     when 'muscle' then exists(select from forge_ranked.families where version=v and muscle=p_args->>'subject'
        and (p_args->>'mode'<>'relative' or muscle<>'Cardio'))
     else p_args->>'subject'='global' end,false)) then raise sqlstate 'PT422' using message='Ámbito sin referencia oficial compatible'; end if;
  insert into forge_beyond.duels(creator,rival,name,description,mode,scope,subject,version,duration,target,starts,ends)
   values(u,opponent,left(btrim(p_args->>'name'),90),left(coalesce(p_args->>'description',''),500),p_args->>'mode',
   case when p_args->>'mode'='goals' then 'global' else p_args->>'scope' end,
   case when p_args->>'mode'='goals' then 'global' else p_args->>'subject' end,v,span,target_days,start_day,start_day+span)
   returning * into d;
  perform forge_private.notify(opponent,u,'group','Te han invitado a un duelo privado');
  return forge_beyond.duel_item(d,u,false);
 end if;
 if p_action='list' then
  for i in select id from forge_beyond.duels where (creator=u or rival=u) order by created desc limit 60 loop
   select * into d from forge_beyond.duels where id=i for update;
   if forge_private.blocked(d.creator,d.rival) then continue; end if;
   if d.status='pending' and d.starts<=today then
    update forge_beyond.duels set status='cancelled' where id=i returning * into d;
   end if;
   d:=forge_beyond.advance_duel(d);
   result:=result||jsonb_build_array(forge_beyond.duel_item(d,u,false));
  end loop;
  return result;
 end if;
 select * into d from forge_beyond.duels where id=(p_args->>'id')::uuid and (creator=u or rival=u) for update;
 if not found or forge_private.blocked(d.creator,d.rival) then raise sqlstate 'PT404' using message='Duelo no disponible'; end if;
 if p_action='detail' then
   return forge_beyond.duel_item(forge_beyond.advance_duel(d),u,true);
 end if;
 if p_action='seen' then
   update forge_beyond.duels set seen_a=seen_a or creator=u,seen_b=seen_b or rival=u where id=d.id;
   return '{"ok":true}';
 end if;
 if p_action='accept' and d.status='pending' and d.rival=u and d.starts>today and forge_private.friends(d.creator,d.rival) then
   if d.mode='relative' and (select count(*) from forge_private.members where uid in (d.creator,d.rival) and profile->'relative'='true')<>2 then
    raise sqlstate 'PT422' using message='Ambos atletas deben autorizar la fuerza relativa'; end if;
   if forge_beyond.process_ranked(d.creator)='pending' or forge_beyond.process_ranked(d.rival)='pending' then
    raise sqlstate 'PT409' using message='Las marcas aún se están actualizando'; end if;
   perform forge_ranked.view_period(d.creator,'current');
   perform forge_ranked.view_period(d.rival,'current');
   perform forge_ranked.index_owner(d.creator,d.version);
   perform forge_ranked.index_owner(d.rival,d.version);
   d.initial_a:=forge_beyond.duel_score(d.creator,d,today-89,today);
   d.initial_b:=forge_beyond.duel_score(d.rival,d,today-89,today);
   if d.mode='improve' and (coalesce(d.initial_a,0)<50 or coalesce(d.initial_b,0)<50) then
     raise sqlstate 'PT422' using message='La mejora requiere una marca definitiva inicial de al menos 50 puntos en ambos atletas'; end if;
   if d.mode='goals' then d.initial_a:=0;d.initial_b:=0;end if;
   update forge_beyond.duels set status='accepted',accepted_at=now(),initial_a=d.initial_a,initial_b=d.initial_b where id=d.id returning * into d;
 elsif p_action='reject' and d.status='pending' and d.rival=u then
   update forge_beyond.duels set status='rejected' where id=d.id returning * into d;
 elsif p_action='cancel' and ((d.status='pending' and d.creator=u) or d.status='accepted') and today<d.ends then
   update forge_beyond.duels set status='cancelled' where id=d.id returning * into d;
 else raise sqlstate 'PT409' using message='Esta acción ya no está disponible'; end if;
 return forge_beyond.duel_item(d,u,false);
end $$;

-- Repeat wins over one rival count once per calendar month for the title ledger.
create function forge_beyond.duel_titles(p_owner uuid) returns table(id text,target integer,progress integer)
language sql stable set search_path='' as $$
 with eligible as (
  select d.*,case when creator=p_owner then rival else creator end opponent,
    case when creator=p_owner then initial_a else initial_b end own_initial,
    case when creator=p_owner then initial_b else initial_a end rival_initial
  from forge_beyond.duels d where (creator=p_owner or rival=p_owner) and status in ('finished','tie')
 ), stats as (
  select count(distinct (opponent,date_trunc('month',ends::timestamp))) played,
   count(distinct (opponent,date_trunc('month',ends::timestamp))) filter(where winner=p_owner) wins,
   count(distinct opponent) filter(where winner=p_owner) rivals,
   count(*) filter(where winner=p_owner and rival_initial-own_initial>=120 and mode<>'goals') giant,
   count(*) filter(where winner=p_owner and rival_initial-own_initial>=60 and mode<>'goals') comeback,
   count(*) filter(where winner=p_owner and rival_initial>=880 and mode<>'goals') olympus,
   count(*) filter(where winner=p_owner and exists(select from eligible past where past.opponent=eligible.opponent and past.ends<eligible.ends and past.winner=past.opponent)) revenge
  from eligible
 )
 select 'duel-'||key,threshold,least(100000,n)::int from stats cross join lateral(values
  ('first',1,played),('steel',3,played),('nemesis',3,rivals),('giant',1,giant),('comeback',1,comeback),
  ('master',8,wins),('king',15,wins),('executioner',1,olympus),('eternal',12,played),('revenge',1,revenge),
  ('champion',5,wins),('pro',20,played)
 ) v(key,threshold,n)
$$;
insert into forge_ranked.titles values
 ('duel-first','Primer rival','common','Completa tu primer duelo con resultado válido.','duel',null,1),
 ('duel-steel','Rival de acero','uncommon','Completa tres duelos válidos, contando uno por rival y mes.','duel',null,3),
 ('duel-nemesis','Némesis','rare','Gana frente a tres rivales distintos.','duel',null,3),
 ('duel-giant','El matagigantes','legendary','Gana ante un rival con 120 puntos iniciales más.','duel',null,1),
 ('duel-comeback','Remontada épica','epic','Gana tras empezar con al menos 60 puntos menos.','duel',null,1),
 ('duel-master','Maestro de los duelos','epic','Suma ocho victorias válidas, una por rival y mes.','duel',null,8),
 ('duel-king','Rey de los duelos','mythic','Suma quince victorias válidas, una por rival y mes.','duel',null,15),
 ('duel-executioner','Verdugo del Olimpo','mythic','Vence a un rival con al menos 880 puntos iniciales.','duel',null,1),
 ('duel-eternal','El eterno rival','legendary','Completa doce duelos válidos, uno por rival y mes.','duel',null,12),
 ('duel-revenge','Señor de la revancha','rare','Vence a un rival que te ganó un duelo anterior.','duel',null,1),
 ('duel-champion','Campeón de la forja','legendary','Suma cinco victorias válidas, una por rival y mes.','duel',null,5),
 ('duel-pro','Duelista profesional','legendary','Completa veinte duelos válidos, uno por rival y mes.','duel',null,20);
alter function forge_ranked.title_progress(uuid,smallint,jsonb) rename to title_progress_v22;
create function forge_ranked.title_progress(p_owner uuid,p_version smallint,p_history jsonb)
returns table(id text,title text,rarity text,condition text,target integer,progress integer)
language sql stable set search_path='' as $$
 select * from forge_ranked.title_progress_v22(p_owner,p_version,p_history) where id not like 'duel-%'
 union all
 select t.id,t.title,t.rarity,t.condition,d.target,d.progress from forge_beyond.duel_titles(p_owner) d join forge_ranked.titles t using(id)
$$;
create function forge_beyond.unlock_duel_titles(p_owner uuid) returns integer language plpgsql set search_path='' as $$
declare claimed int;
begin
 insert into forge_ranked.user_titles(owner,title,seen)
 select p_owner,id,true from forge_beyond.duel_titles(p_owner) where progress>=target on conflict do nothing;
 get diagnostics claimed=row_count;
 return claimed;
end $$;

alter table forge_beyond.duels enable row level security;
revoke all on all tables in schema forge_beyond from public,anon,authenticated;
revoke all on all functions in schema forge_beyond from public,anon,authenticated;
revoke all on function forge_ranked.title_progress(uuid,smallint,jsonb),public.forge_duels(text,jsonb) from public,anon,authenticated;
grant execute on function public.forge_duels(text,jsonb) to authenticated;
commit;
