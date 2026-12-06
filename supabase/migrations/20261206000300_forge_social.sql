begin;
create table forge_private.invitations (
  token text primary key, created timestamptz not null default now(), expires timestamptz not null,
  maximum integer not null check(maximum between 1 and 100), uses integer not null default 0,
  revoked boolean not null default false, check(uses between 0 and maximum)
);
create table forge_private.reservations (
  id uuid primary key default gen_random_uuid(), token text not null references forge_private.invitations(token),
  created timestamptz not null default now()
);
create table forge_private.friends (
  sender uuid not null references forge_private.members(uid) on delete cascade,
  recipient uuid not null references forge_private.members(uid) on delete cascade,
  accepted boolean not null default false, check(sender<>recipient), primary key(sender,recipient)
);
create index forge_friends_recipient on forge_private.friends(recipient);
create unique index forge_friends_pairs on forge_private.friends(least(sender,recipient),greatest(sender,recipient));
create table forge_private.blocks (
  owner uuid not null references forge_private.members(uid) on delete cascade,
  blocked uuid not null references forge_private.members(uid) on delete cascade,
  primary key(owner,blocked),check(owner<>blocked)
);
create table forge_private.clubs (
  id bigint generated always as identity primary key,
  owner uuid not null references forge_private.members(uid) on delete cascade,
  name text not null check(length(btrim(name)) between 1 and 70),
  description text not null default '' check(length(description)<=300),
  icon text not null check(icon in ('dumbbell','bolt','trophy','target'))
);
create table forge_private.club_members (
  club bigint not null references forge_private.clubs(id) on delete cascade,
  member uuid not null references forge_private.members(uid) on delete cascade,
  accepted boolean not null default false, primary key(club,member)
);
create index forge_club_member_idx on forge_private.club_members(member,accepted);
create table forge_private.notifications (
  id bigint generated always as identity primary key,
  owner uuid not null references forge_private.members(uid) on delete cascade,
  actor uuid references forge_private.members(uid) on delete cascade,
  kind text not null, message text not null, seen boolean not null default false,
  created timestamptz not null default now()
);
create index forge_notifications_recent on forge_private.notifications(owner,id desc);
create table forge_private.cheers (
  fan uuid not null references forge_private.members(uid) on delete cascade,
  owner uuid not null references forge_private.members(uid) on delete cascade,
  workout text not null, primary key(fan,owner,workout)
);
create table forge_private.social_events (
  owner uuid not null references forge_private.members(uid) on delete cascade,
  event text not null, created timestamptz not null default now(), primary key(owner,event)
);
alter table forge_private.invitations enable row level security;
alter table forge_private.reservations enable row level security;
alter table forge_private.friends enable row level security;
alter table forge_private.blocks enable row level security;
alter table forge_private.clubs enable row level security;
alter table forge_private.club_members enable row level security;
alter table forge_private.notifications enable row level security;
alter table forge_private.cheers enable row level security;
alter table forge_private.social_events enable row level security;

create function forge_private.blocked(a uuid,b uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from forge_private.blocks where (owner=a and blocked=b) or (owner=b and blocked=a))
$$;
create function forge_private.friends(a uuid,b uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from forge_private.friends where accepted and ((sender=a and recipient=b) or (sender=b and recipient=a)))
$$;
create function forge_private.member(p_club bigint,p_user uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from forge_private.club_members where club=p_club and member=p_user and accepted)
$$;
create function forge_private.can_view(viewer uuid,target uuid,area text)
returns boolean language sql stable set search_path='' as $$
 select case
  when viewer=target then true
  when forge_private.blocked(viewer,target) then false
  when p.profile->'visibility'->>area='friends' then forge_private.friends(viewer,target)
  when p.profile->'visibility'->>area='selected' then coalesce((p.profile->'selected') @> jsonb_build_array(v.id),false)
  when p.profile->'visibility'->>area='groups' then exists(
    select from forge_private.club_members a join forge_private.club_members b using(club)
     where a.member=viewer and b.member=target and a.accepted and b.accepted
       and (p.profile->'groups') @> jsonb_build_array(a.club))
  else false end
 from forge_private.members p join forge_private.members v on v.uid=viewer where p.uid=target
$$;
create function forge_private.identity(p_uid uuid,p_details boolean default false)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',id,'username',username,'display',coalesce(nullif(profile->>'display',''),username),
   'avatar',coalesce(profile->>'avatar','')) ||
 case when p_details then jsonb_build_object('joined',joined,'bio',coalesce(profile->>'bio',''),'banner',coalesce(profile->>'banner','')) else '{}'::jsonb end
 from forge_private.members where uid=p_uid
