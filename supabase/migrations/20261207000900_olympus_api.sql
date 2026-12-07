begin;
create function forge_ranked.refresh(p_owner uuid,p_workout text default null,p_announce boolean default false,p_validate boolean default false)
returns void language plpgsql set search_path='' as $$
declare today date:=forge_ranked.today(); ver smallint; span integer; season_id text;
 prior jsonb; current_scores jsonb; lifetime jsonb; prom record; day_to_check record;
begin
 select s.id,s.version,v.recent_days into season_id,ver,span from forge_ranked.seasons s join forge_ranked.versions v on v.id=s.version
 where today>=s.starts and today<s.ends;
 if ver is null then select id,recent_days into ver,span from forge_ranked.versions order by id desc limit 1; end if;
 perform forge_ranked.index_owner(p_owner,ver);
 select data into prior from forge_ranked.snapshots where owner=p_owner and version=ver and period='current';
 current_scores:=forge_ranked.scores(p_owner,ver,today-span+1,today);
 lifetime:=forge_ranked.historical(p_owner,ver,today);
 insert into forge_ranked.snapshots(owner,version,period,as_of,data) values
   (p_owner,ver,'current',today,current_scores),(p_owner,ver,'historical',today,lifetime)
 on conflict(owner,version,period) do update set data=excluded.data,as_of=excluded.as_of;

 if p_validate then
  for day_to_check in select distinct e.version,(e.data->>'asOf')::date as date,v.recent_days
    from forge_ranked.events e join forge_ranked.versions v on e.version=v.id
    where e.owner=p_owner
  loop
   delete from forge_ranked.events e where e.owner=p_owner and e.version=day_to_check.version
    and (e.data->>'asOf')::date=day_to_check.date and not exists(
     select from jsonb_to_recordset(forge_ranked.scores(p_owner,day_to_check.version,
        day_to_check.date-day_to_check.recent_days+1,day_to_check.date))
      s(scope text,subject text,mode text,rank int,official boolean)
     where s.scope=e.scope and s.subject=e.subject and s.mode=e.mode and s.official and s.rank>=e.after_rank);
  end loop;
 end if;

 if p_announce and p_workout is not null then
   for prom in
    select next,old from jsonb_array_elements(current_scores) next
    left join lateral (select o from jsonb_array_elements(coalesce(prior,'[]')) o
      where o->>'scope'=next->>'scope' and o->>'subject'=next->>'subject' and o->>'mode'=next->>'mode' and o->'official'='true') prev(old) on true
    where next->'official'='true' and next->>'scope' in ('exercise','muscle','global')
     and (old is null or (next->>'rank')::int>(old->>'rank')::int)
     and (next->>'mode'='absolute' or (select profile->'relative'='true' from forge_private.members where uid=p_owner))
   loop
    insert into forge_ranked.events(owner,workout,version,season,scope,subject,mode,before_rank,after_rank,before_points,after_points,data)
    values(p_owner,p_workout,ver,season_id,prom.next->>'scope',prom.next->>'subject',prom.next->>'mode',
      (prom.old->>'rank')::smallint,(prom.next->>'rank')::smallint,(prom.old->>'points')::int,(prom.next->>'points')::int,
      jsonb_build_object('asOf',today,'best',prom.next->'record'))
    on conflict do nothing;
   end loop;
 end if;

 insert into forge_ranked.user_titles(owner,title,workout,seen)
 select p_owner,t.id,p_workout,not p_announce
 from forge_ranked.title_progress(p_owner,ver,lifetime) t where t.progress>=t.target
 on conflict(owner,title) do nothing;
 if p_validate then
  delete from forge_ranked.user_titles u where u.owner=p_owner and not exists(
   select from forge_ranked.title_progress(p_owner,ver,lifetime) t where t.id=u.title and t.progress>=t.target);
 end if;
end $$;

create function forge_ranked.observe_workout() returns trigger language plpgsql security definer set search_path='' as $$
declare u uuid; wid text; doc jsonb; old_doc jsonb; v record; today date:=forge_ranked.today();
 announce boolean; correction boolean;
