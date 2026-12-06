import base64
import csv
import hashlib
import hmac
import io
import json
import os
import re
import secrets
import sqlite3
import tempfile
import time
import warnings
import zipfile
from contextlib import asynccontextmanager, closing
from functools import wraps
from threading import RLock
from datetime import date
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps
from pydantic import ValidationError
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from .analytics import analyze
from .db import DATA, DB, engine, migrate
from .models import Credentials, Exercise, Goal, Measurement, PasswordChange, Preferences, Routine, Schedule, Update, UsernameChange, Workout

P = PasswordHasher()
DUMMY = P.hash(secrets.token_hex())
SETUP = os.getenv('FORGE_SETUP_CODE','')
SECURE = os.getenv('FORGE_SECURE_COOKIE','0') == '1'
DIST = Path(os.getenv('FORGE_DIST','frontend/dist')).resolve()
COOKIE = 'forge_session'
KEEP = 60 * 60 * 24 * 30
KINDS = {'exercise','workout','routine','measurement','goal','settings','favorite','schedule'}
PHOTO_DIR = DATA / 'photos'
BACKUP_DIR = DATA / 'backups'
Image.MAX_IMAGE_PIXELS = 20_000_000
photo_lock=RLock()

def photo_transaction(fn):
    @wraps(fn)
    def locked(*args, **kwargs):
        with photo_lock:
            return fn(*args, **kwargs)
    return locked

@asynccontextmanager
async def lifespan(_):
    migrate()
    PHOTO_DIR.mkdir(exist_ok=True)
    BACKUP_DIR.mkdir(exist_ok=True)
    yield

