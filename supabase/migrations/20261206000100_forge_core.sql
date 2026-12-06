begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema forge_private;
revoke all on schema forge_private from public, anon, authenticated;
alter default privileges in schema forge_private revoke execute on functions from public;

create table forge_private.members (
  uid uuid primary key references auth.users(id) on delete cascade,
  id bigint generated always as identity unique not null,
  username text not null check(length(btrim(username)) between 1 and 80),
  admin boolean not null default false,
  joined timestamptz not null default now(),
  profile jsonb not null default '{}' check(jsonb_typeof(profile)='object')
);
create unique index forge_username_ci on forge_private.members(lower(username));
create table public.forge_catalog (
  id text primary key check(id ~ '^ex-[0-9]{3}$'),
  detail jsonb not null check(jsonb_typeof(detail)='object' and detail->>'id'=id)
);
create table public.forge_records (
  owner uuid not null references forge_private.members(uid) on delete cascade,
  kind text not null check(kind in ('exercise','workout','routine','measurement','goal','settings','favorite','schedule')),
  id text not null check(id ~ '^[A-Za-z0-9_-]{1,100}$'),
  data jsonb not null check(jsonb_typeof(data)='object'),
  revision integer not null default 1 check(revision>0),
  updated_at timestamptz not null default now(),
  primary key(owner,kind,id)
);
create index forge_records_recent on public.forge_records(owner,updated_at desc,kind,id);
create unique index forge_active_workout on public.forge_records(owner)
  where kind='workout' and data->>'ended' is null;
create table forge_private.operations (
  owner uuid not null references forge_private.members(uid) on delete cascade,
  operation uuid not null,
  kind text not null,
  record_id text not null,
  digest text not null,
  result_revision integer not null,
  created_at timestamptz not null default now(),
  primary key(owner,operation)
);
create index forge_operation_age on forge_private.operations(owner,created_at);
create table public.forge_photos (
  owner uuid not null references forge_private.members(uid) on delete cascade,
  id uuid not null,
  date date not null,
  category text not null check(category in ('Frontal','Lateral','Trasera','Personalizada')),
  primary key(owner,id)
);
create index forge_photos_date on public.forge_photos(owner,date desc,id);

alter table forge_private.members enable row level security;
alter table forge_private.operations enable row level security;
alter table public.forge_catalog enable row level security;
alter table public.forge_records enable row level security;
alter table public.forge_photos enable row level security;
revoke all on public.forge_catalog,public.forge_records,public.forge_photos from public,anon,authenticated;
grant select on public.forge_catalog to anon,authenticated;
grant select on public.forge_records,public.forge_photos to authenticated;
create policy forge_catalog_read on public.forge_catalog for select to anon,authenticated using (true);
create policy forge_records_own on public.forge_records for select to authenticated using (owner=(select auth.uid()));
create policy forge_photos_own on public.forge_photos for select to authenticated using (owner=(select auth.uid()));

create function forge_private.me() returns uuid language plpgsql stable security definer set search_path='' as $$
declare u uuid := auth.uid();
begin
  if u is null or not exists(select from forge_private.members where uid=u) then
    raise sqlstate 'PT403' using message='Esta cuenta no está autorizada en FORGE';
  end if;
  return u;
end $$;

create function public.forge_account() returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('user',username,'userId',id,'admin',admin,'configured',true,'setupCode',false,'uid',uid)
  from forge_private.members where uid=forge_private.me()