begin
 if tg_op='DELETE' then
   if old.kind<>'workout' then return null; end if;
   u:=old.owner; wid:=old.id; old_doc:=old.data;
 else
   if new.kind<>'workout' then return null; end if;
   u:=new.owner; wid:=new.id; doc:=new.data;
   if tg_op='UPDATE' then
     if new.data=old.data then return null; end if;
     old_doc:=old.data;
   end if;
 end if;
 if doc->>'ended' is null and old_doc->>'ended' is null then return null; end if;
 if not exists(select from forge_private.members where uid=u) then return null; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 correction:=old_doc->>'ended' is not null;
 announce:=doc->>'ended' is not null
   and ((doc->>'ended')::timestamptz at time zone 'Europe/Madrid')::date between today-1 and today;
 if correction then
   -- Keep a previously seen celebration if its new award can still be justified.
   if doc->>'ended' is null then delete from forge_ranked.events where owner=u and workout=wid; end if;
 end if;
 for v in select id,recent_days from forge_ranked.versions loop
   delete from forge_ranked.checkpoints c where c.owner=u and c.version=v.id and
     exists(select from (values (doc),(old_doc)) d(document)
       cross join lateral (select ((document->>'started')::timestamptz at time zone 'Europe/Madrid')::date as first_day) checkpoint
       where c.day between checkpoint.first_day and checkpoint.first_day+v.recent_days-1);
   if doc is null then delete from forge_ranked.marks where owner=u and workout=wid and version=v.id;
   else perform forge_ranked.index_workout(u,wid,doc,v.id); end if;
 end loop;
 delete from forge_ranked.snapshots where owner=u and period not in ('current','historical');
 insert into forge_ranked.pending(owner,workout,count,announce,validate_history) values (u,wid,1,coalesce(announce,false),correction)
 on conflict(owner) do update set count=forge_ranked.pending.count+1,announce=false,
   validate_history=(forge_ranked.pending.validate_history or excluded.validate_history);
 return null;
end $$;

create function forge_ranked.drain() returns trigger language plpgsql security definer set search_path='' as $$
declare p forge_ranked.pending%rowtype;
begin
 delete from forge_ranked.pending where owner=new.owner returning * into p;
 if found then perform forge_ranked.refresh(p.owner,case when p.count=1 then p.workout end,p.announce and p.count=1,p.validate_history); end if;
 return null;
end $$;
create function forge_ranked.baseline() returns trigger language plpgsql security definer set search_path='' as $$
declare u uuid; document jsonb; ver smallint;
begin
 if tg_op='DELETE' then
   if old.kind<>'workout' then return old; end if;
   u:=old.owner; document:=old.data;
 else
   if new.kind<>'workout' then return new; end if;
   u:=new.owner; document:=new.data;
   if tg_op='UPDATE' and document->>'ended' is null then document:=old.data; end if;
 end if;
 if document->>'ended' is not null and exists(select from forge_private.members where uid=u) then
   select version into ver from forge_ranked.seasons where forge_ranked.today()>=starts and forge_ranked.today()<ends;
   if not exists(select from forge_ranked.pending where owner=u)
      and not exists(select from forge_ranked.snapshots where owner=u and version=ver and period='current' and as_of=forge_ranked.today()) then
      perform pg_advisory_xact_lock(hashtextextended(u::text,0));
      perform forge_ranked.refresh(u);
   end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger forge_ranked_baseline before insert or update or delete on public.forge_records
 for each row execute function forge_ranked.baseline();

create trigger forge_ranked_watch after insert or update or delete on public.forge_records
 for each row execute function forge_ranked.observe_workout();
create constraint trigger forge_ranked_refresh after insert on forge_ranked.pending
 deferrable initially deferred for each row execute function forge_ranked.drain();

create function forge_ranked.observe_consent() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if coalesce(new.profile->'relative'='true',false)=coalesce(old.profile->'relative'='true',false) then return null; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.uid::text,0));
 if new.profile->'relative'='true' then
   delete from forge_ranked.indexed_owners where owner=new.uid;
 else
   delete from forge_ranked.marks where owner=new.uid and mode='relative';
   update forge_ranked.events set seen=true where owner=new.uid and mode='relative' and not seen;
 end if;
 delete from forge_ranked.snapshots where owner=new.uid;
 delete from forge_ranked.checkpoints where owner=new.uid;
 perform forge_ranked.refresh(new.uid);
 return null;