app = FastAPI(title='FORGE', lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

@app.middleware('http')
async def guard(request, call_next):
    if request.url.path.startswith('/api') and request.method not in ('GET','HEAD','OPTIONS'):
        # The custom header makes cross-origin browser writes require a preflight.
        if request.headers.get('x-forge-request') != '1':
            return Response(status_code=403)
        try:
            if int(request.headers.get('content-length','0')) > (110_000_000 if request.url.path=='/api/restore' else 12_000_000):
                return Response(status_code=413)
        except ValueError:
            return Response(status_code=400)
    response = await call_next(request)
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'DENY'
    response.headers['Referrer-Policy'] = 'same-origin'
    response.headers['Content-Security-Policy'] = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
    if request.url.path.startswith('/api'):
        response.headers['Cache-Control'] = 'private, no-store'
    if SECURE:
        response.headers['Strict-Transport-Security'] = 'max-age=31536000'
    return response

def query(conn, sql, **params):
    return conn.execute(text(sql),params)

def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()

def identified(request: Request):
    token = request.cookies.get(COOKIE,'')
    if not token or len(token)>100:
        return None
    with engine.connect() as conn:
        return query(conn, 'SELECT u.id,u.username,u.admin FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=:token AND s.expires>:now',
                     token=digest(token),now=int(time.time())).mappings().first()

def private(user=Depends(identified)):
    if user is None:
        raise HTTPException(401,'Inicia sesión para continuar')
    return user

def session(conn, response, owner):
    token = secrets.token_urlsafe(36)
    now = int(time.time())
    query(conn,'DELETE FROM sessions WHERE expires<=:now',now=now)
    query(conn,'INSERT INTO sessions VALUES(:token,:owner,:expires)',owner=owner,token=digest(token),expires=now+KEEP)
    response.set_cookie(COOKIE, token, max_age=KEEP, httponly=True, secure=SECURE,samesite='strict',path='/')

def rate_limit(request):
    client = request.client.host if request.client else 'unknown'
    now = int(time.time())
    with engine.begin() as conn:
        query(conn,'DELETE FROM attempts WHERE since<:cutoff',cutoff=now-900)
        count = query(conn,'''INSERT INTO attempts VALUES(:client,1,:now)
            ON CONFLICT(client) DO UPDATE SET count=count+1 RETURNING count''',client=client,now=now).scalar_one()
    if count > 12:
        raise HTTPException(429,'Demasiados intentos. Espera 15 minutos.')

@app.get('/api/health')
def health():
    with engine.connect() as conn:
        query(conn,'SELECT 1')
    return {'status':'ok'}

@app.get('/api/account')
def account(user=Depends(identified)):
    with engine.connect() as conn:
        configured = bool(query(conn,'SELECT 1 FROM users').scalar())
    return {'user':user['username'] if user else None,'userId':user['id'] if user else None,'admin':bool(user and user['admin']),'configured':configured,'setupCode':bool(SETUP)}

@app.post('/api/setup')
def setup(body: Credentials, request: Request, response: Response):
    rate_limit(request)
    if not SETUP or not hmac.compare_digest(body.code.encode(),SETUP.encode()):
        raise HTTPException(403,'Código de configuración incorrecto')
    if len(body.password)<12 or not body.username.strip():
        raise HTTPException(422,'Introduce un nombre y una contraseña de al menos 12 caracteres')
    hashed=P.hash(body.password)
    with engine.begin() as conn:
        conn.exec_driver_sql('BEGIN IMMEDIATE')
        if query(conn,'SELECT 1 FROM users LIMIT 1').scalar():
            raise HTTPException(409,'La cuenta ya está configurada')
        query(conn,'INSERT INTO users(id,username,password,admin) VALUES(1,:name,:hash,1)',name=body.username.strip(),hash=hashed)
        session(conn,response,1)
    return {'user':body.username.strip()}

@app.post('/api/login')
def login(body: Credentials, request: Request, response: Response):
    rate_limit(request)
    with engine.connect() as conn:
        row=query(conn,'SELECT id,username,password FROM users WHERE username=:name',name=body.username.strip()).first()
    try:
        valid=P.verify(row.password if row else DUMMY, body.password)
    except VerificationError:
        valid=False
    if not row or not valid:
        raise HTTPException(401,'Usuario o contraseña incorrectos')
    with engine.begin() as conn:
        conn.exec_driver_sql('BEGIN IMMEDIATE')
        if query(conn,'SELECT password FROM users WHERE id=:owner',owner=row.id).scalar()!=row.password:
            raise HTTPException(409,'La contraseña ha cambiado')
        session(conn,response,row.id)
    return {'user':row.username}

@app.post('/api/logout')
def logout(request: Request,response: Response):
    with engine.begin() as conn:
        query(conn,'DELETE FROM sessions WHERE token=:token',token=digest(request.cookies.get(COOKIE,'')))
    response.delete_cookie(COOKIE,path='/',secure=SECURE,httponly=True,samesite='strict')
    return {'ok':True}

@app.post('/api/password')
def password(body:PasswordChange,response:Response,user=Depends(private)):
    with engine.begin() as conn:
        conn.exec_driver_sql('BEGIN IMMEDIATE')
        current=query(conn,'SELECT password FROM users WHERE id=:owner',owner=user['id']).scalar_one()
        try:
            P.verify(current,body.current)
        except VerificationError:
            raise HTTPException(403,'La contraseña actual es incorrecta')
        updated=query(conn,'UPDATE users SET password=:new WHERE id=:owner AND password=:old',owner=user['id'],new=P.hash(body.password),old=current)
        if not updated.rowcount:
            raise HTTPException(409,'La contraseña ha cambiado')
        query(conn,'DELETE FROM sessions WHERE user_id=:owner',owner=user['id'])
        session(conn,response,user['id'])
    return {'ok':True}

@app.post('/api/username')
def username(body:UsernameChange,user=Depends(private)):
    name=body.username.strip()
    if not name:
        raise HTTPException(422,'Introduce un nombre de usuario')
    with engine.begin() as conn:
        try:
            query(conn,'UPDATE users SET username=:name WHERE id=:owner',owner=user['id'],name=name)
        except IntegrityError:
            raise HTTPException(409,'Ese usuario ya existe')
    return {'user':name}

def decode(row):
    return {'id':row.id,'revision':row.revision,'data':json.loads(row.body)}

def rows(conn, kind, owner):
    return [decode(row) for row in query(conn,'SELECT * FROM records WHERE owner=:owner AND kind=:kind ORDER BY updated DESC,id',kind=kind,owner=owner)]

@app.get('/api/catalog')
def catalog():
    with engine.connect() as conn:
        return [json.loads(detail) for detail in query(conn,'SELECT detail FROM exercise_catalog ORDER BY id').scalars()]

@app.get('/api/state')
def state(user=Depends(private)):
    with engine.begin() as conn:
        grouped = {kind:rows(conn,kind,user['id']) for kind in KINDS}
        photos = [dict(row._mapping) for row in query(conn,'SELECT id,date,category FROM photos WHERE owner=:owner ORDER BY date DESC',owner=user['id'])]
    settings = grouped.get('settings',[{}])
    prefs = settings[0]['data'] if settings else {}
    return {**grouped,'photos':photos,'analytics':analyze(grouped['workout'],prefs.get('warmups',False),prefs.get('timezone','Europe/Madrid'),prefs.get('formula','Epley'))}

def normalize(kind, identifier, data):
    if kind not in KINDS or not re.fullmatch(r'[a-zA-Z0-9_-]{1,100}',identifier):
        raise HTTPException(404,'Registro desconocido')
    try:
        models={'exercise':Exercise,'workout':Workout,'routine':Routine,'measurement':Measurement,'schedule':Schedule,'goal':Goal,'settings':Preferences}
        if kind=='exercise':
            data={**data,'id':identifier}
        if kind=='settings':
            if identifier!='preferences':
                raise ValueError()
            ZoneInfo(data.get('timezone','Europe/Madrid'))
        if model:=models.get(kind):
            data=model.model_validate(data).model_dump(mode='json',exclude_none=True)
        if kind in ('measurement','goal'):
            date.fromisoformat(data['date'])
        return json.dumps(data,ensure_ascii=False,allow_nan=False)
    except ValidationError as error:
        raise HTTPException(422, error.errors(include_context=False,include_input=False))
    except (ValueError,TypeError,KeyError,AttributeError,ZoneInfoNotFoundError):
        raise HTTPException(422,'Los datos del registro no son válidos')

@app.put('/api/records/{kind}/{identifier}')
def save(kind:str,identifier:str,body:Update,user=Depends(private)):
    serialized=normalize(kind,identifier,body.data)
    with engine.begin() as conn:
        params=dict(owner=user['id'],kind=kind,id=identifier,body=serialized,revision=body.revision)
        # Reserve the transaction before checking the receipt and active-session invariant.
        if body.operation or (kind=='workout' and not body.data.get('ended')):
            conn.exec_driver_sql('BEGIN IMMEDIATE')
        if body.operation:
            params.update(operation=body.operation, hash=digest(serialized), now=int(time.time()))
            receipt=query(conn,'SELECT * FROM operations WHERE owner=:owner AND operation=:operation',**params).first()
            if receipt:
                existing=query(conn,'SELECT * FROM records WHERE owner=:owner AND kind=:kind AND id=:id',**params).first()
                if not existing or receipt.kind!=kind or receipt.record!=identifier or receipt.hash!=params['hash'] or receipt.revision!=existing.revision:
                    raise HTTPException(409,'Esta operación ya se procesó y el registro cambió')
                return decode(existing)
        if kind=='workout' and not body.data.get('ended'):
            active=query(conn,"""SELECT id FROM records WHERE owner=:owner AND kind='workout'
                AND json_extract(body,'$.ended') IS NULL AND id<>:id""",id=identifier,owner=user['id']).scalar()
            if active:
                raise HTTPException(409,'Ya hay un entrenamiento en curso. Recarga para abrirlo.')
        if body.revision:
            row=query(conn,'''UPDATE records SET body=:body,revision=revision+1,updated=CURRENT_TIMESTAMP
                WHERE owner=:owner AND kind=:kind AND id=:id AND revision=:revision RETURNING *''',**params).first()
        else:
            row=query(conn,'''INSERT OR IGNORE INTO records(owner,kind,id,body)
                VALUES(:owner,:kind,:id,:body) RETURNING *''',**params).first()
        if row:
            if body.operation:
                query(conn,'DELETE FROM operations WHERE owner=:owner AND created<:cutoff',
                      owner=user['id'],cutoff=params['now']-KEEP)
                query(conn,'''INSERT INTO operations(owner,operation,kind,record,hash,revision,created)
                       VALUES(:owner,:operation,:kind,:id,:hash,:saved_revision,:now)''',saved_revision=row.revision,**params)
            return decode(row)
        current=query(conn,'SELECT * FROM records WHERE owner=:owner AND kind=:kind AND id=:id',**params).first()
        if current and current.body==serialized:
            return decode(current)
        raise HTTPException(409,'Este registro cambió en otro dispositivo. Recarga antes de editarlo.')

@app.delete('/api/records/{kind}/{identifier}')
def delete(kind:str,identifier:str,revision:int,user=Depends(private)):
    with engine.begin() as conn:
        result=query(conn,'DELETE FROM records WHERE owner=:owner AND kind=:kind AND id=:id AND revision=:revision AND kind<>\'exercise\'',
                     kind=kind,id=identifier,revision=revision,owner=user['id'])
        if not result.rowcount:
            raise HTTPException(409,'No se pudo eliminar este registro')
    return {'ok':True}

def image_data(content):
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error',Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(content),formats=('JPEG','PNG','WEBP')) as source:
                image=ImageOps.exif_transpose(source).convert('RGB')
                image.thumbnail((1800,1800))
                full=io.BytesIO()
                image.save(full,'JPEG',quality=87,optimize=True)
                image.thumbnail((480,480))
                thumb=io.BytesIO()
                image.save(thumb,'JPEG',quality=82,optimize=True)
        return full.getvalue(),thumb.getvalue()
    except (OSError,ValueError,Image.DecompressionBombError,Image.DecompressionBombWarning):
        raise HTTPException(422,'Imagen inválida. Usa JPG, PNG o WebP de hasta 20 megapíxeles.')

@app.post('/api/exercise-image')
def exercise_image(file:UploadFile=File(),_=Depends(private)):
    content=file.file.read(10_000_001)
    if len(content)>10_000_000:
        raise HTTPException(413,'El límite es de 10 MB')
    _,thumb=image_data(content)
    return {'image':'data:image/jpeg;base64,'+base64.b64encode(thumb).decode('ascii')}

@app.post('/api/photos')
@photo_transaction
def upload(file:UploadFile=File(), day:str=Form(), category:str=Form(),user=Depends(private)):
    try:
        date.fromisoformat(day)
    except ValueError:
        raise HTTPException(422,'Fecha inválida')
    if category not in ('Frontal','Lateral','Trasera','Personalizada'):
        raise HTTPException(422,'Categoría inválida')
    content=file.file.read(10_000_001)
    if len(content)>10_000_000:
        raise HTTPException(413,'El límite es de 10 MB')
    full,thumb=image_data(content)
    identifier=secrets.token_hex(16)
    with engine.begin() as conn:
        (PHOTO_DIR/f'{identifier}.jpg').write_bytes(full)
        (PHOTO_DIR/f'{identifier}-thumb.jpg').write_bytes(thumb)
        query(conn,'INSERT INTO photos VALUES(:id,:owner,:day,:category)',id=identifier,day=day,category=category,owner=user['id'])
    return dict(id=identifier,date=day,category=category)

@app.get('/api/photos/{identifier}')
def photo(identifier:str,thumb:bool=False,user=Depends(private)):
    with engine.connect() as conn:
        if not query(conn,'SELECT 1 FROM photos WHERE id=:id AND owner=:owner',id=identifier,owner=user['id']).scalar():
            raise HTTPException(404)
    return FileResponse(PHOTO_DIR/f'{identifier}{"-thumb" if thumb else ""}.jpg',media_type='image/jpeg')

@app.delete('/api/photos/{identifier}')
@photo_transaction
def delete_photo(identifier:str,user=Depends(private)):
    with engine.begin() as conn:
        if not query(conn,'DELETE FROM photos WHERE id=:id AND owner=:owner',id=identifier,owner=user['id']).rowcount:
            raise HTTPException(404)
    for suffix in ('.jpg','-thumb.jpg'):
        (PHOTO_DIR/f'{identifier}{suffix}').unlink(missing_ok=True)
    return {'ok':True}

@app.get('/api/storage')
def storage(user=Depends(private)):
    directory=BACKUP_DIR/str(user['id'])
    latest=max(directory.glob('*.zip'),key=lambda p:p.stat().st_mtime,default=None)
    from datetime import UTC, datetime
    with engine.connect() as conn:
        photos=query(conn,'SELECT id FROM photos WHERE owner=:owner',owner=user['id']).scalars().all()
    files=[PHOTO_DIR/f'{identifier}{suffix}' for identifier in photos for suffix in ('.jpg','-thumb.jpg')]
    return {'version':'2.0.0','bytes':sum(p.stat().st_size for p in files if p.exists()),
            'lastBackup':datetime.fromtimestamp(latest.stat().st_mtime, UTC).isoformat() if latest else None}

@app.get('/api/export/{format}')
def export(format:str,user=Depends(private)):
    with engine.connect() as conn:
        data={kind:rows(conn,kind,user['id']) for kind in sorted(KINDS)}
    if format=='json':
        body=json.dumps(data,ensure_ascii=False,indent=2)
        mime='application/json'
    elif format=='csv':
        output=io.StringIO()
        writer=csv.writer(output)
        writer.writerow(['tipo','id','revision','datos'])
        for kind, entries in data.items():
            for row in entries:
                writer.writerow([kind,row['id'],row['revision'],json.dumps(row['data'],ensure_ascii=False)])
        body=output.getvalue()
        mime='text/csv'
    else:
        raise HTTPException(404)
    return Response(body,media_type=mime,headers={'Content-Disposition':f'attachment; filename=forge.{format}'})

@app.post('/api/backup')
@photo_transaction
def backup(user=Depends(private)):
    name=f'forge-{time.strftime("%Y%m%d-%H%M%S")}-{secrets.token_hex(3)}.zip'
    directory=BACKUP_DIR/str(user['id'])
    directory.mkdir(exist_ok=True)
    destination=directory/name
    with tempfile.TemporaryDirectory() as temp:
        snapshot=Path(temp)/'forge.db'
        with closing(sqlite3.connect(DB)) as original, closing(sqlite3.connect(snapshot)) as copy:
            original.backup(copy)
            copy.execute('PRAGMA journal_mode=DELETE')
            copy.execute('PRAGMA secure_delete=ON')
            copy.execute('PRAGMA foreign_keys=ON')
            # Personal backups contain only importable personal records and photo metadata.
            for table in ('sessions','attempts','friendships','blocks','profiles','club_members','clubs','notifications','cheers','social_events','invitations','operations'):
                copy.execute(f'DELETE FROM {table}')
            copy.execute('DELETE FROM users WHERE id<>?',(user['id'],))
            copy.execute("UPDATE users SET username='backup',password='',admin=0")
            photos=copy.execute('SELECT id FROM photos').fetchall()
            copy.commit()
            copy.execute('VACUUM')
        with zipfile.ZipFile(destination.with_suffix('.tmp'),'w',zipfile.ZIP_DEFLATED) as archive:
            archive.write(snapshot,'forge.db')
            for (identifier,) in photos:
                for suffix in ('.jpg','-thumb.jpg'):
                    path=PHOTO_DIR/f'{identifier}{suffix}'
                    archive.write(path,f'photos/{path.name}')
        destination.with_suffix('.tmp').replace(destination)
    return FileResponse(destination,filename=name,media_type='application/zip')

@app.post('/api/restore')
@photo_transaction
def restore(file:UploadFile=File(),user=Depends(private)):
    # Read a validated snapshot and replace application records without replacing the live database.
    try:
        with zipfile.ZipFile(file.file) as archive, tempfile.TemporaryDirectory() as temp:
            names=archive.namelist()
            if len(names)!=len(set(names)) or sum(item.file_size for item in archive.infolist())>100_000_000:
                raise ValueError()
            snapshot=Path(temp)/'forge.db'
            snapshot.write_bytes(archive.read('forge.db'))
            with sqlite3.connect(f'{snapshot.as_uri()}?mode=ro',uri=True) as copy:
                copy.execute('PRAGMA trusted_schema=OFF')
                if copy.execute('PRAGMA integrity_check').fetchone()!=('ok',):
                    raise ValueError()
                owners=copy.execute('SELECT id FROM users LIMIT 2').fetchall()
                if len(owners)!=1:
                    raise ValueError()
                source_owner=owners[0][0]
                documents=[(kind,identifier,normalize(kind,identifier,json.loads(body)),revision) for kind,identifier,body,revision in copy.execute('SELECT kind,id,body,revision FROM records WHERE owner=?',(source_owner,))]
                images=[]
                for identifier,day,category in copy.execute('SELECT id,date,category FROM photos WHERE owner=?',(source_owner,)):
                    if not re.fullmatch('[a-f0-9]{32}',identifier):
                        raise ValueError()
                    images.append((secrets.token_hex(16),date.fromisoformat(day).isoformat(),category,*image_data(archive.read(f'photos/{identifier}.jpg'))))
            with engine.begin() as conn:
                conn.exec_driver_sql('BEGIN IMMEDIATE')
                owner=user['id']
                prior_versions={(row.kind,row.id):row.revision for row in query(conn,'SELECT kind,id,revision FROM records WHERE owner=:owner',owner=owner)}
                previous_ids=query(conn,'SELECT id FROM photos WHERE owner=:owner',owner=owner).scalars().all()
                query(conn,'DELETE FROM records WHERE owner=:owner',owner=owner)
                query(conn,'DELETE FROM photos WHERE owner=:owner',owner=owner)
                query(conn,'DELETE FROM cheers WHERE owner=:owner',owner=owner)
                query(conn,'DELETE FROM operations WHERE owner=:owner',owner=owner)
                for kind,identifier,body,revision in documents:
                    query(conn,'INSERT INTO records(owner,kind,id,body,revision) VALUES(:owner,:kind,:id,:body,:revision)',
                          owner=owner,kind=kind,id=identifier,body=body,revision=max(1,revision,prior_versions.get((kind,identifier),0))+1)
                for identifier,day,category,full,thumb in images:
                    (PHOTO_DIR/f'{identifier}.jpg').write_bytes(full)
                    (PHOTO_DIR/f'{identifier}-thumb.jpg').write_bytes(thumb)
                    query(conn,'INSERT INTO photos VALUES(:id,:owner,:day,:category)',id=identifier,day=day,category=category,owner=user['id'])
            for previous_id in previous_ids:
                for suffix in ('.jpg','-thumb.jpg'):
                    (PHOTO_DIR/f'{previous_id}{suffix}').unlink(missing_ok=True)
    except (KeyError,zipfile.BadZipFile,ValueError,sqlite3.Error,IntegrityError,OverflowError,TypeError):
        raise HTTPException(422,'Copia de seguridad incompatible o dañada')
    return {'ok':True}

@app.api_route('/descargas/FORGE-2.0.zip',methods=['GET','HEAD'])
def source_download():
    location=os.environ.get('FORGE_SOURCE_ARCHIVE')
    if not location or not Path(location).is_file():
        raise HTTPException(404)
    return FileResponse(location,filename='FORGE-2.0.zip',media_type='application/zip')

@app.api_route('/descargas/FORGE-2.1.zip',methods=['GET','HEAD'])
def source_download_21():
    location=os.environ.get('FORGE_SOURCE_21_ARCHIVE')
    if not location or not Path(location).is_file():
        raise HTTPException(404)
    return FileResponse(location,filename='FORGE-2.1.zip',media_type='application/zip')


@app.api_route('/descargas/SUPABASE_SETUP.md',methods=['GET','HEAD'])
def source_setup_guide():
    guide=Path(__file__).resolve().parent.parent/'SUPABASE_SETUP.md'
    if not os.environ.get('FORGE_SOURCE_21_ARCHIVE') or not guide.is_file():
        raise HTTPException(404)
    return FileResponse(guide,filename=guide.name,media_type='text/markdown')


from .community import router as community_router
from .competition import router as competition_router
app.include_router(community_router)
app.include_router(competition_router)

if DIST.is_dir():
    app.mount('/assets',StaticFiles(directory=DIST/'assets'),name='assets')

@app.api_route('/{path:path}',methods=['GET','HEAD'])
def frontend(path:str):
    if path.startswith(('api/','assets/')) or path=='api':
        raise HTTPException(404)
    if ('/' not in path and path.endswith(('.woff2','.png')) and (DIST/path).is_file()) or path in ('gym.jpg','manifest.webmanifest','sw.js','app.svg','app-maskable.svg','forge-sports.svg'):
        return FileResponse(DIST/path)
    return FileResponse(DIST/'index.html',headers={'Cache-Control':'no-cache'})
