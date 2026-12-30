-- Additive only: new private table + two RPCs. Touches no existing table or data.
begin;
create table forge_private.step_days(
 owner uuid not null references forge_private.members(uid) on delete cascade,
 day date not null,
 steps integer not null check(steps between 0 and 200000),
 updated timestamptz not null default now(),
 primary key(owner,day)
);
alter table forge_private.step_days enable row level security;
revoke all on table forge_private.step_days from public,anon,authenticated;

-- Upserts up to 60 days of [{"date":"YYYY-MM-DD","steps":n}]. Keeps the highest value so a
-- stale device can never lower a total already stored.
create function public.forge_steps_sync(p_days jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=forge_private.me(); d jsonb;
begin
 if jsonb_typeof(p_days) is distinct from 'array' or jsonb_array_length(p_days)>60
 then raise sqlstate 'PT422' using message='Pasos inválidos'; end if;
 for d in select * from jsonb_array_elements(p_days) loop
  insert into forge_private.step_days(owner,day,steps)
  values(u,(d->>'date')::date,(d->>'steps')::int)
  on conflict(owner,day) do update
   set steps=greatest(forge_private.step_days.steps,excluded.steps),updated=now();
 end loop;
 return '{"ok":true}';
end $$;

create function public.forge_steps_list(p_days integer default 7)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('date',day,'steps',steps) order by day),'[]')
 from forge_private.step_days
 where owner=forge_private.me() and day>=current_date-least(greatest(p_days,1),365)
$$;

revoke all on function public.forge_steps_sync(jsonb) from public,anon,authenticated;
revoke all on function public.forge_steps_list(integer) from public,anon,authenticated;
grant execute on function public.forge_steps_sync(jsonb) to authenticated;
grant execute on function public.forge_steps_list(integer) to authenticated;
commit;
