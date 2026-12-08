begin;
create table forge_beyond.shares(
 id uuid primary key default gen_random_uuid(), sender uuid not null references forge_private.members(uid) on delete cascade,
 recipient uuid not null references forge_private.members(uid) on delete cascade, kind text not null check(kind in ('routine','program')),
 payload jsonb not null, created timestamptz not null default now(), status text not null default 'pending'
   check(status in ('pending','accepted','rejected','imported','revoked')),
 result text, check(sender<>recipient and octet_length(payload::text)<=390000)
);
create index beyond_shares_recipient on forge_beyond.shares(recipient,created desc);
create index beyond_shares_sender on forge_beyond.shares(sender,created desc);
alter table forge_beyond.shares enable row level security;

create function forge_beyond.routine_packet(p_owner uuid,p_id text,p_loads boolean)
returns jsonb language plpgsql stable set search_path='' as $$
declare source jsonb; planned jsonb; ex jsonb; token text; items jsonb:='[]';
begin
 select data into source from public.forge_records where owner=p_owner and kind='routine' and id=p_id;
 if source is null then raise sqlstate 'PT404' using message='La rutina del plan ya no está disponible'; end if;
 for planned in select value from jsonb_array_elements(source->'exercises') loop
  select detail into ex from public.forge_catalog where id=planned->>'exerciseId';
  token:=planned->>'exerciseId';
  if ex is null then
   select data into ex from public.forge_records where owner=p_owner and kind='exercise' and id=planned->>'exerciseId';
   token:='private-'||encode(extensions.digest(coalesce(ex->>'name','')||'|'||coalesce(ex->>'mode','')||'|'||coalesce(ex->>'equipment','')||'|'||coalesce(ex->>'side',''),'sha256'),'hex');
  end if;
  if ex is null then continue; end if;
  items:=items||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
   'exerciseId',token,'name',ex->>'name','group',ex->>'group','mode',ex->>'mode','equipment',ex->>'equipment','side',ex->>'side',
   'sets',planned->'sets','reps',planned->'reps','rest',planned->'rest','weight',case when p_loads then planned->'weight' end)));
 end loop;
 return jsonb_strip_nulls(jsonb_build_object('name',source->>'name','description',source->>'description','exercises',items));
end $$;

create function forge_beyond.program_packet(p_owner uuid,p_id text,p_loads boolean)
returns jsonb language plpgsql stable set search_path='' as $$
declare source jsonb; wk jsonb; slot jsonb; routines jsonb:='{}'; weeks jsonb:='[]'; slots jsonb; prior jsonb:='{}'; key text;
begin
 select data into source from public.forge_records where owner=p_owner and kind='program' and id=p_id;
 if source is null then raise sqlstate 'PT404' using message='Programa no disponible'; end if;
 for wk in select value from jsonb_array_elements(source->'weeks') loop
  slots:='[]';
  for slot in select value from jsonb_array_elements(wk->'slots') loop
   key:=null;
   if slot->>'routine' is not null then
    key:=prior->>(slot->>'routine');
    if key is null then
     key:='r'||(1+(select count(*) from jsonb_object_keys(routines)))::text;
     prior:=prior||jsonb_build_object(slot->>'routine',key);
     routines:=routines||jsonb_build_object(key,forge_beyond.routine_packet(p_owner,slot->>'routine',p_loads));
    end if;
   end if;
   slots:=slots||jsonb_build_array(jsonb_build_object('day',slot->'day','routine',key));
  end loop;
  weeks:=weeks||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('slots',slots,'sets',wk->'sets','reps',wk->'reps',
    'rest',wk->'rest','deload',wk->'deload','kg',case when p_loads then wk->'kg' end,'scale',wk->'scale')));
 end loop;
 return jsonb_strip_nulls(jsonb_build_object('name',source->>'name','description',source->>'description',
    'objective',source->>'objective','weeks',weeks,'routines',routines));
end $$;

create function forge_beyond.import_routine(p_owner uuid,p_payload jsonb,p_choices jsonb) returns text
language plpgsql set search_path='' as $$
declare e jsonb; token text; choice text; resolved text; result text:=gen_random_uuid()::text; entries jsonb:='[]'; data jsonb;
begin
 for e in select value from jsonb_array_elements(p_payload->'exercises') loop
  token:=e->>'exerciseId';
  choice:=p_choices->>token;
  if choice='skip' then continue; end if;
  if token like 'private-%' then
   if choice is not null and choice<>'copy' then
    if not exists(select from public.forge_catalog where id=choice) and
       not exists(select from public.forge_records where owner=p_owner and kind='exercise' and id=choice and coalesce(data->'archived'='true',false)=false)
      then raise sqlstate 'PT422' using message='Selecciona un ejercicio disponible'; end if;
    resolved:=choice;
   else
    select r.id into resolved from public.forge_records r
     where owner=p_owner and kind='exercise' and id not like 'ex-%'
      and lower(btrim(r.data->>'name'))=lower(btrim(e->>'name')) and r.data->>'mode'=e->>'mode'
      and coalesce(r.data->>'equipment','')=coalesce(e->>'equipment','')
      and coalesce(r.data->>'side','Bilateral')=coalesce(e->>'side','Bilateral') and coalesce(r.data->'archived'='true',false)=false
     order by r.updated_at desc,r.id limit 1;
    if resolved is null then
     resolved:=gen_random_uuid()::text;
     data:=jsonb_strip_nulls(jsonb_build_object('id',resolved,'name',e->>'name','group',e->>'group','mode',e->>'mode',
       'equipment',e->>'equipment','side',e->>'side','type','Fuerza','archived',false));
     perform public.forge_write('exercise',resolved,data,0);
    end if;
   end if;
  else
   resolved:=token;
  end if;
  entries:=entries||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('exerciseId',resolved,'sets',e->'sets','weight',e->'weight',
    'reps',e->'reps','rest',e->'rest')));
 end loop;
 perform public.forge_write('routine',result,(p_payload-'exercises')||jsonb_build_object('exercises',entries,'days','[]'::jsonb),0);
 return result;
