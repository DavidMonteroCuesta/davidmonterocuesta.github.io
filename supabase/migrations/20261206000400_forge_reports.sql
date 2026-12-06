begin;
create function forge_private.workouts(p_user uuid)
returns table(id text, day date, duration numeric, data jsonb)
language sql stable set search_path='' as $$
 select r.id,( (r.data->>'started')::timestamptz at time zone 'Europe/Madrid')::date,
   extract(epoch from (r.data->>'ended')::timestamptz-(r.data->>'started')::timestamptz),r.data
 from public.forge_records r where r.owner=p_user and r.kind='workout' and r.data->>'ended' is not null
$$;

create function forge_private.sets(p_user uuid,p_exercise text default '',p_equipment text default '',p_muscle text default '',
 p_warmups boolean default false,p_zone text default 'Europe/Madrid',p_formula text default 'Epley')
returns table(workout text,day date,elapsed numeric,exercise text,mode text,weight numeric,reps numeric,
 volume numeric,rm numeric,distance numeric,cardio numeric,body numeric,signature text,exercise_name text,
 set_duration numeric,assistance numeric,started timestamptz)
language sql stable set search_path='' as $$
 with flat as (
  select w.id,w.day,w.duration,w.data, ex.value->'exercise' e,s.value s
  from forge_private.workouts(p_user) w
  cross join lateral jsonb_array_elements(w.data->'exercises') ex
  cross join lateral jsonb_array_elements(ex.value->'sets') s
  where s.value->'done'='true'::jsonb and (p_warmups or coalesce(s.value->>'type','') not in ('Calentamiento','Aproximación'))
 ), matched as (
  select f.*,coalesce((f.s->>'weight')::numeric,0)+case when f.e->>'mode'='smith' and f.e->>'smith'='discs'
   then coalesce((f.e->>'barWeight')::numeric,0) else 0 end kg,
   coalesce((f.s->>'reps')::numeric,0) n
  from flat f left join public.forge_catalog b on b.id=p_exercise
  where (p_muscle='' or f.e->>'group'=p_muscle)
   and (p_exercise='' or (
    b.id is not null and (f.e->>'id'=b.id or f.e->>'sharedExercise'=b.id)
    and f.e->>'mode'=b.detail->>'mode'
    and coalesce(f.e->>'side','Bilateral')=coalesce(b.detail->>'side','Bilateral')
    and f.e->>'mode' not in ('unilateral','assisted','weighted')
    and (f.e->>'mode'<>'smith' or coalesce(f.e->>'smith','total') in ('total','effective'))
    and case when b.detail->>'equipment' in ('Máquina','Polea','Smith','Prensa','Asistida') or b.detail->>'mode'='smith'
      then p_equipment<>'' and lower(btrim(f.e->>'sharedEquipment'))=lower(btrim(p_equipment))
      else coalesce(f.e->>'equipment','')=coalesce(b.detail->>'equipment','') end
   ))
 )
 select id,((data->>'started')::timestamptz at time zone p_zone)::date,duration,e->>'id',e->>'mode',
   case when e->>'mode' in ('total','dumbbell','unilateral','smith','weighted','loaded_duration') then kg else 0 end,n,
   case when e->>'mode' in ('body','assisted','cardio','duration') then 0
    when e->>'mode'='dumbbell' then 2*kg*n
    when e->>'mode'='unilateral' and s->>'side'='Ambos'
      then kg*n+coalesce((s->>'rightWeight')::numeric,kg)*coalesce((s->>'rightReps')::numeric,n)
    else kg*n end,
   case when e->>'mode' in ('total','dumbbell','smith') and n between 1 and 10
    then kg*(case when n=1 then 1 when p_formula='Brzycki' then 36/(37-n) else 1+n/30 end) else 0 end,
   coalesce((s->>'distance')::numeric,0),
   case when e->>'mode'='cardio' then coalesce((s->>'duration')::numeric,0) else 0 end,
   (data->>'bodyWeight')::numeric,
   jsonb_build_array(e->>'id',e->>'mode',e->>'smith',e->>'barWeight',e->>'sharedEquipment')::text,
   e->>'name',coalesce((s->>'duration')::numeric,0),
   case when e->>'mode'='assisted' and n>0 then (s->>'weight')::numeric end,
   (data->>'started')::timestamptz
 from matched
