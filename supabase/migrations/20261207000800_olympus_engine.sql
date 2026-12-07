begin;
create function forge_ranked.today() returns date language sql stable set search_path='' as $$
 select (now() at time zone 'Europe/Madrid')::date
$$;
create function forge_ranked.division(p_score integer) returns smallint language sql stable set search_path='' as $$
 select ordinal from forge_ranked.divisions where p_score between floor and ceiling
$$;
create function forge_ranked.points(p_performance numeric,p_reference numeric)
returns integer language sql immutable set search_path='' as $$
 select case when p_performance>0 and p_reference>0 then
    round(least(1000,900*power(p_performance/p_reference,.85)))::integer end
$$;
create function forge_ranked.epley(p_weight numeric,p_reps numeric)
returns numeric language sql immutable set search_path='' as $$
 select case when p_weight>0 and p_reps=1 then p_weight
   when p_weight>0 and p_reps between 2 and 10 then p_weight*(1+p_reps/30) end
$$;

create function forge_ranked.index_workout(p_owner uuid,p_id text,p_data jsonb,p_version smallint)
returns void language plpgsql set search_path='' as $$
begin
 delete from forge_ranked.marks where owner=p_owner and workout=p_id and version=p_version;
 if p_data->>'ended' is null or (p_data->>'ended')::timestamptz<=(p_data->>'started')::timestamptz then return; end if;
 insert into forge_ranked.marks(owner,workout,version,exercise,mode,day,points,calibrated,record)
 with series as (
   select r.*,s.value mark, lower(btrim(coalesce(e.value->'exercise'->>'sharedEquipment',''))) machine,
     nullif(s.value->>'weight','')::numeric kg,nullif(s.value->>'reps','')::numeric reps,
     nullif(s.value->>'rightWeight','')::numeric right_kg,nullif(s.value->>'rightReps','')::numeric right_reps,
     nullif(s.value->>'duration','')::numeric seconds,
     nullif(s.value->>'distance','')::numeric distance,
     case when (select profile->'relative'='true' from forge_private.members where uid=p_owner)
       then nullif(p_data->>'bodyWeight','')::numeric end athlete_weight
   from jsonb_array_elements(p_data->'exercises') e
   join forge_ranked.exercise_rules r on r.version=p_version and
     r.exercise=case when e.value->'exercise'->>'id' ~ '^ex-[0-9]{3}$' then e.value->'exercise'->>'id'
        else e.value->'exercise'->>'sharedExercise' end
     and r.mode=e.value->'exercise'->>'mode'
     and r.equipment=coalesce(e.value->'exercise'->>'equipment','')
     and r.side=coalesce(e.value->'exercise'->>'side','Bilateral')
     and (r.mode<>'smith' or coalesce(e.value->'exercise'->>'smith','total') in ('total','effective'))
   cross join lateral jsonb_array_elements(e.value->'sets') s
   where s.value->'done'='true'::jsonb
     and coalesce(s.value->>'type','') not in ('Calentamiento','Aproximación')
 ), measured as (
   select *,
     case model
       when 'external' then forge_ranked.epley(kg,reps)
       when 'unilateral' then case when coalesce(mark->>'side','Ambos')='Ambos' and right_kg>0 and right_reps between 1 and 10
        and kg>0 and reps between 1 and 10
        then least(forge_ranked.epley(kg,reps),forge_ranked.epley(right_kg,right_reps)) end
       when 'body' then reps
       when 'weighted' then case when kg>=0 then reps*(1+kg/40) end
       when 'assisted' then case when kg>=0 then reps/(1+kg/30) end
       when 'isometric' then case when seconds between 5 and 900
         then seconds*(1+case when mode='loaded_duration' then coalesce(kg,0)/40 else 0 end) end
       when 'cardio_duration' then case when seconds between 180 and 7200 then seconds end
       when 'cardio' then case when seconds between 180 and 86400 and distance between .1 and 300
          and distance*3600/seconds<=reference*1.35 then distance*3600/seconds end
     end performance,
     (calibration='game' and (compatible_machine is null or machine=compatible_machine)) official
   from series
 ), scored as (
   select m.*, v.modality,forge_ranked.points(v.performance,v.reference) score
   from measured m cross join lateral (values('absolute',m.performance,m.reference),
      ('relative',case when m.athlete_weight between 30 and 300 then
        case when m.model='body' or (m.model='isometric' and m.mode='duration') then m.performance
         else m.performance/m.athlete_weight end end,m.relative_reference))
      v(modality,performance,reference)
 )
 select distinct on (exercise,modality)
  p_owner,p_id,p_version,exercise,modality,((p_data->>'started')::timestamptz at time zone 'Europe/Madrid')::date,score,official,
  case when modality='relative' then jsonb_build_object('description','Marca relativa autorizada')
   else jsonb_strip_nulls(jsonb_build_object('model',model,'kg',kg,'reps',reps,'rightKg',right_kg,'rightReps',right_reps,
          'seconds',seconds,'distance',distance,'equipment',equipment,'machine',nullif(machine,''))) end
 from scored where score is not null
   and (model not in ('external','unilateral') or performance<=reference*3)
 order by exercise,modality,official desc,score desc,mark->>'id';
