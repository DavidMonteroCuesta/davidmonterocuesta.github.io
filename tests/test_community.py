import io
import sqlite3
import zipfile
from uuid import uuid4

from PIL import Image

PASSWORD='clave-privada-de-prueba'
HEADERS={'X-Forge-Request':'1'}

def setup(clients):
    admin,friend=clients
    assert admin.post('/api/setup',json=dict(username='Atleta',password=PASSWORD,code='test-setup-only')).status_code==200
    assert friend.post('/api/register',json=dict(username='Rival',password=PASSWORD,code='test-setup-only')).status_code==403
    code=admin.post('/api/invitations',json={'hours':48,'maximum':1}).json()['code']
    assert friend.post('/api/register',json=dict(username='Rival',password=PASSWORD,code=code)).status_code==200
    assert friend.post('/api/register',json=dict(username='Sin acceso',password=PASSWORD,code=code)).status_code==403
    assert friend.post('/api/invitations',json={}).status_code==403
    return admin,friend,friend.get('/api/account').json()['userId']

def save(client,kind,id,data,revision=0,operation=None):
    return client.put(f'/api/records/{kind}/{id}',json=dict(revision=revision,data=data,operation=operation))

def workout(exercise,kg=30,day=1,extra=None):
    return dict(name='Día de gimnasio',started=f'2026-03-{day:02d}T16:00:00Z',ended=f'2026-03-{day:02d}T17:00:00Z',
                bodyWeight=75,notes='private note',exercises=[dict(id='press',exercise=exercise,
                sets=[dict(id='warm',weight=200,reps=10,done=True,type='Calentamiento'),
                      dict(id='normal',weight=kg,reps=8,done=True),*(extra or [])])])

def connect(admin,friend,other):
    assert friend.put('/api/community/me',json={'discoverable':True}).status_code==200
    assert admin.get('/api/community/people?q=Riv').json()[0]['id']==other
    assert admin.post(f'/api/community/friends/{other}',json={'action':'request'}).status_code==200
    assert friend.post('/api/community/friends/1',json={'action':'accept'}).status_code==200

def test_owner_bound_records_photos_and_backup(clients,tmp_path):
    admin,friend,other=setup(clients)
    assert save(admin,'measurement','a',dict(date='2026-01-01',values={'Peso':75})).status_code==200
    assert save(friend,'measurement','a',dict(date='2026-01-01',values={'Peso':81})).status_code==200
    assert save(admin,'measurement','only-admin',dict(date='2026-01-01',values={'Peso':75})).status_code==200
    assert save(friend,'measurement','only-admin',dict(date='2026-01-01',values={'Peso':99}),1).status_code==409
    assert friend.delete('/api/records/measurement/only-admin?revision=1').status_code==409
    assert friend.get('/api/state').json()['measurement'][0]['data']['values']['Peso']==81
    assert len(friend.get('/api/export/json').json()['measurement'])==1
    image=io.BytesIO()
    Image.new('RGB',(16,16)).save(image,'PNG')
    response=admin.post('/api/photos',data=dict(day='2026-03-01',category='Frontal'),
                        files={'file':('sample.png',image.getvalue(),'image/png')})
    identifier=response.json()['id']
    assert friend.get(f'/api/photos/{identifier}?thumb=true').status_code==404
    assert friend.delete(f'/api/photos/{identifier}').status_code==404
    archive=friend.post('/api/backup')
    with zipfile.ZipFile(io.BytesIO(archive.content)) as bundle:
        assert bundle.namelist()==['forge.db']
        db=tmp_path/'snapshot.db'
        db.write_bytes(bundle.read('forge.db'))
        with sqlite3.connect(db) as copy:
            assert copy.execute('SELECT id,password,admin FROM users').fetchall()==[(other,'',0)]
            assert copy.execute('SELECT id FROM records').fetchall()==[('a',)]
            assert copy.execute('SELECT count(*) FROM invitations').fetchone()==(0,)
    assert friend.post('/api/restore',files={'file':('copy.zip',archive.content,'application/zip')}).status_code==200
    assert len(admin.get('/api/state').json()['measurement'])==2
    assert admin.get(f'/api/photos/{identifier}').status_code==200

