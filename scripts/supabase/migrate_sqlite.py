#!/usr/bin/env python3
"""Import the old administrator snapshot into a new FORGE PostgreSQL deployment."""
import argparse
from contextlib import closing
import json
import os
from pathlib import Path
import re
import sqlite3
import tempfile
from uuid import UUID,uuid4
import zipfile

from storage_archive import Storage

TABLES=('users','records','photos','profiles','friends','friendships','blocks','clubs','club_members','notifications','cheers','social_events')

def read_bundle(filename):
    with zipfile.ZipFile(filename) as bundle,tempfile.TemporaryDirectory() as working:
        paths=bundle.namelist()
        if len(set(paths))!=len(paths) or 'forge.db' not in paths:
            raise ValueError('Copia de instancia no válida')
        backup=Path(working)/'forge.db'
        backup.write_bytes(bundle.read('forge.db'))
        with closing(sqlite3.connect(f'{backup.as_uri()}?mode=ro',uri=True)) as old:
            old.execute('pragma trusted_schema=off')
            if old.execute('pragma integrity_check').fetchone()!=('ok',):
                raise ValueError('SQLite no es íntegro')
            old.row_factory=sqlite3.Row
            existing={row['name'] for row in old.execute("select name from sqlite_master where type='table'")}
            data={table:[dict(row) for row in old.execute(f'select * from {table}')] for table in TABLES if table in existing}
        for required in ('users','records','photos'):
            if required not in data:
                raise ValueError(f'Falta la tabla {required}')
        for photo in data['photos']:
            photo_id=photo['id']
            if not re.fullmatch('[a-f0-9]{32}',photo_id):
                raise ValueError('Identificador de fotografía inválido')
            for tail in ('.jpg','-thumb.jpg'):
                item=bundle.getinfo('photos/'+photo_id+tail)
                if item.file_size>2_097_152:
                    raise ValueError(f'Foto {photo_id} supera 2 MB. Comprímela antes de migrar.')
    return data

def resolve_targets(source,mapping):
    if set(mapping)!=set(str(row['id']) for row in source['users']):
        raise ValueError('El mapa debe contener todos y solo los IDs de la copia')
    users={int(owner):str(UUID(uid)) for owner,uid in mapping.items()}
    if len(set(users.values()))!=len(users):
        raise ValueError('Cada usuario de SQLite requiere un UUID distinto')
    return users

