begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('forge-progress','forge-progress',false,2097152,array['image/jpeg'])
on conflict(id) do nothing;
do $$
begin
 if exists(select from storage.buckets where id='forge-progress' and (public or file_size_limit is distinct from 2097152
      or allowed_mime_types is distinct from array['image/jpeg']::text[])) then
   raise exception 'El bucket forge-progress ya existe y debe ser privado, JPEG y de 2 MB por objeto';
 end if;
end $$;

create function public.forge_storage_scope(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select split_part(p_name,'/',1)=auth.uid()::text and exists(select from forge_private.members where uid=auth.uid())
  and split_part(p_name,'/',2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-thumb)?\.jpg$'
  and split_part(p_name,'/',3)=''
  and p_name=(split_part(p_name,'/',1)||'/'||split_part(p_name,'/',2))
$$;
create function public.forge_storage_room() returns boolean language sql stable security definer set search_path='' as $$
 select count(*)<300 and coalesce(sum(case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::bigint else 0 end),0)<120000000
 from storage.objects where bucket_id='forge-progress' and split_part(name,'/',1)=auth.uid()::text
$$;
revoke all on function public.forge_storage_scope(text),public.forge_storage_room() from public,anon,authenticated;
grant execute on function public.forge_storage_scope(text),public.forge_storage_room() to authenticated;
-- Restrictive policies also protect this bucket when the project has broader Storage policies.
create policy forge_progress_anon_deny on storage.objects as restrictive for all to anon
using(bucket_id<>'forge-progress') with check(bucket_id<>'forge-progress');
create policy forge_progress_scope_guard on storage.objects as restrictive for all to authenticated
using(bucket_id<>'forge-progress' or public.forge_storage_scope(name))
with check(bucket_id<>'forge-progress' or public.forge_storage_scope(name));
create policy forge_progress_no_overwrite on storage.objects as restrictive for update to authenticated
using(bucket_id<>'forge-progress') with check(bucket_id<>'forge-progress');
create policy forge_progress_space_guard on storage.objects as restrictive for insert to authenticated
with check(bucket_id<>'forge-progress' or public.forge_storage_room());
create policy forge_progress_read on storage.objects for select to authenticated
using(bucket_id='forge-progress' and public.forge_storage_scope(name));
create policy forge_progress_upload on storage.objects for insert to authenticated
with check(bucket_id='forge-progress' and public.forge_storage_scope(name));
create policy forge_progress_remove on storage.objects for delete to authenticated
using(bucket_id='forge-progress' and public.forge_storage_scope(name));

create function forge_private.photo_ready(p_user uuid,p_id uuid) returns boolean language sql stable set search_path='' as $$
 select count(*)=2 from storage.objects where bucket_id='forge-progress'
  and name in (p_user||'/'||p_id||'.jpg',p_user||'/'||p_id||'-thumb.jpg')
$$;
create function public.forge_photo(p_action text,p_id uuid,p_date date default null,p_category text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me();
begin
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if p_action='add' then
  if not forge_private.photo_ready(u,p_id) then raise sqlstate 'PT422' using message='La fotografía todavía no está completa'; end if;
  insert into public.forge_photos values(u,p_id,p_date,p_category) on conflict do nothing;
 elsif p_action='remove' then
  delete from public.forge_photos where owner=u and id=p_id;
 else raise sqlstate 'PT422' using message='Acción de fotografía inválida'; end if;
 return '{"ok":true}';
end $$;

create function public.forge_restore(p_records jsonb,p_photos jsonb,p_replace boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me(); entry jsonb; prior jsonb; previous_versions jsonb; photo_id uuid; validated jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if p_replace is distinct from true then raise sqlstate 'PT409' using message='Confirma que quieres reemplazar tus datos'; end if;
 if jsonb_typeof(p_records) is distinct from 'array' or jsonb_typeof(p_photos) is distinct from 'array'
    or jsonb_array_length(p_records)>15000 or jsonb_array_length(p_photos)>150 or octet_length(p_records::text)>18000000
 then raise sqlstate 'PT422' using message='Copia inválida o demasiado grande'; end if;
 select coalesce(jsonb_agg(id),'[]') into prior from public.forge_photos where owner=u;
 select coalesce(jsonb_object_agg(kind||':'||id,revision),'{}') into previous_versions from public.forge_records where owner=u;
 delete from public.forge_records where owner=u;
 delete from public.forge_photos where owner=u;
 delete from forge_private.operations where owner=u;
 delete from forge_private.cheers where owner=u;
 for entry in select value from jsonb_array_elements(p_records) loop
   validated:=forge_private.valid_record(entry->>'kind',entry->>'id',entry->'data');
   insert into public.forge_records(owner,kind,id,data,revision) values
     (u,entry->>'kind',entry->>'id',validated,greatest(1,coalesce((previous_versions->>(concat(entry->>'kind',':',entry->>'id')))::integer,0),
        least(coalesce((entry->>'revision')::integer,1),1000000000))+1);
 end loop;
 for entry in select value from jsonb_array_elements(p_photos) loop
   photo_id:=(entry->>'id')::uuid;
   if not forge_private.photo_ready(u,photo_id) then raise sqlstate 'PT422' using message='Faltan archivos de una fotografía'; end if;
   insert into public.forge_photos values(u,photo_id,(entry->>'date')::date,entry->>'category');
 end loop;
 return jsonb_build_object('ok',true,'previousPhotos',prior);
end $$;

create function public.forge_photo_orphans()
returns setof text language sql stable security definer set search_path='' as $$
 select o.name from storage.objects o where o.bucket_id='forge-progress'
   and split_part(o.name,'/',1)=forge_private.me()::text and o.created_at < now()-interval '24 hours'
   and not exists(select from public.forge_photos p where p.owner=auth.uid()
        and o.name in (p.owner||'/'||p.id||'.jpg',p.owner||'/'||p.id||'-thumb.jpg'))
 limit 100
$$;
revoke all on function public.forge_photo(text,uuid,date,text),public.forge_restore(jsonb,jsonb,boolean),public.forge_photo_orphans() from public,anon,authenticated;
grant execute on function public.forge_photo(text,uuid,date,text),public.forge_restore(jsonb,jsonb,boolean),public.forge_photo_orphans() to authenticated;
commit;