def test_real_rankings_privacy_and_measurement_conventions(clients):
    admin,friend,other=setup(clients)
    connect(admin,friend,other)
    exercise=admin.get('/api/catalog').json()[0]
    assert exercise['mode']=='dumbbell'
    assert save(admin,'workout','a',workout(exercise,25)).status_code==200
    assert save(friend,'workout','b',workout(exercise,35)).status_code==200
    assert save(friend,'workout','b2',workout(exercise,40,2)).status_code==200
    assert save(friend,'workout','b3',workout(exercise,42,3)).status_code==200
    assert save(friend,'workout','mismatch',workout({**exercise,'mode':'total'},90,4)).status_code==200
    url=f"/api/community/competition?metric=load&exercise={exercise['id']}"
    assert [r['id'] for r in admin.get(url).json()['entries']]==[1]
    settings={'visibility':{'rankings':'friends','statistics':'friends','activity':'friends','workouts':'friends','records':'friends'}}
    assert friend.put('/api/community/me',json=settings).status_code==200
    ranked=admin.get(url).json()['entries']
    assert [(r['id'],r['score']) for r in ranked]==[(other,42),(1,25)]
    compare=admin.get(url+'&compare=true').json()['entries']
    assert [p['value'] for p in compare[0]['points']]==[35,40,42]
    assert compare[0]['progress']==20
    assert len(admin.get('/api/community/feed').json())>0
    assert admin.post(f'/api/community/feed/{other}/b/cheer').json()=={'cheered':True}
    assert friend.get('/api/community/notifications').json()[0]['kind']=='cheer'
    assert friend.put('/api/community/me',json={}).status_code==200
    assert [r['id'] for r in admin.get(url).json()['entries']]==[1]
    assert admin.get(f'/api/community/profile/{other}').status_code==404
    assert admin.post(f'/api/community/feed/{other}/b/cheer').status_code==404

def test_groups_private_and_block_boundaries(clients):
    admin,friend,other=setup(clients)
    connect(admin,friend,other)
    group=admin.post('/api/community/groups',json={'name':'Gimnasio'}).json()['id']
    url=f'/api/community/competition?club={group}'
    assert friend.get(url).status_code==404
    assert admin.post(f'/api/community/groups/{group}/members/{other}').status_code==200
    assert friend.get(url).status_code==404
    assert friend.post(f'/api/community/groups/{group}/accept').status_code==200
    assert friend.get(url).status_code==200
    assert friend.put(f'/api/community/groups/{group}',json={'name':'Otro nombre'}).status_code==404
    assert friend.put('/api/community/me',json={'groups':[group],'visibility':{'statistics':'groups'}}).status_code==200
    assert admin.get(f'/api/community/profile/{other}').status_code==200
    assert admin.post(f'/api/community/friends/{other}',json={'action':'block'}).status_code==200
    assert admin.get(f'/api/community/profile/{other}').status_code==404

def test_operation_replay_and_account_password_scope(clients):
    admin,friend,_=setup(clients)
    identifier=str(uuid4())
    data=dict(date='2026-01-01',values={'Peso':75})
    saved=save(admin,'measurement','a',data,operation=identifier)
    assert saved.status_code==200
    assert save(admin,'measurement','a',data,operation=identifier).json()==saved.json()
    assert save(admin,'measurement','a',{**data,'notes':'cambio'},operation=identifier).status_code==409
    assert save(friend,'measurement','a',data,operation=identifier).status_code==200
    assert friend.post('/api/password',json={'current':PASSWORD,'password':'otra-clave-de-prueba'}).status_code==200
    assert admin.get('/api/state').status_code==200
