#!/usr/bin/env python3
"""Administrator-only recovery when the project's email quota is unavailable."""
import argparse
from getpass import getpass
import json
import os
import urllib.parse
import urllib.request
from uuid import UUID

parser=argparse.ArgumentParser()
parser.add_argument('uid',type=UUID)
args=parser.parse_args()
origin=urllib.parse.urlsplit(os.environ['FORGE_SUPABASE_URL'])
if origin.scheme!='https' or not origin.hostname or not origin.hostname.endswith('.supabase.co') or origin.username or origin.port or origin.query or origin.fragment or origin.path not in ('','/'):
    parser.error('Usa la URL HTTPS del proyecto Supabase')
password=getpass('Nueva contraseña: ')
if not 12<=len(password)<=72 or password!=getpass('Repite la contraseña: '):
    parser.error('Usa entre 12 y 72 caracteres e introduce la misma contraseña dos veces')
key=os.environ['FORGE_SUPABASE_SERVICE_KEY']
headers={'apikey':key,'Content-Type':'application/json'}
if not key.startswith('sb_secret_'):
    headers['Authorization']='Bearer '+key
url=f'{origin.scheme}://{origin.hostname}/auth/v1/admin/users/{args.uid}'
request=urllib.request.Request(url,json.dumps({'password':password}).encode(),headers,method='PUT')
with urllib.request.urlopen(request,timeout=30) as response:
    print('Contraseña actualizada' if response.status==200 else f'Supabase respondió con HTTP {response.status}')