$$;
create function public.forge_rename(p_name text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  update forge_private.members set username=btrim(p_name) where uid=forge_private.me();
  return jsonb_build_object('user',btrim(p_name));
exception when unique_violation then
  raise sqlstate 'PT409' using message='Ese usuario ya existe';
end $$;

create function forge_private.number_between(p_data jsonb,p_key text,p_min numeric,p_max numeric,p_integer boolean default false)
returns boolean language sql immutable set search_path='' as $$
  select case jsonb_typeof(p_data->p_key)
    when 'number' then (p_data->>p_key)::numeric between p_min and p_max
      and (not p_integer or trunc((p_data->>p_key)::numeric)=(p_data->>p_key)::numeric)
    when 'null' then true
    else not (p_data ? p_key)
  end
$$;

create function forge_private.valid_record(p_kind text,p_id text,p_data jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare e jsonb; s jsonb; ex jsonb; measure record;
begin
  if p_id is null or p_id !~ '^[A-Za-z0-9_-]{1,100}$' or p_data is null or jsonb_typeof(p_data)<>'object'
     or octet_length(p_data::text)>1000000 then
    raise sqlstate 'PT422' using message='Documento no válido';
  end if;
  if p_kind in ('exercise','workout','routine','goal') and
     (jsonb_typeof(p_data->'name') is distinct from 'string' or length(btrim(p_data->>'name')) not between 1 and 160) then
    raise sqlstate 'PT422' using message='Nombre no válido';
  end if;
  if p_kind in ('measurement','goal','schedule') then
    if coalesce(p_data->>'date','') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise sqlstate 'PT422' using message='Fecha inválida';
    end if;
    perform (p_data->>'date')::date;
  end if;
  if p_kind='exercise' then
    if coalesce(p_data->>'mode','') not in ('total','dumbbell','unilateral','smith','body','weighted','assisted','duration','loaded_duration','cardio')
       or length(coalesce(p_data->>'group','')) not between 1 and 160
       or (p_data->>'image' is not null and (length(p_data->>'image')>512000 or p_data->>'image' !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$')) then
      raise sqlstate 'PT422' using message='Ejercicio no válido';
    end if;
    p_data := p_data||jsonb_build_object('id',p_id);
  elsif p_kind='workout' then
    if coalesce(p_data->>'started','') !~ 'T.+(Z|[+-]\d\d:\d\d)$' or
      (p_data->>'ended' is not null and ((p_data->>'ended') !~ 'T.+(Z|[+-]\d\d:\d\d)$'
      or (p_data->>'ended')::timestamptz < (p_data->>'started')::timestamptz))
      or length(coalesce(p_data->>'notes',''))>5000
      or not forge_private.number_between(p_data,'bodyWeight',0,1000)
      or not forge_private.number_between(p_data,'rating',1,5,true) then
      raise sqlstate 'PT422' using message='Sesión no válida';
    end if;
    perform (p_data->>'started')::timestamptz;
    if jsonb_typeof(p_data->'exercises') is distinct from 'array' or jsonb_array_length(p_data->'exercises')>100 then
      raise sqlstate 'PT422' using message='Lista de ejercicios no válida';
    end if;
    for e in select value from jsonb_array_elements(p_data->'exercises') loop
      ex:=e->'exercise';
      if coalesce(ex->>'id','') !~ '^[A-Za-z0-9_-]{1,100}$' or nullif(e->>'id','') is null
         or jsonb_typeof(e->'sets') is distinct from 'array' or jsonb_array_length(e->'sets')>150
         or not forge_private.number_between(ex,'barWeight',0,1000000) then
        raise sqlstate 'PT422' using message='Ejercicio de sesión no válido';
      end if;
      perform forge_private.valid_record('exercise',ex->>'id',ex);
      for s in select value from jsonb_array_elements(e->'sets') loop
        if jsonb_typeof(s)<>'object' or length(coalesce(s->>'id','')) not between 1 and 160
           or (s ? 'done' and jsonb_typeof(s->'done') is distinct from 'boolean')
           or not forge_private.number_between(s,'weight',0,1000000)
           or not forge_private.number_between(s,'rightWeight',0,1000000)
           or not forge_private.number_between(s,'reps',0,100000,true)
           or not forge_private.number_between(s,'rightReps',0,100000,true)
           or not forge_private.number_between(s,'duration',0,1000000)
           or not forge_private.number_between(s,'distance',0,1000000)
           or not forge_private.number_between(s,'rpe',0,10)
           or not forge_private.number_between(s,'rir',0,100,true)
           or length(coalesce(s->>'note',''))>3000 then
          raise sqlstate 'PT422' using message='Serie no válida';
        end if;
      end loop;
    end loop;
  elsif p_kind='routine' then
    if jsonb_typeof(p_data->'exercises') is distinct from 'array' or jsonb_array_length(p_data->'exercises')>100 then
      raise sqlstate 'PT422' using message='Rutina no válida';
    end if;
    for e in select value from jsonb_array_elements(p_data->'exercises') loop
      if coalesce(e->>'exerciseId','') !~ '^[A-Za-z0-9_-]{1,100}$' or not forge_private.number_between(e,'sets',1,100,true)
         or not forge_private.number_between(e,'reps',0,100000,true) or not forge_private.number_between(e,'weight',0,1000000) then
        raise sqlstate 'PT422' using message='Ejercicio de rutina no válido';
      end if;
    end loop;
  elsif p_kind='measurement' then
    for measure in select key,value from jsonb_each(coalesce(p_data->'values','{}')) loop
      if not forge_private.number_between(p_data->'values',measure.key,0,1000000) then
        raise sqlstate 'PT422' using message='Medición no válida';
      end if;
    end loop;
  elsif p_kind='goal' then
    if coalesce(p_data->>'metric','') not in ('weight','strength','load','reps','frequency','sessions','sets','volume','measure','duration','distance')
       or not forge_private.number_between(p_data,'target',-1000000,1000000) then
      raise sqlstate 'PT422' using message='Objetivo no válido';
    end if;
  elsif p_kind='settings' then
    if p_id <> 'preferences' or not forge_private.number_between(p_data,'weekly',1,50,true)
       or not forge_private.number_between(p_data,'rest',0,3600,true)
       or (p_data->>'timezone' is not null and not exists(select from pg_catalog.pg_timezone_names where name=p_data->>'timezone'))
       or (p_data->>'accent' is not null and (p_data->>'accent') !~ '^#[a-fA-F0-9]{6}$') then
      raise sqlstate 'PT422' using message='Preferencias no válidas';
    end if;
  elsif p_kind not in ('favorite','schedule') or p_kind is null then
    raise sqlstate 'PT422' using message='Tipo de registro inválido';
  end if;
  return p_data;
end $$;

create function public.forge_write(p_kind text,p_id text,p_data jsonb,p_revision integer,p_operation uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=forge_private.me(); stored public.forge_records%rowtype;
        receipt forge_private.operations%rowtype; validated jsonb; checksum text;
begin
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text,0));
  validated:=forge_private.valid_record(p_kind,p_id,p_data);
  checksum:=encode(extensions.digest(validated::text,'sha256'),'hex');
  select * into stored from public.forge_records
    where owner=owner_id and kind=p_kind and id=p_id;
  if p_operation is not null then
    select * into receipt from forge_private.operations where owner=owner_id and operation=p_operation;
    if found then
      if receipt.kind<>p_kind or receipt.record_id<>p_id or receipt.digest<>checksum
         or stored.revision is distinct from receipt.result_revision then
        raise sqlstate 'PT409' using message='La operación ya se procesó y el registro cambió';
      end if;
      return jsonb_build_object('id',stored.id,'revision',stored.revision,'data',stored.data);
    end if;
  end if;
  if stored.id is null and p_revision=0 then
    insert into public.forge_records(owner,kind,id,data) values(owner_id,p_kind,p_id,validated) returning * into stored;
  elsif stored.id is not null and stored.revision=p_revision then
    update public.forge_records set data=validated,revision=revision+1,updated_at=now()
      where owner=owner_id and kind=p_kind and id=p_id returning * into stored;
  elsif stored.data is distinct from validated then
    raise sqlstate 'PT409' using message='El registro ha cambiado en otro dispositivo';
  end if;
  if p_operation is not null then
    delete from forge_private.operations where owner=owner_id and created_at<now()-interval '30 days';
    insert into forge_private.operations(owner,operation,kind,record_id,digest,result_revision)
      values(owner_id,p_operation,p_kind,p_id,checksum,stored.revision);
  end if;
  return jsonb_build_object('id',stored.id,'revision',stored.revision,'data',stored.data);
exception when unique_violation then
  raise sqlstate 'PT409' using message='Ya tienes una sesión en curso';
end $$;

create function public.forge_delete(p_kind text,p_id text,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me();
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text,0));
  delete from public.forge_records where owner=u and kind=p_kind and id=p_id and revision=p_revision and kind<>'exercise';
  if not found then raise sqlstate 'PT409' using message='El registro no existe o cambió'; end if;
  return '{"ok":true}';
end $$;

revoke all on function public.forge_account(),public.forge_rename(text),
 public.forge_write(text,text,jsonb,integer,uuid),public.forge_delete(text,text,integer) from public,anon,authenticated;
grant execute on function public.forge_account(),public.forge_rename(text),
 public.forge_write(text,text,jsonb,integer,uuid),public.forge_delete(text,text,integer) to authenticated;
commit;
