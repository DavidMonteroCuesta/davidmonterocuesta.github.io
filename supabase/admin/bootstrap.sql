-- Sustituye el UUID y el nombre de ejemplo. Ejecuta este bloque una sola vez en SQL Editor.
-- Crea primero la cuenta de correo en Authentication > Users.
do $$
declare
  target uuid := '00000000-0000-0000-0000-000000000000';
  display_name text := 'Administrador';
begin
  if not exists(select from auth.users where id=target) then
    raise exception 'Sustituye target por el UUID real de Authentication > Users';
  end if;
  if exists(select from forge_private.members) then
    raise exception 'La instalación FORGE ya tiene cuentas';
  end if;
  insert into forge_private.members(uid,username,admin) values(target,display_name,true);
end $$;