def move(source,mapping,snapshot,retain_sharing):
    import psycopg
    from psycopg.types.json import Jsonb
    storage=Storage()
    uploaded=[]
    committed=False
    def owner(old):
        return mapping[int(old)]
    try:
        with closing(psycopg.connect(os.environ['FORGE_DATABASE_URL'])) as connection,zipfile.ZipFile(snapshot) as archive:
            with connection.transaction():
                with connection.cursor() as cur:
                    cur.execute("select pg_advisory_xact_lock(hashtextextended('forge-import',0))")
                    cur.execute('lock table forge_private.members, public.forge_records, public.forge_photos, forge_private.clubs, forge_private.friends, forge_private.blocks, forge_private.notifications in share row exclusive mode')
                    for table in ('public.forge_records','public.forge_photos','forge_private.clubs','forge_private.friends','forge_private.blocks','forge_private.notifications'):
                        cur.execute(f'select exists(select from {table})')
                        if cur.fetchone()[0]:
                            raise ValueError('El destino ya contiene datos de FORGE. Usa una instalación vacía.')
                    ids={}
                    for row in source['users']:
                        uid=owner(row['id'])
                        cur.execute('select exists(select from auth.users where id=%s)',(uid,))
                        if not cur.fetchone()[0]:
                            raise ValueError(f'Falta el usuario de Auth correspondiente a SQLite #{row["id"]}')
                        cur.execute('select id,username,admin from forge_private.members where uid=%s',(uid,))
                        existing_member=cur.fetchone()
                        allowed_admin=bool(row.get('admin',row['id']==1))
                        if existing_member:
                            # A manual bootstrap of the original administrator may already exist.
                            if not allowed_admin or not existing_member[2]:
                                raise ValueError('Ya existe una cuenta FORGE en el destino. Revisa el mapa de usuarios.')
                            ids[row['id']]=existing_member[0]
                        else:
                            cur.execute('insert into forge_private.members(uid,username,admin) values(%s,%s,%s) returning id',
                                        (uid,row['username'],allowed_admin))
                            ids[row['id']]=cur.fetchone()[0]
                    club_ids={}
                    for row in source.get('clubs',[]):
                        cur.execute('insert into forge_private.clubs(owner,name,description,icon) values(%s,%s,%s,%s) returning id',
                                    (owner(row['owner']),row['name'],row['description'],row['icon']))
                        club_ids[row['id']]=cur.fetchone()[0]
                    for row in source.get('profiles',[]):
                        profile=json.loads(row['body'])
                        if retain_sharing:
                            profile['groups']=[club_ids[key] for key in profile.get('groups',[]) if key in club_ids]
                            profile['selected']=[ids[key] for key in profile.get('selected',[]) if key in ids]
                        else:
                            profile.update(discoverable=False,visibility={},groups=[],selected=[],relative=False)
                        cur.execute('update forge_private.members set profile=%s where uid=%s',(Jsonb(profile),owner(row['owner'])))
                    for row in source['records']:
                        document=Jsonb(json.loads(row['body']))
                        cur.execute('''insert into public.forge_records(owner,kind,id,data,revision,updated_at)
                            values(%s,%s,%s,forge_private.valid_record(%s,%s,%s),%s,
                            coalesce(%s::timestamp at time zone 'UTC',now()))''',
                            (owner(row['owner']),row['kind'],row['id'],row['kind'],row['id'],document,row['revision'],row.get('updated')))
                    for row in source.get('friendships',source.get('friends',[])):
                        cur.execute('insert into forge_private.friends values(%s,%s,%s)',
                                    (owner(row['sender']),owner(row['recipient']),bool(row['accepted'])))
                    for row in source.get('blocks',[]):
                        cur.execute('insert into forge_private.blocks values(%s,%s)',(owner(row['owner']),owner(row['blocked'])))
                    for row in source.get('club_members',[]):
                        cur.execute('insert into forge_private.club_members values(%s,%s,%s)',
                                    (club_ids[row['club']],owner(row['member']),bool(row['accepted'])))
                    for row in source.get('notifications',[]):
                        cur.execute('''insert into forge_private.notifications(owner,actor,kind,message,seen,created)
                            values(%s,%s,%s,%s,%s,%s::timestamp at time zone 'UTC')''',
                            (owner(row['owner']),owner(row['actor']) if row['actor'] else None,row['kind'],row['message'],
                             bool(row['seen']),row['created']))
                    for row in source.get('cheers',[]):
                        cur.execute('insert into forge_private.cheers values(%s,%s,%s)',(owner(row['fan']),owner(row['owner']),row['workout']))
                    for row in source.get('social_events',[]):
                        event=row['event']
                        if event.startswith('group:'):
                            legacy_club=int(event.split(':',1)[1])
                            if legacy_club not in club_ids:
                                continue
                            event=f'group:{club_ids[legacy_club]}'
                        cur.execute('''insert into forge_private.social_events values(%s,%s,%s::timestamp at time zone 'UTC')''',
                                    (owner(row['owner']),event,row['created']))
                    for photo in source['photos']:
                        uid=owner(photo['owner'])
                        identifier=str(uuid4())
                        for tail in ('.jpg','-thumb.jpg'):
                            name=uid+'/'+identifier+tail
                            storage.upload(name,archive.read('photos/'+photo['id']+tail))
                            uploaded.append(name)
                        cur.execute('insert into public.forge_photos values(%s,%s,%s,%s)',
                                    (uid,identifier,photo['date'],photo['category']))
            committed=True
    except Exception:
        if not committed:
            # Commit errors may be ambiguous. Only remove an uploaded object if the database confirms it is unreferenced.
            try:
                with closing(psycopg.connect(os.environ['FORGE_DATABASE_URL'])) as connection:
                    with connection.cursor() as cur:
                        for name in uploaded:
                            uid,filename=name.split('/')
                            item=filename.removesuffix('.jpg').removesuffix('-thumb')
                            cur.execute('select exists(select from public.forge_photos where owner=%s and id=%s)',(uid,item))
                            if not cur.fetchone()[0]:
                                storage.remove([name])
            except Exception:
                print('Quedaron archivos de staging para revisar. La tarea de limpieza de FORGE detecta huérfanos.')
        raise

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('backup',type=Path)
    parser.add_argument('--mapping',type=Path)
    parser.add_argument('--apply',action='store_true')
    parser.add_argument('--retain-sharing',action='store_true')
    args=parser.parse_args()
    data=read_bundle(args.backup)
    print(json.dumps({table:len(rows) for table,rows in data.items()},ensure_ascii=False,indent=2))
    mapping=resolve_targets(data,json.loads(args.mapping.read_text())) if args.mapping else None
    if not args.apply:
        print('Solo inventario. IDs SQLite:',', '.join(str(row['id']) for row in data['users']))
        return
    if mapping is None:
        parser.error('--apply requiere --mapping')
    move(data,mapping,args.backup,args.retain_sharing)
    print('Migración completada. SQLite no se ha modificado.')

if __name__=='__main__':
    main()
