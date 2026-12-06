begin;
create function public.forge_personal_snapshot() returns jsonb language sql stable security definer set search_path='' as $$
 with me as (select forge_private.me() uid)
 select jsonb_build_object('records',coalesce(
   (select jsonb_agg(jsonb_build_object('kind',kind,'id',id,'revision',revision,'data',data) order by updated_at desc,id)
     from public.forge_records r where r.owner=me.uid),'[]'),
   'photos',coalesce((select jsonb_agg(jsonb_build_object('id',id,'date',date,'category',category) order by date desc,id)
     from public.forge_photos p where p.owner=me.uid),'[]'))
 from me
$$;
revoke all on function public.forge_personal_snapshot() from public,anon,authenticated;
grant execute on function public.forge_personal_snapshot() to authenticated;
commit;