$$;

create function forge_private.records(p_user uuid,p_warmups boolean default false,
 p_zone text default 'Europe/Madrid',p_formula text default 'Epley')
returns table(workout text,day date,exercise text,label text,value numeric,exercise_name text,started timestamptz)
language sql stable set search_path='' as $$
 with sets as (select * from forge_private.sets(p_user,'','','',p_warmups,p_zone,p_formula)),
 per_session as (
  select s.workout,s.day,s.exercise,s.signature,max(s.weight) weight,max(s.reps) reps,
    sum(s.volume) volume,max(s.rm) rm,max(s.distance) distance,max(s.set_duration) duration,
    min(s.exercise_name) exercise_name,min(s.started) started
  from sets s group by 1,2,3,4
 ), metrics as (
  select p.workout,p.day,p.exercise,p.signature,p.exercise_name,p.started,m.label,m.value
   from per_session p cross join lateral (values('Carga',p.weight),('Repeticiones',p.reps),
   ('Volumen',p.volume),('1RM estimado',p.rm),('Distancia',p.distance),('Duración',p.duration)) m(label,value)
   where m.value>0
  union all
  select s.workout,s.day,s.exercise,s.signature,min(s.exercise_name),min(s.started),
   'Carga · '||s.reps||' reps',max(s.weight)
   from sets s where s.reps>0 and s.weight>0 group by s.workout,s.day,s.exercise,s.signature,s.reps
  union all
  select s.workout,s.day,s.exercise,s.signature,min(s.exercise_name),min(s.started),
   'Menor asistencia · '||s.reps||' reps',-min(s.assistance)
   from sets s where s.reps>0 and s.assistance is not null group by s.workout,s.day,s.exercise,s.signature,s.reps
 ), compared as (
  select m.*, max(m.value) over(partition by m.signature,m.label order by m.started,m.workout rows between unbounded preceding and 1 preceding) prior
  from metrics m
 )
 select c.workout,c.day,c.exercise,c.label,round(abs(c.value),2),c.exercise_name,c.started
 from compared c where c.prior is null or c.value>c.prior
$$;

create function public.forge_my_records() returns jsonb language sql stable security definer set search_path='' as $$
 with me as (select forge_private.me() uid), prefs as (
  select me.uid,coalesce(r.data,'{}') data from me left join public.forge_records r
   on r.owner=me.uid and r.kind='settings' and r.id='preferences'
 )
 select coalesce(jsonb_agg(jsonb_build_object('exercise',m.exercise,'name',m.exercise_name,'type',m.label,'value',m.value,
 'date',m.day,'workout',m.workout) order by m.started desc,m.workout,m.label),'[]')
 from prefs cross join lateral forge_private.records(prefs.uid,coalesce(prefs.data->'warmups'='true',false),
   coalesce(prefs.data->>'timezone','Europe/Madrid'),coalesce(prefs.data->>'formula','Epley')) m
$$;

