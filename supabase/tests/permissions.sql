begin;
insert into auth.users(id,email) values
 ('10000000-0000-4000-8000-000000000001','admin@example.invalid'),
 ('10000000-0000-4000-8000-000000000002','guest@example.invalid');
insert into forge_private.members(uid,id,username,admin) overriding system value values
 ('10000000-0000-4000-8000-000000000001',1,'Atleta',true),
 ('10000000-0000-4000-8000-000000000002',2,'Rival',false);
select setval(pg_get_serial_sequence('forge_private.members','id'),2);
set local role anon;
do $$
begin
 if (select count(*) from public.forge_catalog)<>186 then raise exception 'Catálogo incorrecto'; end if;
 begin perform public.forge_account(); raise exception 'RPC expuesta a anónimo'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$
declare ex jsonb; workout jsonb; receipt jsonb;
begin
 select detail into ex from public.forge_catalog where id='ex-001';
 workout:=jsonb_build_object('name','Push','started','2026-12-01T10:00:00Z','ended','2026-12-01T11:00:00Z','exercises',
   jsonb_build_array(jsonb_build_object('id','e','exercise',ex,'sets',jsonb_build_array(
     jsonb_build_object('id','s','weight',30,'reps',8,'done',true),
     jsonb_build_object('id','warm','weight',100,'reps',8,'done',true,'type','Calentamiento')))));
 receipt:=public.forge_write('workout','admin-workout',workout,0,'30000000-0000-4000-8000-000000000001');
 if receipt->>'revision'<>'1' or receipt<>public.forge_write('workout','admin-workout',workout,0,'30000000-0000-4000-8000-000000000001') then
   raise exception 'Reintento duplicó o perdió la operación';
 end if;
 perform public.forge_write('measurement','private-weight','{"date":"2026-12-01","values":{"Peso":77}}',0);
 insert into storage.objects(bucket_id,name,metadata) values
 ('forge-progress','10000000-0000-4000-8000-000000000001/20000000-0000-4000-8000-000000000001.jpg','{"size":100}'),
 ('forge-progress','10000000-0000-4000-8000-000000000001/20000000-0000-4000-8000-000000000001-thumb.jpg','{"size":100}');
 perform public.forge_photo('add','20000000-0000-4000-8000-000000000001','2026-12-01','Frontal');
 if (public.forge_competition('load','ex-001')->'entries'->0->>'score')::numeric<>30 then
   raise exception 'Incluyó calentamiento o dobló el peso por mancuerna';
 end if;
 if public.forge_profile(1)->>'rank'<>'BRONZE' then raise exception 'Rango inválido'; end if;
 if not exists(select from jsonb_array_elements(public.forge_my_records()) r where r->>'type'='Carga · 8 reps' and (r->>'value')::numeric=30) then raise exception 'Récord personal por repeticiones ausente'; end if;
 if jsonb_array_length(public.forge_feed())=0 then raise exception 'Actividad propia ausente'; end if;
 perform public.forge_invites('create',24,1);
 perform public.forge_social('profile_save','{"discoverable":true,"visibility":{"rankings":"friends","statistics":"friends"}}');
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $$
declare ex jsonb; workout jsonb; standing jsonb;
begin
 if exists(select from public.forge_records) or exists(select from public.forge_photos) or exists(select from storage.objects) then
   raise exception 'Fuga de filas privadas';
 end if;
 if jsonb_array_length(public.forge_competition('load','ex-001')->'entries')<>0 then raise exception 'Fuga de ranking'; end if;
 begin
   perform public.forge_delete('measurement','private-weight',1);
   raise exception 'Borrado ajeno permitido';
 exception when sqlstate 'PT409' then null;
 end;
 begin perform public.forge_invites('create'); raise exception 'Invitación no administrativa'; exception when sqlstate 'PT403' then null; end;
 begin perform public.forge_reserve_invite('invalid'); raise exception 'Reserva accesible'; exception when insufficient_privilege then null; end;
 begin update public.forge_records set revision=100; raise exception 'UPDATE directo concedido'; exception when insufficient_privilege then null; end;
 begin perform forge_private.me(); raise exception 'Esquema privado accesible'; exception when insufficient_privilege then null; end;
 begin
   insert into storage.objects(bucket_id,name) values('forge-progress','10000000-0000-4000-8000-000000000001/20000000-0000-4000-8000-000000000002.jpg');
   raise exception 'Suplantación de prefijo de almacenamiento';
 exception when insufficient_privilege then null;
 end;
 perform public.forge_social('friend_change','{"other":1,"action":"request"}');
 select detail into ex from public.forge_catalog where id='ex-001';
 workout:=jsonb_build_object('name','Push','started','2026-12-01T12:00:00Z','ended','2026-12-01T13:00:00Z','exercises',
   jsonb_build_array(jsonb_build_object('id','e','exercise',ex,'sets',jsonb_build_array(jsonb_build_object('id','s','weight',40,'reps',8,'done',true)))));
 perform public.forge_write('workout','guest-workout',workout,0);
 perform public.forge_write('workout','incompatible',jsonb_set(workout,'{exercises,0,exercise,mode}','"total"'),0);
 perform public.forge_social('profile_save','{"visibility":{"rankings":"friends","statistics":"friends"}}');
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$
declare ranking jsonb;
begin
 perform public.forge_social('friend_change','{"other":2,"action":"accept"}');
 ranking:=public.forge_competition('load','ex-001')->'entries';
 if jsonb_array_length(ranking)<>2 or (ranking->0->>'score')::numeric<>40 then raise exception 'Ranking incompatible o incompleto'; end if;
 ranking:=public.forge_competition('volume','ex-001')->'entries';
 if (ranking->0->>'score')::numeric<>640 or (ranking->1->>'score')::numeric<>480 then raise exception 'Convención de volumen no conservada'; end if;
 ranking:=public.forge_competition(p_metric=>'rm',p_exercise=>'ex-001',p_compare=>true)->'entries';
 if jsonb_array_length(ranking)<>2 or jsonb_array_length(ranking->0->'points')<>1 then raise exception 'Comparación no disponible'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $$