$$;
create function forge_private.notify(p_user uuid,p_actor uuid,p_kind text,p_message text)
returns void language sql set search_path='' as $$
 insert into forge_private.notifications(owner,actor,kind,message)
 select p_user,p_actor,p_kind,p_message from forge_private.members where uid=p_user
   and (profile->>'alerts' is null or (profile->'alerts') ? p_kind)
$$;
create function forge_private.competitors(p_user uuid,p_club bigint)
returns table(uid uuid) language plpgsql stable set search_path='' as $$
begin
 if p_club is not null then
   if not forge_private.member(p_club,p_user) then raise sqlstate 'PT404' using message='Grupo no disponible'; end if;
   return query select member from forge_private.club_members where club=p_club and accepted
     and not forge_private.blocked(p_user,member);
 else
   return query select p_user union
    select case when sender=p_user then recipient else sender end from forge_private.friends
    where accepted and (sender=p_user or recipient=p_user)
    and not forge_private.blocked(sender,recipient);
 end if;
end $$;

create function public.forge_social(p_action text,p_args jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me(); other uuid; cid bigint; club_owner uuid; link forge_private.friends%rowtype;
        settings jsonb; result jsonb; verb text;
begin
 if octet_length(p_args::text)>330000 then raise sqlstate 'PT422' using message='Perfil demasiado grande'; end if;
 if p_args ? 'other' then select uid into other from forge_private.members where id=(p_args->>'other')::bigint; end if;
 if p_args ? 'club' then
   cid:=(p_args->>'club')::bigint;
   select owner into club_owner from forge_private.clubs where id=cid;
 end if;
 case p_action
 when 'me' then
   return (select jsonb_build_object('identity',forge_private.identity(u,true),'settings',
     '{"display":"","bio":"","avatar":"","banner":"","discoverable":false,"relative":false,"visibility":{},"groups":[],"selected":[]}'::jsonb||profile,
     'admin',admin) from forge_private.members where uid=u);
 when 'profile_save' then
   settings:=jsonb_build_object('display',left(coalesce(p_args->>'display',''),50),'bio',left(coalesce(p_args->>'bio',''),500),
      'discoverable',(p_args->'discoverable')='true'::jsonb,'relative',(p_args->'relative')='true'::jsonb,
      'visibility',coalesce(p_args->'visibility','{}'),'groups',coalesce(p_args->'groups','[]'),
      'selected',coalesce(p_args->'selected','[]'),'alerts',p_args->'alerts',
      'avatar',coalesce(p_args->>'avatar',''),'banner',coalesce(p_args->>'banner',''));
   if jsonb_typeof(settings->'visibility')<>'object' or jsonb_typeof(settings->'groups')<>'array'
      or jsonb_typeof(settings->'selected')<>'array'
      or jsonb_array_length(settings->'groups')>100 or jsonb_array_length(settings->'selected')>100
      or (settings->>'avatar') !~ '^$|^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'
      or (settings->>'banner') !~ '^$|^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'
      or length(settings->>'avatar')>150000 or length(settings->>'banner')>150000
      or exists(select from jsonb_each_text(settings->'visibility') where key not in ('workouts','statistics','records','routines','activity','achievements','rankings') or value not in ('private','friends','selected','groups'))
      then raise sqlstate 'PT422' using message='Privacidad o imágenes no válidas'; end if;
   update forge_private.members set profile=settings where uid=u;
 when 'people' then
   return (select coalesce(jsonb_agg(forge_private.identity(uid)),'[]') from (
     select uid from forge_private.members
     where uid<>u and (profile->'discoverable')='true'::jsonb and length(btrim(p_args->>'q')) between 1 and 80
       and (strpos(lower(username),lower(btrim(p_args->>'q')))>0 or strpos(lower(profile->>'display'),lower(btrim(p_args->>'q')))>0)
       and not forge_private.blocked(u,uid) order by username limit 30) visible);
 when 'friends' then
   return (select coalesce(jsonb_agg(person),'[]') from (
     select forge_private.identity(case when sender=u then recipient else sender end) ||
       jsonb_build_object('relation',case when accepted then 'friend' when sender=u then 'sent' else 'received' end) person
      from forge_private.friends where (sender=u or recipient=u) and not forge_private.blocked(sender,recipient)
     union all select jsonb_build_object('id',m.id,'display','Usuario #'||m.id,'relation','blocked')
       from forge_private.blocks b join forge_private.members m on m.uid=b.blocked where b.owner=u
   ) friends);
 when 'friend_change' then
   if other is null or other=u then raise sqlstate 'PT404' using message='Usuario no disponible'; end if;
   perform pg_advisory_xact_lock(hashtextextended(least(u,other)::text||greatest(u,other)::text,1));
   verb:=p_args->>'action';
   select * into link from forge_private.friends where (sender=u and recipient=other) or (sender=other and recipient=u);
   if verb='unblock' then delete from forge_private.blocks where owner=u and blocked=other;
   elsif verb='block' then
      insert into forge_private.blocks values(u,other) on conflict do nothing;
      delete from forge_private.friends where sender=link.sender and recipient=link.recipient;
   elsif forge_private.blocked(u,other) then raise sqlstate 'PT404' using message='Usuario no disponible';
   elsif verb='request' then
      if link.sender is not null or not exists(select from forge_private.members where uid=other and profile->'discoverable'='true'::jsonb)
        then raise sqlstate 'PT409' using message='No se puede enviar esta solicitud'; end if;
      insert into forge_private.friends(sender,recipient) values(u,other);
      perform forge_private.notify(other,u,'friend','Tienes una solicitud de amistad');
   elsif verb='accept' then
      update forge_private.friends set accepted=true where sender=other and recipient=u and not accepted;
      if not found then raise sqlstate 'PT409' using message='No hay una solicitud para aceptar'; end if;
      perform forge_private.notify(other,u,'friend','Han aceptado tu solicitud de amistad');
   elsif verb in ('reject','remove') then
      delete from forge_private.friends where sender=link.sender and recipient=link.recipient;
   else raise sqlstate 'PT422' using message='Acción no válida'; end if;
 when 'notifications' then
   return (select coalesce(jsonb_agg(to_jsonb(n)),'[]') from (
      select n.id,n.kind,n.message,n.seen,n.created,m.username actor from forge_private.notifications n
      left join forge_private.members m on m.uid=n.actor where n.owner=u
      and (n.actor is null or not forge_private.blocked(u,n.actor)) order by n.id desc limit 50
   ) n);
 when 'read' then update forge_private.notifications set seen=true where owner=u and not seen;
 when 'groups' then
   return (select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'owner',o.id,'name',c.name,'description',c.description,
     'icon',c.icon,'accepted',m.accepted,'members',case when m.accepted then (select coalesce(jsonb_agg(forge_private.identity(a.member)||
     jsonb_build_object('accepted',a.accepted)),'[]') from forge_private.club_members a where a.club=c.id
     and (a.accepted or c.owner=u) and not forge_private.blocked(u,a.member)) else '[]'::jsonb end)
     order by c.id desc),'[]') from forge_private.club_members m join forge_private.clubs c on m.club=c.id
      join forge_private.members o on o.uid=c.owner where m.member=u and not forge_private.blocked(u,c.owner));
 when 'group_create' then
   insert into forge_private.clubs(owner,name,description,icon)
     values(u,btrim(p_args->>'name'),coalesce(p_args->>'description',''),coalesce(p_args->>'icon','dumbbell'))
     returning id into cid;
   insert into forge_private.club_members values(cid,u,true);
   return jsonb_build_object('id',cid);
 when 'group_edit' then
   update forge_private.clubs set name=btrim(p_args->>'name'),description=coalesce(p_args->>'description',''),
          icon=coalesce(p_args->>'icon','dumbbell') where id=cid and owner=u;
   if not found then raise sqlstate 'PT404' using message='Grupo no disponible'; end if;
 when 'group_delete' then
   delete from forge_private.clubs where id=cid and owner=u;
   if not found then raise sqlstate 'PT404' using message='Grupo no disponible'; end if;
 when 'group_invite' then
   if club_owner is distinct from u or other is null or not forge_private.friends(u,other) or forge_private.blocked(u,other)
      then raise sqlstate 'PT403' using message='Solo puedes invitar a amigos a tu grupo'; end if;
   insert into forge_private.club_members values(cid,other,false) on conflict do nothing;
   if found then perform forge_private.notify(other,u,'group','Te han invitado a un grupo privado'); end if;
 when 'group_accept' then
   if club_owner is null or forge_private.blocked(u,club_owner) then raise sqlstate 'PT404' using message='Grupo no disponible'; end if;
   update forge_private.club_members set accepted=true where club=cid and member=u;
   if not found then raise sqlstate 'PT404' using message='Invitación no disponible'; end if;
   insert into forge_private.social_events(owner,event) values(u,'group:'||cid) on conflict do nothing;
 when 'group_remove' then
   if club_owner is null or other is null or not(u in (club_owner,other)) or other=club_owner then
     raise sqlstate 'PT404' using message='Grupo no disponible';
   end if;
   delete from forge_private.club_members where club=cid and member=other;
 when 'cheer' then
   if other is null or u=other or not coalesce(forge_private.can_view(u,other,'activity'),false)
      or not coalesce(forge_private.can_view(u,other,'workouts'),false)
      or not exists(select from public.forge_records where owner=other and kind='workout'
                     and id=p_args->>'workout' and data->>'ended' is not null)
      then raise sqlstate 'PT404' using message='Actividad no disponible'; end if;
   perform pg_advisory_xact_lock(hashtextextended(u::text||other::text||(p_args->>'workout'),2));
   delete from forge_private.cheers where fan=u and owner=other and workout=p_args->>'workout';
   if found then return '{"cheered":false}'; end if;
   insert into forge_private.cheers values(u,other,p_args->>'workout');
   perform forge_private.notify(other,u,'cheer','Han felicitado uno de tus entrenamientos');
   return '{"cheered":true}';
 else raise sqlstate 'PT422' using message='Acción no válida';
 end case;
 return '{"ok":true}';