end $$;

create function forge_ranked.index_owner(p_owner uuid,p_version smallint)
returns void language plpgsql set search_path='' as $$
declare workout record;
begin
 if exists(select from forge_ranked.indexed_owners where owner=p_owner and version=p_version) then return; end if;
 for workout in select id,data from public.forge_records
   where owner=p_owner and kind='workout' and data->>'ended' is not null
 loop
   perform forge_ranked.index_workout(p_owner,workout.id,workout.data,p_version);
 end loop;
 insert into forge_ranked.indexed_owners values(p_owner,p_version) on conflict do nothing;
end $$;

-- Relative scores are stored internally, but every read checks fresh consent.
create function forge_ranked.scores(p_owner uuid,p_version smallint,p_from date,p_through date)
returns jsonb language sql stable set search_path='' as $$
 with config as (select * from forge_ranked.versions where id=p_version),
 marks as (
   select m.* from forge_ranked.marks m where m.owner=p_owner and m.version=p_version
    and (p_from is null or m.day>=p_from) and m.day<=p_through
 ), counted as (
   select exercise,mode,count(distinct day) all_days,count(distinct day) filter(where calibrated) official_days
   from marks group by exercise,mode
 ), best as (
   select distinct on (m.exercise,m.mode) m.* from marks m
   order by m.exercise,m.mode,m.calibrated desc,m.points desc,m.day desc,m.workout
 ), exercises as (
   select 'exercise'::text scope,b.exercise subject,b.mode,b.points,
    b.calibrated and c.official_days>=config.min_days official,c.all_days coverage,config.min_days needed,
    r.family,f.muscle,r.subgroup,b.record,b.workout,b.day
   from best b join counted c using(exercise,mode)
    join forge_ranked.exercise_rules r on r.version=p_version and r.exercise=b.exercise
    join forge_ranked.families f on f.version=r.version and f.id=r.family cross join config
 ), family_best as (
   select distinct on (e.family,e.mode) 'family'::text scope,e.family subject,e.mode,e.points,e.official,
    1::bigint coverage,1::int needed,e.family,e.muscle,null::text subgroup,e.record,e.workout,e.day
   from exercises e order by e.family,e.mode,e.official desc,e.points desc,e.subject
 ), muscle_values as (
   select b.muscle,b.mode,
    sum(f.weight) filter(where b.official) considered,
    count(*) filter(where b.official) valid_families,
    sum(b.points*f.weight) filter(where b.official)/nullif(sum(f.weight) filter(where b.official),0) official_score,
    sum(b.points*f.weight)/sum(f.weight) preview,
    count(*) participants,
    (select count(*) from forge_ranked.families sf where sf.version=p_version and sf.muscle=b.muscle) family_count
   from family_best b join forge_ranked.families f on f.version=p_version and f.id=b.family group by b.muscle,b.mode
 ), muscles as (
   select 'muscle'::text scope,m.muscle subject,m.mode,
    round(case when qualified then m.official_score else m.preview end)::int points,
    qualified official,m.valid_families coverage,m.family_count::int needed,
    null::text family,m.muscle,null::text subgroup,null::jsonb record,null::text workout,null::date as day
   from muscle_values m cross join config
   cross join lateral (select coalesce(m.considered>=config.family_coverage and m.valid_families>=2,false) qualified) q
 ), subgroups as (
   select 'subgroup',e.subgroup,e.mode,max(e.points),false,count(distinct e.family),2,
    null::text,e.muscle,e.subgroup,null::jsonb,null::text,null::date
   from exercises e where e.subgroup is not null group by e.subgroup,e.mode,e.muscle
 ), global as (
   select 'global'::text scope,'global'::text subject,m.mode,round(avg(m.points))::int points,
     count(*) filter(where m.official)=9 official,count(*) filter(where m.official) coverage,9 needed,
     null::text family,null::text muscle,null::text subgroup,null::jsonb record,null::text workout,null::date as day
   from muscles m where m.subject<>'Cardio' group by m.mode
 ), combined as (
   select * from exercises union all select * from family_best union all
   select * from muscles union all select * from subgroups union all select * from global
 )
 select coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('rank',forge_ranked.division(c.points))
    order by c.mode,c.scope,c.subject),'[]')
 from combined c