end $$;

create function public.forge_sharing(p_action text default 'list',p_args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me(); other uuid; pack jsonb; s forge_beyond.shares%rowtype;
 kind_in text:=p_args->>'kind'; choices jsonb:=coalesce(p_args->'choices','{}'); pair record; mapping jsonb:='{}';
 wk jsonb; slots jsonb; weeks jsonb:='[]'; slot jsonb; new_id text; start_date text:=nullif(p_args->>'start',''); v_loads boolean;
begin
 if p_args is null or octet_length(p_args::text)>26000 or jsonb_typeof(choices)<>'object' then raise sqlstate 'PT422' using message='Solicitud de envío no válida'; end if;
 if p_action='send' then
  select uid into other from forge_private.members where id=(p_args->>'friend')::bigint;
  if other is null or not forge_private.friends(u,other) or forge_private.blocked(u,other) then
   raise sqlstate 'PT403' using message='Solo puedes enviar planes a amistades aceptadas'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,0));
  if (select count(*) from forge_beyond.shares where sender=u and created>now()-interval '24 hours')>=30 then
   raise sqlstate 'PT429' using message='Límite diario de planes enviados'; end if;
  if kind_in not in ('routine','program') or kind_in is null then raise sqlstate 'PT422' using message='Tipo de plan no válido'; end if;
  v_loads:=p_args->'loads'='true';
  pack:=case when kind_in='routine' then forge_beyond.routine_packet(u,p_args->>'source',v_loads) else forge_beyond.program_packet(u,p_args->>'source',v_loads) end;
  insert into forge_beyond.shares(sender,recipient,kind,payload) values(u,other,kind_in,pack) returning * into s;
  perform forge_private.notify(other,u,'group','Has recibido un plan de entrenamiento privado');
  return jsonb_build_object('id',s.id,'status',s.status);
 end if;
 if p_action='list' then
  return (select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'kind',r.kind,'name',r.payload->>'name','created',r.created,'status',r.status,
   'incoming',r.recipient=u,'person',forge_private.identity(case when r.recipient=u then r.sender else r.recipient end)) order by r.created desc),'[]')
   from (select * from forge_beyond.shares where (sender=u or recipient=u) and not forge_private.blocked(sender,recipient)
     order by created desc limit 60) r);
 end if;
 select * into s from forge_beyond.shares where id=(p_args->>'id')::uuid and (sender=u or recipient=u) for update;
 if not found or forge_private.blocked(s.sender,s.recipient) then raise sqlstate 'PT404' using message='Envío no disponible'; end if;
 if p_action='detail' then
  if s.status in ('revoked','rejected') and s.sender<>u then raise sqlstate 'PT404' using message='Envío retirado'; end if;
  return jsonb_build_object('id',s.id,'kind',s.kind,'status',s.status,'created',s.created,'incoming',s.recipient=u,
   'payload',s.payload,'person',forge_private.identity(case when s.recipient=u then s.sender else s.recipient end),'result',s.result);
 end if;
 if p_action='revoke' and s.sender=u and s.status in ('pending','accepted') then
  update forge_beyond.shares set status='revoked' where id=s.id;
  return '{"status":"revoked"}';
 end if;
 if s.recipient<>u or not forge_private.friends(s.sender,s.recipient) then raise sqlstate 'PT403' using message='La amistad ya no está activa'; end if;
 if p_action in ('accept','reject') and s.status='pending' then
  update forge_beyond.shares set status=case when p_action='accept' then 'accepted' else 'rejected' end where id=s.id returning * into s;
  return jsonb_build_object('status',s.status);
 end if;
 if p_action='import' then
  if s.status='imported' then return jsonb_build_object('id',s.result,'status',s.status); end if;
  if s.status not in ('pending','accepted') then raise sqlstate 'PT409' using message='El envío ya no se puede importar'; end if;
  if s.kind='routine' then new_id:=forge_beyond.import_routine(u,s.payload,choices);
  else
   for pair in select * from jsonb_each(s.payload->'routines') loop
    mapping:=mapping||jsonb_build_object(pair.key,forge_beyond.import_routine(u,pair.value,choices));
   end loop;
   for wk in select value from jsonb_array_elements(s.payload->'weeks') loop
    slots:='[]';
    for slot in select value from jsonb_array_elements(wk->'slots') loop
     slots:=slots||jsonb_build_array(jsonb_build_object('id',gen_random_uuid()::text,'day',slot->'day','routine',mapping->>(slot->>'routine')));
    end loop;
    weeks:=weeks||jsonb_build_array(wk||jsonb_build_object('slots',slots));
   end loop;
   new_id:=gen_random_uuid()::text;
   perform public.forge_write('program',new_id,(s.payload-'weeks'-'routines')||jsonb_build_object('weeks',weeks,'status','draft','start',start_date),0);
  end if;
  update forge_beyond.shares set status='imported',result=new_id where id=s.id;
  return jsonb_build_object('id',new_id,'status','imported');
 end if;
 raise sqlstate 'PT409' using message='Acción de envío no disponible';
end $$;

revoke all on all tables in schema forge_beyond from public,anon,authenticated;
revoke all on all functions in schema forge_beyond from public,anon,authenticated;
revoke all on function public.forge_sharing(text,jsonb) from public,anon,authenticated;
grant execute on function public.forge_sharing(text,jsonb) to authenticated;
commit;