create function forge_private.lifetime(p_user uuid) returns jsonb language sql stable set search_path='' as $$
 with workouts as (select workout, min(day) as day, max(elapsed) elapsed from forge_private.sets(p_user) group by workout),
 totals as (select count(*) sessions,count(distinct day) filter(where elapsed>=60) active from workouts),
 records as (select count(*) marks from forge_private.records(p_user)),
 progress as (
   select signature,day,max(weight) weight from forge_private.sets(p_user) where weight>0 group by signature,day
 ), gain as (
   select max(delta) value from (select ((array_agg(weight order by day desc))[1]/nullif((array_agg(weight order by day))[1],0)-1)*100 delta
     from progress group by signature having count(*)>=3) g
 ), xp as (
   select sessions,marks,(active*40+least(marks,100)*5) xp,coalesce(gain.value,0) gain from totals,records,gain
 ), badges as (
   select 'workouts-'||n id, n||case when n=1 then ' entrenamiento' else ' entrenamientos' end label
     from xp cross join unnest(array[1,10,50,100,250]) n where sessions>=n
   union all select 'records-'||n,n||case when n=1 then ' récord' else ' récords' end from xp cross join unnest(array[1,10]) n where marks>=n
   union all select 'gain-'||n,'Mejora del '||n||' %' from xp cross join unnest(array[10,25]) n where gain>=n
 )
 select jsonb_build_object('xp',xp,'level',1+xp/200,'rank',(array['BRONZE','IRON','SILVER','GOLD','PLATINUM','DIAMOND','TITAN','FORGE LEGEND'])[1+least(7,(xp/800)::int)],
   'workouts',sessions,'records',marks,'badges',(select coalesce(jsonb_agg(to_jsonb(b)),'[]') from badges b))
 from xp
$$;

create function public.forge_profile(p_id bigint default null) returns jsonb language plpgsql
security definer set search_path='' as $$
declare u uuid:=forge_private.me(); target uuid; out jsonb; summary jsonb; sharing jsonb; badge jsonb;
begin
 select uid into target from forge_private.members where id=p_id;
 if p_id is null then target:=u; end if;
 select jsonb_object_agg(area,coalesce(forge_private.can_view(u,target,area),false)) into sharing
 from unnest(array['workouts','statistics','records','routines','achievements','activity','rankings']) area;
 if target is null or not exists(select from jsonb_each(sharing) where value='true') then
   raise sqlstate 'PT404' using message='Perfil no disponible';
 end if;
 out:=forge_private.identity(target,true)||jsonb_build_object('sharing',sharing);
 if sharing->'records'='true' or sharing->'statistics'='true' or sharing->'achievements'='true' then summary:=forge_private.lifetime(target); end if;
 if sharing->'records'='true' then out:=out||jsonb_build_object('records',summary->'records'); end if;
 if sharing->'statistics'='true' then out:=out||jsonb_build_object('workouts',summary->'workouts',
   'favorites',(select coalesce(jsonb_agg(r.id),'[]') from public.forge_records r join public.forge_catalog c using(id)
     where r.owner=target and r.kind='favorite')); end if;
 if sharing->'routines'='true' then out:=out||jsonb_build_object('routines',
   (select coalesce(jsonb_agg(jsonb_build_object('name',data->>'name','exercises',jsonb_array_length(data->'exercises'))),'[]')
    from public.forge_records where owner=target and kind='routine' and coalesce(data->'archived','false')<>'true')); end if;
 if sharing->'achievements'='true' then
   out:=out||(summary-'workouts'-'records');
   if target=u then
    for badge in select value from jsonb_array_elements(summary->'badges') loop
     insert into forge_private.social_events(owner,event) values(u,'achievement:'||(badge->>'id')) on conflict do nothing;
     if found then perform forge_private.notify(u,null,'achievement','Logro desbloqueado · '||(badge->>'label')); end if;
    end loop;
   end if;
 end if;
 return out;
end $$;