$$;

-- A rolling result can change when a mark arrives or exits the window.
-- Keep these checkpoints per athlete and invalidate only affected windows.
create function forge_ranked.historical(p_owner uuid,p_version smallint,p_through date)
returns jsonb language plpgsql set search_path='' as $$
declare span integer; result jsonb;
begin
 select recent_days into span from forge_ranked.versions where id=p_version;
 delete from forge_ranked.checkpoints c where owner=p_owner and version=p_version and not exists(
   select from forge_ranked.marks m where m.owner=p_owner and m.version=p_version and m.day in (c.day,c.day-span)
 );
 with days as (
   select day from forge_ranked.marks where owner=p_owner and version=p_version and day<=p_through
   union
   select day+span from forge_ranked.marks where owner=p_owner and version=p_version and day+span<=p_through
 ), missing as (
   select day from days except select day from forge_ranked.checkpoints where owner=p_owner and version=p_version
 )
 insert into forge_ranked.checkpoints(owner,version,day,data)
 select p_owner,p_version,day,forge_ranked.scores(p_owner,p_version,day-span+1,day) from missing;
 with candidates as (
   select c.day,d.value item from forge_ranked.checkpoints c cross join lateral jsonb_array_elements(c.data) d
   where c.owner=p_owner and c.version=p_version and c.day<=p_through
 ), best as (
   select distinct on (item->>'scope',item->>'subject',item->>'mode') item from candidates
   order by item->>'scope',item->>'subject',item->>'mode',(item->>'official')::boolean desc,(item->>'points')::int desc,day desc
 )
 select coalesce(jsonb_agg(item),'[]') into result from best;
 return result;
end $$;