end $$;

create function public.forge_invites(p_action text,p_hours integer default 72,p_maximum integer default 1,p_token text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me(); code text;
begin
 if not exists(select from forge_private.members where uid=u and admin) then
  raise sqlstate 'PT403' using message='Solo administración puede gestionar invitaciones';
 end if;
 case p_action
 when 'list' then return (select coalesce(jsonb_agg(jsonb_build_object('token',token,'created',extract(epoch from created),
  'expires',extract(epoch from expires),'maximum',maximum,'uses',uses,'revoked',revoked) order by created desc),'[]') from forge_private.invitations);
 when 'create' then
  if p_hours not between 1 and 8760 or p_maximum not between 1 and 100 then raise sqlstate 'PT422' using message='Límites de invitación inválidos'; end if;
  code:=encode(extensions.gen_random_bytes(24),'hex');
  insert into forge_private.invitations(token,expires,maximum) values(encode(extensions.digest(code,'sha256'),'hex'),
    now()+make_interval(hours=>p_hours),p_maximum);
  return jsonb_build_object('code',code);
 when 'revoke' then update forge_private.invitations set revoked=true where token=p_token;
 else raise sqlstate 'PT422' using message='Acción de invitación inválida';
 end case;
 return '{"ok":true}';
end $$;

create function public.forge_reserve_invite(p_code text) returns uuid
language plpgsql security definer set search_path='' as $$
declare h text:=encode(extensions.digest(p_code,'sha256'),'hex'); reservation uuid;
begin
 with abandoned as (delete from forge_private.reservations where token=h and created<now()-interval '10 minutes' returning id)
 update forge_private.invitations set uses=uses-(select count(*) from abandoned) where token=h;
 update forge_private.invitations set uses=uses+1
  where token=h and not revoked and expires>now() and uses<maximum;
 if not found then raise sqlstate 'PT403' using message='Invitación inválida o agotada'; end if;
 insert into forge_private.reservations(token) values(h) returning id into reservation;
 return reservation;
end $$;
create function public.forge_release_invite(p_reservation uuid) returns void
language sql security definer set search_path='' as $$
 with released as (delete from forge_private.reservations where id=p_reservation returning token)
 update forge_private.invitations i set uses=uses-1 from released r where i.token=r.token
$$;
create function public.forge_complete_invite(p_reservation uuid,p_user uuid,p_name text)
returns void language plpgsql security definer set search_path='' as $$
begin
 delete from forge_private.reservations where id=p_reservation and created>=now()-interval '10 minutes';
 if not found then raise sqlstate 'PT403' using message='Invitación caducada durante el registro'; end if;
 insert into forge_private.members(uid,username) values(p_user,btrim(p_name));
end $$;

revoke all on function public.forge_social(text,jsonb),public.forge_invites(text,integer,integer,text),
 public.forge_reserve_invite(text),public.forge_release_invite(uuid),public.forge_complete_invite(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.forge_social(text,jsonb),public.forge_invites(text,integer,integer,text) to authenticated;
grant execute on function public.forge_reserve_invite(text),public.forge_release_invite(uuid),public.forge_complete_invite(uuid,uuid,text) to service_role;
commit;