end $$;
create trigger forge_ranked_consent after update of profile on forge_private.members
 for each row execute function forge_ranked.observe_consent();

create function forge_ranked.active_version() returns smallint language sql stable set search_path='' as $$
 select coalesce((select version from forge_ranked.seasons where forge_ranked.today()>=starts and forge_ranked.today()<ends),
    (select max(id) from forge_ranked.versions))
$$;
create function forge_ranked.view_period(p_owner uuid,p_period text) returns jsonb
language plpgsql set search_path='' as $$
declare today date:=forge_ranked.today(); ver smallint:=forge_ranked.active_version();
   season forge_ranked.seasons%rowtype; snapshot jsonb; obtain jsonb;
begin
 if p_period in ('current','historical') then
   select data into snapshot from forge_ranked.snapshots where owner=p_owner and version=ver and period=p_period and as_of=today;
   if snapshot is null and pg_try_advisory_xact_lock(hashtextextended(p_owner::text,0)) then
      perform forge_ranked.refresh(p_owner);
      select data into snapshot from forge_ranked.snapshots where owner=p_owner and version=ver and period=p_period and as_of=today;
   end if;
   return coalesce(snapshot,'[]');
 end if;
 select * into season from forge_ranked.seasons where id=p_period and starts<=today;
 if not found then raise sqlstate 'PT422' using message='Temporada no disponible'; end if;
 select data into snapshot from forge_ranked.snapshots where owner=p_owner and version=season.version and period=p_period
    and as_of=least(today,season.ends-1);
 if snapshot is null and pg_try_advisory_xact_lock(hashtextextended(p_owner::text,0)) then
   perform forge_ranked.index_owner(p_owner,season.version);
   snapshot:=forge_ranked.scores(p_owner,season.version,season.starts,least(today,season.ends-1));
   insert into forge_ranked.snapshots values(p_owner,season.version,p_period,least(today,season.ends-1),snapshot)
     on conflict(owner,version,period) do update set data=excluded.data,as_of=excluded.as_of;
   if season.ends<=today then
     select s into obtain from jsonb_array_elements(snapshot) s
      where s->'official'='true' and s->>'mode'='absolute' and s->>'scope' in ('muscle','global')
      order by (s->>'points')::int desc limit 1;
     if obtain is not null then
        insert into forge_ranked.season_rewards(owner,season,rank,points)
        values(p_owner,season.id,(obtain->>'rank')::smallint,(obtain->>'points')::int)
        on conflict on constraint season_rewards_pkey do update set rank=excluded.rank,points=excluded.points;
     else delete from forge_ranked.season_rewards where owner=p_owner and forge_ranked.season_rewards.season=p_period; end if;
   end if;
 end if;
 return coalesce(snapshot,'[]');
end $$;

-- Existing social surfaces receive the title only with the achievements audience.
create or replace function forge_private.identity(p_uid uuid,p_details boolean default false)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',m.id,'username',m.username,'display',coalesce(nullif(m.profile->>'display',''),m.username),
  'avatar',coalesce(m.profile->>'avatar',''),'olympusTitle',case when forge_private.can_view(auth.uid(),p_uid,'achievements')
    then (select jsonb_build_object('id',t.id,'title',t.title,'rarity',t.rarity)
          from forge_ranked.equipped e join forge_ranked.titles t on t.id=e.title where e.owner=p_uid) end) ||
 case when p_details then jsonb_build_object('joined',m.joined,'bio',coalesce(m.profile->>'bio',''),'banner',coalesce(m.profile->>'banner','')) else '{}'::jsonb end
 from forge_private.members m where m.uid=p_uid
$$;