declare snapshot jsonb;
begin
 snapshot:=public.forge_personal_snapshot();
 if exists(select from jsonb_array_elements(snapshot->'records') value where value->>'id'='private-weight')
   or jsonb_array_length(snapshot->'photos')<>0 then raise exception 'Copia personal con filas ajenas'; end if;
end $$;
select public.forge_social('profile_save','{}');
select public.forge_restore('[{"kind":"measurement","id":"imported","revision":1,"data":{"date":"2026-12-01","values":{"Peso":80}}}]','[]',true);
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$
begin
 if jsonb_array_length(public.forge_competition('load','ex-001')->'entries')<>1 then raise exception 'No se respetó la retirada del consentimiento'; end if;
 if not exists(select from public.forge_records where id='private-weight') or not exists(select from public.forge_photos) then
   raise exception 'Restauración de otra cuenta afectó a datos privados';
 end if;
end $$;
reset role;
do $$
declare code text:='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'; hold uuid;
begin
 insert into forge_private.invitations(token,expires,maximum) values
 (encode(extensions.digest(code,'sha256'),'hex'),now()+interval '1 day',1);
 set local role service_role;
 hold:=public.forge_reserve_invite(code);
 begin perform public.forge_reserve_invite(code); raise exception 'Se superó el límite de invitación';
 exception when sqlstate 'PT403' then null;
 end;
 perform public.forge_release_invite(hold);
 hold:=public.forge_reserve_invite(code);
 reset role;
 insert into auth.users(id,email) values('10000000-0000-4000-8000-000000000003','registered@example.invalid');
 set local role service_role;
 perform public.forge_complete_invite(hold,'10000000-0000-4000-8000-000000000003','Registrado');
 reset role;
 if (select admin from forge_private.members where uid='10000000-0000-4000-8000-000000000003') then
   raise exception 'Invitado con rol de administrador';
 end if;
end $$;
rollback;
