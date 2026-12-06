import io
import zipfile

from PIL import Image
from fastapi.testclient import TestClient

from backend.db import DB, engine, migrate
from backend.main import app

def save(client,kind,identifier,data,revision=0):
    return client.put(f'/api/records/{kind}/{identifier}',json={'revision':revision,'data':data})

def test_initialization_and_catalog_restart(clients):
    client,_=clients
    assert DB.is_file()
    first=client.get('/api/catalog').json()
    assert len(first)==len({ex['id'] for ex in first})==186
    with TestClient(app) as restart:
        assert restart.get('/api/catalog').json()==first
        assert restart.get('/api/health').json()=={'status':'ok'}
    with engine.connect() as conn:
        assert conn.exec_driver_sql('PRAGMA foreign_keys').scalar()==1
        assert conn.exec_driver_sql('PRAGMA user_version').scalar()>=2

def test_privacy_setup_password_and_csrf(clients):
    client,_=clients
    assert client.get('/api/state').status_code==401
    assert client.get('/api/photos/unknown').status_code==401
    assert client.get('/api/export/json').status_code==401
    assert client.post('/api/backup').status_code==401
    assert client.post('/api/setup',json=dict(username='Atleta',password='clave-suficientemente-larga',code='wrong')).status_code==403
    response=client.post('/api/setup',json=dict(username='Atleta',password='clave-suficientemente-larga',code='test-setup-only'))
    assert response.status_code==200 and 'HttpOnly' in response.headers['Set-Cookie'] and 'SameSite=strict' in response.headers['Set-Cookie']
    assert client.post('/api/setup',json=dict(username='Otra',password='clave-suficientemente-larga',code='test-setup-only')).status_code==409
    assert client.post('/api/logout',headers={'X-Forge-Request':'cross-origin'}).status_code==403
    assert client.post('/api/password',json=dict(current='clave-suficientemente-larga',password='otra-clave-suficientemente-larga')).status_code==200
    assert client.post('/api/logout').status_code==200
    assert client.get('/api/state').status_code==401
    assert client.post('/api/login',json=dict(username='Atleta',password='otra-clave-suficientemente-larga')).status_code==200

def test_workout_snapshots_concurrency_and_historical_edit(authenticated):
    client,other=authenticated
    base=dict(id='press',name='Press en banco',group='Pecho',mode='dumbbell',icon='Press inclinado',secondary=['Tríceps'])
    assert save(client,'exercise','press',base).status_code==200
    assert save(client,'routine','push',dict(name='Empuje',exercises=[dict(exerciseId='press')])).status_code==200
    work=dict(name='Empuje',started='2026-11-08T19:00:00Z',exercises=[dict(id='first',exercise=base,sets=[dict(id='set-a',weight=30,reps=10,done=True)])])
    assert save(client,'workout','a',work).status_code==200
    assert save(other,'workout','b',work).status_code==409
    ended={**work,'ended':'2026-11-08T20:00:00Z'}
    assert save(client,'workout','a',ended,1).status_code==200
    assert save(other,'workout','a',{**ended,'name':'Cambio simultáneo'},1).status_code==409
    assert save(other,'workout','a',ended,1).json()['revision']==2
    assert save(client,'exercise','press',{**base,'mode':'total','archived':True,'icon':'Press'},1).status_code==200
    state=other.get('/api/state').json()
    assert state['analytics']['sessions'][0]['volume']==600
    assert state['analytics']['sessions'][0]['indirect']=={'Tríceps':1}
    work['exercises'][0]['sets'][0]['weight']=32.5
    assert save(other,'workout','a',{**work,'ended':ended['ended']},2).status_code==200
    assert client.get('/api/state').json()['analytics']['sessions'][0]['volume']==650
    with TestClient(app,cookies=client.cookies) as after_restart:
        assert after_restart.get('/api/state').json()['workout'][0]['revision']==3

def test_measure_export_private_photos_backup_and_restore(authenticated):
    client,other=authenticated
    assert save(client,'measurement','a',dict(date='2026-11-08',values={'Peso':75})).status_code==200
    image=io.BytesIO()
    Image.new('RGB',(800,600),'#b9f45d').save(image,'PNG')
    response=client.post('/api/photos',data={'day':'2026-11-08','category':'Frontal'},files={'file':('photo.png',image.getvalue(),'image/png')})
    assert response.status_code==200
    photo=response.json()['id']
    assert client.get(f'/api/photos/{photo}?thumb=true').headers['Cache-Control']=='private, no-store'
    assert other.get(f'/api/photos/{photo}').content[:2]==b'\xff\xd8'
    assert client.get('/api/export/json').json()['measurement'][0]['data']['values']['Peso']==75
    assert 'measurement,a,1' in client.get('/api/export/csv').text
    response=client.post('/api/backup')
    assert response.status_code==200
    archive=response.content
    assert set(zipfile.ZipFile(io.BytesIO(archive)).namelist())=={'forge.db',f'photos/{photo}.jpg',f'photos/{photo}-thumb.jpg'}
    assert client.delete('/api/records/measurement/a?revision=1').status_code==200
    assert client.delete(f'/api/photos/{photo}').status_code==200
    assert client.post('/api/restore',files={'file':('bad.zip',b'wrong','application/zip')}).status_code==422
    assert client.post('/api/restore',files={'file':('snapshot.zip',archive,'application/zip')}).status_code==200
    restored=other.get('/api/state').json()
    assert len(restored['photos'])==len(restored['measurement'])==1
    assert other.get('/api/photos/'+restored['photos'][0]['id']).status_code==200

def test_migration_preserves_legacy_account_and_data(tmp_path):
    from sqlalchemy import create_engine
    from backend.db import MIGRATIONS
    legacy=create_engine(f'sqlite:///{tmp_path / "legacy.db"}')
    with legacy.begin() as conn:
        for version in MIGRATIONS[:3]:
            for statement in version:
                conn.exec_driver_sql(statement)
        conn.exec_driver_sql("INSERT INTO users VALUES(1,'Original','legacy-password-hash')")
        conn.exec_driver_sql("INSERT INTO sessions VALUES('legacy-session',1,9999999999)")
        conn.exec_driver_sql("INSERT INTO records(owner,kind,id,body) VALUES(1,'measurement','m','{}')")
        conn.exec_driver_sql("INSERT INTO photos VALUES('legacy-photo',1,'2026-03-01','Frontal')")
        conn.exec_driver_sql('PRAGMA user_version=3')
    migrate(legacy)
    migrate(legacy)
    with legacy.connect() as conn:
        assert conn.exec_driver_sql('SELECT id,username,password,admin FROM users').one()==(1,'Original','legacy-password-hash',1)
        assert conn.exec_driver_sql('SELECT user_id FROM sessions').scalar()==1
        assert conn.exec_driver_sql('SELECT owner FROM records').scalar()==1
        assert conn.exec_driver_sql('SELECT owner FROM photos').scalar()==1
        assert not conn.exec_driver_sql('PRAGMA foreign_key_check').all()
        assert conn.exec_driver_sql('SELECT count(*) FROM exercise_catalog').scalar()==186
    legacy.dispose()

def test_login_rate_limit(clients):
    client,_=clients
    creds=dict(username='missing',password='wrong')
    for _ in range(12):
        assert client.post('/api/login',json=creds).status_code==401
    assert client.post('/api/login',json=creds).status_code==429