create function public.forge_ranked_home(p_period text default 'current')
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me(); scores jsonb; history jsonb; ver smallint:=forge_ranked.active_version(); today date:=forge_ranked.today(); closed record; relative boolean;
begin
 scores:=forge_ranked.view_period(u,p_period);
 history:=forge_ranked.view_period(u,'historical');
 select coalesce(profile->'relative'='true',false) into relative from forge_private.members where uid=u;
 for closed in select s.id from forge_ranked.seasons s
   where s.ends<=today and (exists(select from forge_ranked.season_rewards r where r.owner=u and r.season=s.id)
     or (s.ends>today-366*3 and exists(select from forge_ranked.marks m
       where m.owner=u and m.mode='absolute' and m.day>=s.starts and m.day<s.ends)))
 loop
   perform forge_ranked.view_period(u,closed.id);
 end loop;
 return jsonb_build_object('identity',forge_private.identity(u),'version',coalesce((select s.version from forge_ranked.seasons s where s.id=p_period),ver),'id',p_period,
  'relative',relative,
  'scores',(select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(scores) x
      where x->>'mode'='absolute' or relative),
  'rules',(select jsonb_agg(jsonb_build_object('exercise',r.exercise,'family',r.family,
    'subgroup',r.subgroup,'model',r.model,'equipment',r.equipment,'reference',r.reference,
    'relative_reference',r.relative_reference,'calibration',r.calibration) order by r.exercise)
    from forge_ranked.exercise_rules r where r.version=coalesce((select s.version from forge_ranked.seasons s where s.id=p_period),ver)),
  'families',(select jsonb_agg(to_jsonb(f) order by f.muscle,f.weight desc) from forge_ranked.families f
    where f.version=coalesce((select s.version from forge_ranked.seasons s where s.id=p_period),ver)),
  'seasons',(select jsonb_agg(to_jsonb(s) order by s.starts desc) from
    (select * from forge_ranked.seasons where starts<=today order by starts desc limit 12) s),
  'rewards',(select coalesce(jsonb_agg(to_jsonb(r)-'owner' order by r.season desc),'[]')
    from forge_ranked.season_rewards r where r.owner=u),
  'titles',(select coalesce(jsonb_agg((to_jsonb(t)-'condition'-'progress'-'target')||
    jsonb_build_object('condition',case when t.rarity='secret' and x.earned is null then 'Condición secreta' else t.condition end,
    'progress',case when t.rarity='secret' and x.earned is null then null else least(t.progress,t.target) end,
    'target',case when t.rarity='secret' and x.earned is null then null else t.target end,
    'earned',x.earned,'seen',x.seen,'equipped',coalesce(e.title=t.id,false),'workout',x.workout)
    order by t.id),'[]') from forge_ranked.title_progress(u,ver,history) t
    left join forge_ranked.user_titles x on x.owner=u and x.title=t.id left join forge_ranked.equipped e on e.owner=u),
  'events',(select coalesce(jsonb_agg(to_jsonb(e)-'owner' order by captured desc,id desc),'[]')
    from (select r.id,r.workout,r.version,r.season,r.scope,r.subject,r.mode,r.before_rank,r.after_rank,
        r.before_points,r.after_points,r.captured,r.seen,r.data||jsonb_build_object('titles',
          (select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'rarity',t.rarity)),'[]')
           from forge_ranked.user_titles x join forge_ranked.titles t on t.id=x.title where x.owner=u and x.workout=r.workout)) as data
      from forge_ranked.events r where r.owner=u and (r.mode='absolute' or relative) order by r.captured desc,r.id desc limit 100) e)
 );
end $$;

create function public.forge_ranked_summary()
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
 'rules',(select coalesce(jsonb_agg(jsonb_build_object('exercise',exercise,'calibration',calibration)),'[]')
     from forge_ranked.exercise_rules where version=forge_ranked.active_version()));
end $$;

