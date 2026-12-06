#!/usr/bin/env python3
"""Archive FORGE Storage files separately from PostgreSQL, using operator-only credentials."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

BUCKET = 'forge-progress'
PREFIX = re.compile(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}')
OBJECT = re.compile(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:-thumb)?\.jpg')

class Storage:
    def __init__(self):
        raw=os.environ['FORGE_SUPABASE_URL'].rstrip('/')
        parsed=urllib.parse.urlsplit(raw)
        if parsed.scheme!='https' or not parsed.hostname or not parsed.hostname.endswith('.supabase.co') or parsed.path or parsed.query or parsed.fragment or parsed.username or parsed.port:
            raise ValueError('Usa la URL HTTPS del proyecto Supabase')
        self.url=raw+'/storage/v1'
        self.key=os.environ['FORGE_SUPABASE_SERVICE_KEY']

    def request(self,method,endpoint,payload=None,mime='application/json'):
        headers={'apikey':self.key,'Content-Type':mime,'x-upsert':'false'}
        if not self.key.startswith('sb_secret_'):
            headers['Authorization']='Bearer '+self.key
        request=urllib.request.Request(self.url+endpoint,data=payload,method=method,headers=headers)
        with urllib.request.urlopen(request,timeout=45) as response:
            return response.read()

    def lists(self,prefix):
        offset=0
        while True:
            result=json.loads(self.request('POST','/object/list/'+BUCKET,json.dumps({
                'prefix':prefix,'limit':100,'offset':offset,'sortBy':{'column':'name','order':'asc'},
            }).encode()))
            yield from result
            if len(result)<100:
                return
            offset+=len(result)

    def upload(self,name,data):
        self.request('POST','/object/'+BUCKET+'/'+urllib.parse.quote(name,safe='/'),data,'image/jpeg')

    def object(self,name):
        return self.request('GET','/object/authenticated/'+BUCKET+'/'+urllib.parse.quote(name,safe='/'))

    def remove(self,names):
        if names:
            self.request('DELETE','/object/'+BUCKET,json.dumps({'prefixes':names}).encode())

def sha(data):
    return hashlib.sha256(data).hexdigest()

def validate_path(name):
    parts=name.split('/')
    return len(parts)==2 and PREFIX.fullmatch(parts[0]) and OBJECT.fullmatch(parts[1])

def backup(storage,root):
    root.mkdir(mode=0o700,parents=False,exist_ok=False)
    manifest=[]
    for folder in storage.lists(''):
        uid=folder['name']
        if not PREFIX.fullmatch(uid):
            continue
        for item in storage.lists(uid):
            path=uid+'/'+item['name']
            if not validate_path(path):
                continue
            data=storage.object(path)
            output=root/path
            output.parent.mkdir(mode=0o700,exist_ok=True)
            output.write_bytes(data)
            manifest.append(dict(path=path,sha256=sha(data),size=len(data)))
    (root/'manifest.json').write_text(json.dumps({'version':1,'bucket':BUCKET,'files':manifest},indent=2))
    print(f'{len(manifest)} archivos respaldados')

def restore(storage,root):
    manifest=json.loads((root/'manifest.json').read_text())
    if manifest.get('version')!=1 or manifest.get('bucket')!=BUCKET:
        raise ValueError('Manifiesto no válido')
    for item in manifest['files']:
        name=item['path']
        if not validate_path(name):
            raise ValueError('Ruta inválida en el manifiesto')
        data=(root/name).read_bytes()
        if sha(data)!=item['sha256'] or len(data)!=item['size']:
            raise ValueError(f'La copia no coincide con su manifiesto: {name}')
    files=manifest['files']
    existing_by_uid={}
    for item in files:
        name=item['path']
        folder,filename=name.split('/')
        if folder not in existing_by_uid:
            existing_by_uid[folder]={row['name'] for row in storage.lists(folder)}
        if filename in existing_by_uid[folder]:
            if sha(storage.object(name))!=item['sha256']:
                raise ValueError(f'Ya existe otro archivo en {name}. No se sobrescribió.')
            continue
        storage.upload(name,(root/name).read_bytes())
        existing_by_uid[folder].add(filename)
    print(f'{len(files)} archivos comprobados en destino')

if __name__=='__main__':
    os.umask(0o077)
    parser=argparse.ArgumentParser()
    parser.add_argument('action',choices=['backup','restore'])
    parser.add_argument('folder',type=Path)
    args=parser.parse_args()
    try:
        (backup if args.action=='backup' else restore)(Storage(),args.folder)
    except (ValueError,KeyError,urllib.error.URLError,OSError) as exc:
        sys.exit(f'Operación detenida: {exc}')