create function forge_ranked.title_progress(p_owner uuid,p_version smallint,p_history jsonb)
returns table(id text,title text,rarity text,condition text,target integer,progress integer)
language sql stable set search_path='' as $$
 with earned_scores as (
   select x.scope,x.subject,x.points,x.family,x.muscle
   from jsonb_to_recordset(p_history) x(scope text,subject text,points int,family text,muscle text,official boolean,mode text)
   where x.official and x.mode='absolute'
 ), valid_sessions as (
   select w.*,exists(select from jsonb_array_elements(w.data->'exercises') e cross join lateral
     jsonb_array_elements(e.value->'sets') s where s.value->'done'='true' and coalesce(s.value->>'type','') not in ('Calentamiento','Aproximación')) valid
   from forge_private.workouts(p_owner) w where w.duration>=60 and w.day<=forge_ranked.today()
 ), days as (
   select distinct day from valid_sessions where valid
 ), gap as (select day-lag(day) over(order by day) span from days),
 workout_flags as (
   select day, max(length(btrim(coalesce(data->>'notes','')))) notes,
    bool_or(exists(select from jsonb_array_elements(data->'exercises') e
       where length(coalesce(e.value->>'superset',''))>0)) superset,
    bool_or(exists(select from jsonb_array_elements(data->'exercises') e where
       (e.value->>'rest') ~ '^[0-9]{1,6}$' and (e.value->>'rest')::int>=60)) rest
   from valid_sessions where valid group by day
 ), individual as (
   select day,exercise,max(points) points from forge_ranked.marks
   where owner=p_owner and version=p_version and mode='absolute' and calibrated and day<=forge_ranked.today()
   group by day,exercise
 ), improvement as (
   select max((best::numeric/nullif(first,0)-1)*100) increase from (
     select max(points) best,(array_agg(points order by day))[1] first from individual group by exercise having count(*)>=3
   ) d
 ), leg as (
   select count(*) weeks from (
     select date_trunc('week',s.day::timestamp) calendar_week
     from forge_private.sets(p_owner,'','','Pierna') s
     where s.day<date_trunc('week',forge_ranked.today()::timestamp)::date
     group by 1
     having count(*)>=coalesce((select (r.data->'muscleGoals'->>'Pierna')::integer from public.forge_records r
        where r.owner=p_owner and r.kind='settings' and r.id='preferences' and (r.data->'muscleGoals'->>'Pierna') ~ '^[1-9][0-9]{0,4}$'),2147483647)
   ) w
 )
 select t.id,t.title,t.rarity,t.condition,t.target,least(1000000,greatest(0,coalesce(case t.metric
  when 'best' then (select max(points) from earned_scores)
  when 'muscle' then (select max(points) from earned_scores where scope='muscle' and subject=t.subject)
  when 'global' then (select max(points) from earned_scores where scope='global')
  when 'exercise' then (select max(points) from earned_scores where scope='exercise')
  when 'family' then (select max(points) from earned_scores where scope='family' and subject=any(string_to_array(t.subject,'|')))
  when 'muscle-count' then (select count(*) from earned_scores where scope='muscle' and subject<>'Cardio' and points>=t.subject::int)
  when 'muscles' then (select count(*) from earned_scores where scope='muscle' and subject<>'Cardio')
  when 'upper' then (select count(*) from earned_scores where scope='muscle' and subject not in ('Cardio','Pierna','Abdominales'))
  when 'equipment' then (select count(*) from earned_scores e join forge_ranked.exercise_rules r on
       r.version=p_version and r.exercise=e.subject where e.scope='exercise' and r.equipment=t.subject)
  when 'machine-families' then (select count(distinct r.family) from earned_scores e join forge_ranked.exercise_rules r on
       r.version=p_version and r.exercise=e.subject where e.scope='exercise' and r.equipment='Polea')
  when 'exercises' then (select count(*) from earned_scores where scope='exercise')
  when 'family-days' then (select count(distinct i.day) from individual i join forge_ranked.exercise_rules r on
       r.version=p_version and r.exercise=i.exercise where r.family=t.subject)
  when 'days' then (select count(*) from days)
  when 'return' then (select max(span) from gap)
  when 'notes-days' then (select count(*) from workout_flags where notes>=5)
  when 'rest-days' then (select count(*) from workout_flags where rest)
  when 'superset-days' then (select count(*) from workout_flags where superset)
  when 'leg-weeks' then (select weeks from leg)
  when 'records' then (select count(distinct (r.exercise,r.label)) from forge_private.records(p_owner) r)
  when 'improvement' then (select increase from improvement)
 end,0)))::integer from forge_ranked.titles t
$$;
commit;