create function public.forge_ranked_exercise_history(p_exercise text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me(); ver smallint:=forge_ranked.active_version(); last_day date:=forge_ranked.today();
 span integer; timeline jsonb;
begin
 if not exists(select from forge_ranked.exercise_rules where version=ver and exercise=p_exercise) then
   raise sqlstate 'PT422' using message='Ejercicio competitivo no disponible';
 end if;
 perform forge_ranked.view_period(u,'current');
 select recent_days into span from forge_ranked.versions where id=ver;
 with checkpoints as (
   select generate_series((last_day-364)::timestamp,last_day::timestamp,interval '7 days')::date as day
 ), points as (
   select c.day,max(m.points) as points from checkpoints c
   join forge_ranked.marks m on m.owner=u and m.version=ver and m.exercise=p_exercise and m.mode='absolute'
     and m.calibrated and m.day between c.day-span+1 and c.day
   group by c.day having count(distinct m.day)>=(select min_days from forge_ranked.versions where id=ver)
 )
 select coalesce(jsonb_agg(jsonb_build_object('date',day,'points',points,'rank',forge_ranked.division(points)) order by day),'[]')
 into timeline from points;
 return jsonb_build_object('timeline',timeline,'events',(select coalesce(jsonb_agg(to_jsonb(e)-'owner' order by captured desc),'[]')
  from (select * from forge_ranked.events where owner=u and scope='exercise' and subject=p_exercise and mode='absolute'
    order by captured desc,id desc limit 50) e));
end $$;

create function public.forge_ranked_board(p_scope text default 'global',p_subject text default 'global',
 p_mode text default 'absolute',p_period text default 'current',p_club bigint default null,p_compare boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me(); participant record; values_to_rank jsonb:='[]'; point jsonb; scores jsonb;
 history jsonb; s date; stop date:=forge_ranked.today(); ver smallint:=forge_ranked.active_version(); span integer;
 output jsonb; past_start date; past_end date; previous jsonb:='[]'; old_point jsonb;
begin
 if p_scope not in ('exercise','muscle','global') or p_mode not in ('absolute','relative') or length(p_subject)>100
    or length(p_period)>50 then raise sqlstate 'PT422' using message='Filtros competitivos no válidos'; end if;
 if p_period not in ('current','historical') then
    select c.starts,least(c.ends-1,stop),c.version into s,stop,ver from forge_ranked.seasons c where c.id=p_period and c.starts<=stop;
    if not found then raise sqlstate 'PT422' using message='Temporada no disponible'; end if;
 end if;
 select recent_days into span from forge_ranked.versions where id=ver;
 if p_period='current' then s:=stop-span+1; past_end:=stop-7; past_start:=s-7; end if;
 for participant in select m.uid,m.id,m.profile from forge_private.competitors(u,p_club) c join forge_private.members m using(uid)
  where forge_private.can_view(u,m.uid,'rankings')
   and (not p_compare or forge_private.can_view(u,m.uid,'statistics'))
   and (p_mode='absolute' or m.profile->'relative'='true')
   order by m.uid
 loop
   scores:=forge_ranked.view_period(participant.uid,p_period);
   select x into point from jsonb_array_elements(scores) x
    where x->>'scope'=p_scope and x->>'subject'=p_subject and x->>'mode'=p_mode and x->'official'='true';
   if point is null then continue; end if;
   history:='[]';
   if p_period='current' then
     select x into old_point from jsonb_array_elements(forge_ranked.scores(participant.uid,ver,past_start,past_end)) x
      where x->>'scope'=p_scope and x->>'subject'=p_subject and x->>'mode'=p_mode and x->'official'='true';
     if old_point is not null then previous:=previous||jsonb_build_array(jsonb_build_object('id',participant.id,'points',old_point->'points')); end if;
   end if;
   if p_compare then
     -- Weekly snapshots limit comparisons to 14 evaluations per athlete and omit missing periods.
     select coalesce(jsonb_agg(jsonb_build_object('date',d.day::date,'points',x->'points') order by d.day),'[]') into history
     from generate_series((greatest(coalesce(s,stop-90),stop-90))::timestamp,stop::timestamp,interval '7 days') d(day)
     cross join lateral jsonb_array_elements(forge_ranked.scores(participant.uid,ver,case when p_period in ('current','historical') then d.day::date-span+1 else s end,d.day::date)) x
     where x->>'scope'=p_scope and x->>'subject'=p_subject and x->>'mode'=p_mode and x->'official'='true';
   end if;
   values_to_rank:=values_to_rank||jsonb_build_array(forge_private.identity(participant.uid)||(point-'record')||
     jsonb_build_object('record',case when forge_private.can_view(u,participant.uid,'records') then (point->'record')-'machine' end,
       'strongest',case when p_compare and p_scope='global' then (select jsonb_build_object('muscle',x->>'subject','points',x->'points')
         from jsonb_array_elements(scores) x where x->>'scope'='muscle' and x->>'subject'<>'Cardio'
           and x->>'mode'=p_mode and x->'official'='true' order by (x->>'points')::int desc limit 1) end)||
     jsonb_build_object('history',history,'own',participant.uid=u,'ascents',case when p_compare then
       (select coalesce(jsonb_agg(jsonb_build_object('before',before_rank,'after',after_rank,'day',captured::date) order by captured desc),'[]')
        from (select * from forge_ranked.events e where e.owner=participant.uid and e.scope=p_scope and e.subject=p_subject
          and e.mode=p_mode and (s is null or e.captured::date>=s) and e.captured::date<=stop order by captured desc limit 10) events)
       else '[]'::jsonb end));
 end loop;
 with past as (
   select item->'id' id,rank() over(order by (item->>'points')::int desc) previous_position from jsonb_array_elements(previous) item
 ), ranking as (
   select item,rank() over(order by (item->>'points')::int desc) position from jsonb_array_elements(values_to_rank) item
 )
 select coalesce(jsonb_agg((r.item-'workout')||jsonb_build_object('position',r.position,'positionChange',past.previous_position-r.position)
     order by r.position,(r.item->>'id')::bigint),'[]') into output
 from ranking r left join past on past.id=r.item->'id';
 return jsonb_build_object('entries',output,'version',ver);
end $$;

create function public.forge_ranked_equip(p_title text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me();
begin
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if p_title is null then delete from forge_ranked.equipped where owner=u;
 elsif exists(select from forge_ranked.user_titles where owner=u and title=p_title) then
   insert into forge_ranked.equipped values(u,p_title) on conflict(owner) do update set title=excluded.title;
 else raise sqlstate 'PT403' using message='Este título todavía está bloqueado'; end if;
 return forge_private.identity(u);
end $$;

create function public.forge_ranked_ack(p_events bigint[] default '{}',p_titles text[] default '{}')
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me();
begin
 if cardinality(p_events)>500 or cardinality(p_titles)>100 then raise sqlstate 'PT422' using message='Demasiados eventos'; end if;
 update forge_ranked.events set seen=true where owner=u and id=any(p_events);
 update forge_ranked.user_titles set seen=true where owner=u and title=any(p_titles);
end $$;

create function public.forge_ranked_inbox()
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me(); output jsonb; unlocks jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 with claimed as (
   update forge_ranked.events set seen=true where owner=u and not seen
     and (mode='absolute' or (select profile->'relative'='true' from forge_private.members where uid=u))
   returning *
 )
 select coalesce(jsonb_agg(to_jsonb(c)-'owner' order by after_rank-coalesce(before_rank,0) desc,id),'[]') into output from claimed c;
 with claimed as (update forge_ranked.user_titles set seen=true where owner=u and not seen returning title,earned)
 select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'condition',t.condition,'rarity',t.rarity,'earned',c.earned)),'[]')
 into unlocks from claimed c join forge_ranked.titles t on t.id=c.title;
 return jsonb_build_object('events',output,'titles',unlocks);
end $$;

revoke all on all functions in schema forge_ranked from public,anon,authenticated;
revoke all on all sequences in schema forge_ranked from public,anon,authenticated;
revoke all on function public.forge_ranked_home(text),public.forge_ranked_summary(),public.forge_ranked_exercise_history(text),
 public.forge_ranked_board(text,text,text,text,bigint,boolean),public.forge_ranked_equip(text),public.forge_ranked_ack(bigint[],text[]),public.forge_ranked_inbox()
 from public,anon,authenticated;
grant execute on function public.forge_ranked_home(text),public.forge_ranked_summary(),public.forge_ranked_exercise_history(text),
 public.forge_ranked_board(text,text,text,text,bigint,boolean),public.forge_ranked_equip(text),public.forge_ranked_ack(bigint[],text[]),public.forge_ranked_inbox()
 to authenticated;
commit;
