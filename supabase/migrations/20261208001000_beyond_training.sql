begin;
create schema forge_beyond;
revoke all on schema forge_beyond from public,anon,authenticated;

alter table public.forge_records drop constraint forge_records_kind_check;
alter table public.forge_records add constraint forge_records_kind_check
  check(kind in ('exercise','workout','routine','measurement','goal','settings','favorite','schedule','program','recovery')) not valid;
alter table public.forge_records validate constraint forge_records_kind_check;

alter function forge_private.valid_record(text,text,jsonb) rename to valid_record_v22;
create function forge_private.valid_record(p_kind text,p_id text,p_data jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare week jsonb; slot jsonb; entry record; ids text[]:='{}';
begin
 if p_kind not in ('program','recovery') or p_kind is null then
  return forge_private.valid_record_v22(p_kind,p_id,p_data);
 end if;
 if p_id is null or p_id !~ '^[A-Za-z0-9_-]{1,100}$' or jsonb_typeof(p_data) is distinct from 'object'
    or octet_length(p_data::text)>180000 then raise sqlstate 'PT422' using message='Documento no válido'; end if;
 if p_kind='recovery' then
  if p_id !~ '^\d{4}-\d{2}-\d{2}$' or p_data->>'date' is distinct from p_id then
   raise sqlstate 'PT422' using message='Fecha del diario no válida'; end if;
  perform p_id::date;
  if not forge_private.number_between(p_data,'sleep',0,24)
    or length(coalesce(p_data->>'notes',''))>4000 or length(coalesce(p_data->>'feeling',''))>400
    or jsonb_typeof(coalesce(p_data->'soreness','{}'))<>'object' then raise sqlstate 'PT422' using message='Diario no válido'; end if;
  for entry in select unnest(array['quality','energy','fatigue','motivation','stress']) field loop
   if not forge_private.number_between(p_data,entry.field,1,5,true) then raise sqlstate 'PT422' using message='Escala de diario no válida'; end if;
  end loop;
  for entry in select key from jsonb_each(coalesce(p_data->'soreness','{}')) loop
   if entry.key not in ('upper-chest','mid-chest','lower-chest','front-delt','side-delt','biceps','forearms','abs','obliques',
      'traps','lats','mid-back','lumbar','rear-delt','triceps','glutes','quads','hamstrings','adductors','calves')
      or not forge_private.number_between(p_data->'soreness',entry.key,0,3,true) then
    raise sqlstate 'PT422' using message='Región o intensidad no válida'; end if;
  end loop;
  return p_data;
 end if;
 if length(coalesce(btrim(p_data->>'name'),'')) not between 1 and 120
   or length(coalesce(p_data->>'notes',''))>4000 or length(coalesce(p_data->>'description',''))>2400
   or coalesce(p_data->>'status','') not in ('draft','active','complete','paused')
   or jsonb_typeof(p_data->'weeks') is distinct from 'array' or jsonb_array_length(p_data->'weeks') not between 1 and 24
   then raise sqlstate 'PT422' using message='Programa no válido'; end if;
 if nullif(p_data->>'start','') is not null then
  if p_data->>'start' !~ '^\d{4}-\d{2}-\d{2}$' then raise sqlstate 'PT422' using message='Fecha del programa no válida'; end if;
  perform (p_data->>'start')::date;
 end if;
 for week in select value from jsonb_array_elements(p_data->'weeks') loop
  if jsonb_typeof(week->'slots') is distinct from 'array' or jsonb_array_length(week->'slots')>14
    or not forge_private.number_between(week,'kg',-100,100)
    or not forge_private.number_between(week,'scale',0,200)
    or not forge_private.number_between(week,'reps',1,1000,true)
    or not forge_private.number_between(week,'sets',1,30,true)
    or not forge_private.number_between(week,'rest',0,3600,true) then
      raise sqlstate 'PT422' using message='Semana o progresión no válida'; end if;
  for slot in select value from jsonb_array_elements(week->'slots') loop
   if coalesce(slot->>'id','') !~ '^[A-Za-z0-9_-]{1,100}$' or slot->>'id'=any(ids)
     or not slot ? 'day' or not forge_private.number_between(slot,'day',0,6,true)
     or (slot->>'routine' is not null and slot->>'routine' !~ '^[A-Za-z0-9_-]{1,100}$') then
    raise sqlstate 'PT422' using message='Día de programa no válido'; end if;
   if nullif(slot->>'date','') is not null then
    if slot->>'date' !~ '^\d{4}-\d{2}-\d{2}$' then raise sqlstate 'PT422' using message='Reprogramación no válida'; end if;
    perform (slot->>'date')::date;
   end if;
   ids:=array_append(ids,slot->>'id');
  end loop;
 end loop;
 return p_data;
end $$;
revoke all on function forge_private.valid_record(text,text,jsonb) from public,anon,authenticated;

-- Failures in 2.2 derived work are recoverable independently of the source record.
create table forge_beyond.ranked_retry(
 owner uuid primary key references forge_private.members(uid) on delete cascade,
 queued timestamptz not null default now(), attempts int not null default 0,
 next_attempt timestamptz not null default now(), error_code text not null
);
alter table forge_beyond.ranked_retry enable row level security;
revoke all on table forge_beyond.ranked_retry from public,anon,authenticated;

create function forge_beyond.retry(p_owner uuid,p_error text) returns void language sql set search_path='' as $$
 insert into forge_beyond.ranked_retry(owner,error_code) select uid,p_error from forge_private.members where uid=p_owner
 on conflict(owner) do update set error_code=excluded.error_code,queued=now()
$$;
create or replace function forge_ranked.observe_workout() returns trigger language plpgsql security definer set search_path='' as $$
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
exception when others then
 perform forge_beyond.retry(u,sqlstate);
 return null;
end $$;

create or replace function forge_ranked.drain() returns trigger language plpgsql security definer set search_path='' as $$
declare p forge_ranked.pending%rowtype;
begin
 delete from forge_ranked.pending where owner=new.owner returning * into p;
 if found then
  begin
   perform forge_ranked.refresh(p.owner,case when p.count=1 then p.workout end,p.announce and p.count=1,p.validate_history);
  exception when others then
   perform forge_beyond.retry(p.owner,sqlstate);
  end;
 end if;
 return null;
end $$;

create or replace function forge_ranked.baseline() returns trigger language plpgsql security definer set search_path='' as $$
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
exception when others then
 perform forge_beyond.retry(u,sqlstate);
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;

create function forge_beyond.process_ranked(p_owner uuid) returns text language plpgsql set search_path='' as $$
declare p forge_beyond.ranked_retry%rowtype; v smallint;
begin
 select * into p from forge_beyond.ranked_retry where owner=p_owner;
 if not found then return 'confirmed'; end if;
 if p.next_attempt>now() or not pg_try_advisory_xact_lock(hashtextextended(p_owner::text,0)) then return 'pending'; end if;
 begin
  delete from forge_ranked.marks where owner=p_owner;
  delete from forge_ranked.indexed_owners where owner=p_owner;
  delete from forge_ranked.checkpoints where owner=p_owner;
  delete from forge_ranked.snapshots where owner=p_owner;
  for v in select id from forge_ranked.versions loop
   perform forge_ranked.index_owner(p_owner,v);
  end loop;
  perform forge_ranked.refresh(p_owner,null,false,true);
  delete from forge_beyond.ranked_retry where owner=p_owner;
  return 'confirmed';
 exception when others then
  update forge_beyond.ranked_retry set attempts=attempts+1,error_code=sqlstate,
   next_attempt=now()+make_interval(secs=>least(900,10*power(2,least(attempts,7))::int)) where owner=p_owner;
  return 'pending';
 end;
end $$;
create function public.forge_beyond_sync() returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('ranked',forge_beyond.process_ranked(forge_private.me()))
$$;
revoke all on function public.forge_beyond_sync() from public,anon,authenticated;
grant execute on function public.forge_beyond_sync() to authenticated;
revoke all on all functions in schema forge_beyond from public,anon,authenticated;
commit;