create function public.forge_competition(
 p_metric text default 'sessions',p_exercise text default '',p_equipment text default '',
 p_club bigint default null,p_start date default null,p_end date default null,p_reps integer default 5,
 p_muscle text default '',p_compare boolean default false,p_selected bigint[] default null
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=forge_private.me(); participant record; spec jsonb; values_data jsonb; count_sessions integer;
 first_value numeric; last_value numeric; best_value numeric; best_date date; best_reps numeric; improvement numeric;
 score numeric; bucket jsonb:='[]'; more jsonb; needs_exercise boolean;
begin
 if p_metric not in ('load','rm','atReps','relative','delta','percent','volume','reps','frequency','sessions',
   'days','weeks','sets','duration','distance','pace','cardio','records') or p_start>p_end
   or p_reps not between 1 and 100 or length(p_equipment)>80 or length(p_muscle)>40
   or cardinality(p_selected)>50 then raise sqlstate 'PT422' using message='Filtros no válidos'; end if;
 needs_exercise:=p_metric in ('load','rm','atReps','relative','delta','percent','volume','reps','frequency','distance','pace','cardio');
 select detail into spec from public.forge_catalog where id=p_exercise;
 if needs_exercise and spec is null then raise sqlstate 'PT422' using message='Elige un ejercicio del catálogo'; end if;
 if spec is not null and (spec->>'equipment' in ('Máquina','Polea','Smith','Prensa','Asistida') or spec->>'mode'='smith')
    and btrim(p_equipment)='' then
   return '{"entries":[],"reason":"Indica el identificador de máquina acordado por los participantes"}';
 end if;
 if spec is not null and p_metric in ('load','rm','atReps','relative','delta','percent','volume')
    and spec->>'mode' in ('unilateral','assisted','weighted','duration','loaded_duration') then
   return '{"entries":[],"reason":"Esta modalidad necesita una comparación especializada"}';
 end if;
 if p_metric in ('distance','pace','cardio') and spec->>'mode'<>'cardio' then
   return '{"entries":[],"reason":"Selecciona una actividad de cardio equivalente"}';
 end if;
 for participant in
   select m.uid,m.id,m.profile from forge_private.competitors(u,p_club) c join forge_private.members m using(uid)
   where (coalesce(cardinality(p_selected),0)=0 or m.id=any(p_selected))
    and forge_private.can_view(u,m.uid,case when p_compare then 'statistics' else 'rankings' end)
    and (p_metric<>'relative' or m.profile->'relative'='true')
    and (p_metric<>'records' or forge_private.can_view(u,m.uid,'records'))
 loop
   with sets as (
    select * from forge_private.sets(participant.uid,case when needs_exercise then p_exercise else '' end,p_equipment,p_muscle)
    where (p_start is null or day>=p_start) and (p_end is null or day<=p_end)
   ), sessions as (
    select workout,day,max(elapsed) elapsed,max(weight) load,max(reps) reps,max(rm) rm,sum(volume) volume,
      sum(distance) distance,sum(cardio) cardio,max(weight) filter(where reps=p_reps) exact,
      max(weight/nullif(body,0)) relative,count(*) sets
     from sets group by workout,day
   ), points as (
    select day,workout,reps,case p_metric when 'load' then load when 'rm' then rm when 'atReps' then exact
      when 'relative' then round(relative,1) when 'delta' then load when 'percent' then load
      when 'volume' then volume when 'reps' then reps when 'frequency' then 1 when 'sessions' then 1
      when 'sets' then sets when 'duration' then elapsed when 'distance' then distance when 'cardio' then cardio
      when 'pace' then 3600*distance/nullif(cardio,0) end value
    from sessions where p_metric not in ('days','weeks','records')
    union all select distinct day,'',null::numeric,1 from sessions where p_metric='days'
    union all select date_trunc('week',day::timestamp)::date,'',null::numeric,1 from sessions where p_metric='weeks'
      group by date_trunc('week',day::timestamp)
      having count(*)>=coalesce((select (data->>'weekly')::integer from public.forge_records
       where owner=participant.uid and kind='settings' and id='preferences'),4)
    union all select rec.day,rec.workout,null::numeric,1 from forge_private.records(participant.uid) rec
      where p_metric='records' and exists(select from sessions ss where ss.workout=rec.workout)
   )
   select coalesce(jsonb_agg(jsonb_build_object('date',day,'value',round(value,3),'reps',reps)
       order by day,workout) filter(where value>0),'[]'),(select count(*) from sessions)
    into values_data,count_sessions from points;
   if jsonb_array_length(values_data)=0 then continue; end if;
   first_value:=(values_data->0->>'value')::numeric;
   last_value:=(values_data->-1->>'value')::numeric;
   select (v->>'value')::numeric,(v->>'date')::date,(v->>'reps')::numeric into best_value,best_date,best_reps
      from jsonb_array_elements(values_data) v order by (v->>'value')::numeric desc,(v->>'date') limit 1;
   improvement:=null;
   if (select count(distinct value->>'date') from jsonb_array_elements(values_data))>=3 then
     improvement:=round((last_value/first_value-1)*100,2);
   end if;
   if p_metric in ('delta','percent') and improvement is null then continue; end if;
   if p_metric in ('sessions','days','weeks','records','frequency','sets','cardio','duration','distance','volume') then
      select sum((value->>'value')::numeric) into score from jsonb_array_elements(values_data);
   else score:=case p_metric when 'delta' then last_value-first_value when 'percent' then improvement else best_value end; end if;
   bucket:=bucket||jsonb_build_array(forge_private.identity(participant.uid)||jsonb_build_object('score',round(score,3),
     'best',best_value,'date',best_date,'latest',last_value,'progress',improvement,'sessions',count_sessions,
     'bestReps',best_reps,'points',case when p_compare then values_data else '[]'::jsonb end));
 end loop;
 select coalesce(jsonb_agg(item||jsonb_build_object('position',position) order by position,item->>'date',(item->>'id')::bigint),'[]') into more
 from (select item,rank() over(order by (item->>'score')::numeric desc) position from jsonb_array_elements(bucket) item) ranked;
 return jsonb_build_object('entries',more,'reason','');
end $$;

create function public.forge_feed(p_club bigint default null) returns jsonb language sql stable security definer set search_path='' as $$
 with me as (select forge_private.me() u), candidates as (
   select c.uid,me.u from me cross join lateral forge_private.competitors(me.u,p_club) c where forge_private.can_view(me.u,c.uid,'activity')
 ), events as (
   select c.uid,ss.day, jsonb_build_object('kind','workout','workout',ss.workout,
    'text','Completó un entrenamiento','detail',ss.quantity||' series de trabajo',
    'cheered',exists(select from forge_private.cheers where fan=c.u and owner=c.uid and workout=ss.workout)) event
   from candidates c cross join lateral (select workout,day,count(*) quantity from forge_private.sets(c.uid)
    group by workout,day order by day desc limit 10) ss where forge_private.can_view(c.u,c.uid,'workouts')
   union all select c.uid,r.day,jsonb_build_object('kind','record','text','Consiguió un récord personal',
    'detail',coalesce(k.detail->>'name',r.exercise_name,'Ejercicio personalizado')||' · '||r.label)
   from candidates c cross join lateral (select * from forge_private.records(c.uid) order by day desc limit 5) r
   left join public.forge_catalog k on k.id=r.exercise where forge_private.can_view(c.u,c.uid,'records')
   union all select c.uid,s.created::date,jsonb_build_object('kind','group','text','Se incorporó a un grupo','detail',g.name)
    from candidates c join forge_private.social_events s on s.owner=c.uid join forge_private.clubs g on s.event='group:'||g.id
    where (p_club is null or g.id=p_club) and forge_private.member(g.id,c.u) and forge_private.member(g.id,c.uid)
   union all select c.uid,s.created::date,jsonb_build_object('kind','achievement','text','Desbloqueó un logro','detail',b.value->>'label')
    from candidates c join forge_private.social_events s on s.owner=c.uid and s.event like 'achievement:%'
    cross join lateral jsonb_array_elements(forge_private.lifetime(c.uid)->'badges') b
    where s.event='achievement:'||(b.value->>'id') and forge_private.can_view(c.u,c.uid,'achievements')
 ), limited as (select * from events order by day desc limit 50)
 select coalesce(jsonb_agg(forge_private.identity(uid)||event||jsonb_build_object('date',day) order by day desc),'[]') from limited
$$;

revoke all on function public.forge_my_records(),public.forge_profile(bigint),public.forge_feed(bigint),
 public.forge_competition(text,text,text,bigint,date,date,integer,text,boolean,bigint[]) from public,anon,authenticated;
grant execute on function public.forge_my_records(),public.forge_profile(bigint),public.forge_feed(bigint),
 public.forge_competition(text,text,text,bigint,date,date,integer,text,boolean,bigint[]) to authenticated;
commit;
