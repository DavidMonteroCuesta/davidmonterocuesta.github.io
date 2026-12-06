"""Private profiles, relationships, and invitations."""
import json
import secrets
import time
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError

from .db import engine
from .main import P, digest, private, query, rate_limit, session
from .models import Credentials

router=APIRouter(prefix='/api')
Audience=Literal['private','friends','groups','selected']
AREAS=('workouts','statistics','records','routines','activity','achievements','rankings')

class Profile(BaseModel):
    display: str = Field(default='',max_length=50)
    bio: str = Field(default='',max_length=500)
    avatar: str = Field(default='',max_length=150000,pattern=r'^$|^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$')
    banner: str = Field(default='',max_length=150000,pattern=r'^$|^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$')
    discoverable: bool = False
    visibility: dict[Literal['workouts','statistics','records','routines','activity','achievements','rankings'],Audience] = Field(default_factory=dict)
    groups: list[int] = Field(default_factory=list,max_length=100)
    selected: list[int] = Field(default_factory=list,max_length=100)
    alerts: list[str] | None = Field(default=None,max_length=20)
    relative: bool = False

class Invitation(BaseModel):
    hours: int = Field(default=72,ge=1,le=24*365)
    maximum: int = Field(default=1,ge=1,le=100)

class Club(BaseModel):
    name: str = Field(min_length=1,max_length=70)
    description: str = Field(default='',max_length=300)
    icon: Literal['dumbbell','bolt','trophy','target'] = 'dumbbell'

class Link(BaseModel):
    action: Literal['request','accept','reject','remove','block','unblock']

def fail(status,detail='Recurso no disponible'):
    raise HTTPException(status,detail)

def admin(user=Depends(private)):
    if not user['admin']:
        fail(403,'Solo la administración puede gestionar invitaciones de acceso')
    return user

def profile(conn, owner):
    value=query(conn,'SELECT body FROM profiles WHERE owner=:owner',owner=owner).scalar()
    return json.loads(value) if value else Profile().model_dump()

def blocked(conn,a,b):
    return query(conn,'''SELECT 1 FROM blocks WHERE (owner=:a AND blocked=:b)
                         OR (owner=:b AND blocked=:a)''',a=a,b=b).first() is not None

def friendship(conn,a,b):
    return query(conn,'''SELECT * FROM friendships WHERE (sender=:a AND recipient=:b)
                         OR (sender=:b AND recipient=:a)''',a=a,b=b).first()

def friend_ids(conn,owner):
    return query(conn,'''SELECT CASE WHEN sender=:owner THEN recipient ELSE sender END FROM friendships
                          WHERE accepted=1 AND (sender=:owner OR recipient=:owner)''',owner=owner).scalars().all()

def can_view(conn,viewer,owner,area,prefs=None):
    if viewer==owner:
        return True
    if blocked(conn,viewer,owner):
        return False
    prefs=profile(conn,owner) if prefs is None else prefs
    scope=prefs.get('visibility',{}).get(area)
    if scope=='selected':
        return viewer in prefs.get('selected',[])
    if scope=='friends':
        link=friendship(conn,viewer,owner)
        return bool(link and link.accepted)
    if scope=='groups':
        shared=query(conn,'''SELECT a.club FROM club_members a JOIN club_members b ON a.club=b.club
                             WHERE a.member=:a AND b.member=:b AND a.accepted=1 AND b.accepted=1''',
                     a=viewer,b=owner).scalars()
        return any(club in prefs.get('groups',[]) for club in shared)
    return False

def member(conn,club,owner):
    return query(conn,'SELECT accepted FROM club_members WHERE club=:club AND member=:owner',
                 club=club,owner=owner).scalar()==1

def identity(conn,owner,details=False):
    row=query(conn,'SELECT username,joined FROM users WHERE id=:owner',owner=owner).first()
    if not row:
        fail(404)
    prefs=profile(conn,owner)
    result=dict(id=owner,username=row.username,display=prefs.get('display') or row.username,avatar=prefs.get('avatar',''))
    if details:
        result.update(joined=row.joined,bio=prefs.get('bio',''),banner=prefs.get('banner',''))
    return result

def alert(conn,owner,actor,kind,message):
    enabled=profile(conn,owner).get('alerts')
    if enabled is None or kind in enabled:
        query(conn,'INSERT INTO notifications(owner,actor,kind,message) VALUES(:owner,:actor,:kind,:message)',
              owner=owner,actor=actor,kind=kind,message=message)

@router.post('/register')
def register(body:Credentials,request:Request,response:Response):
    rate_limit(request)
    name=body.username.strip()
    if len(body.password)<12 or not name:
        fail(422,'Introduce un usuario y una contraseña de al menos 12 caracteres')
    token=digest(body.code.strip())
    now=int(time.time())
    hashed=P.hash(body.password)
    try:
        with engine.begin() as conn:
            conn.exec_driver_sql('BEGIN IMMEDIATE')
            invitation=query(conn,'''UPDATE invitations SET uses=uses+1 WHERE token=:token
              AND revoked=0 AND expires>:now AND uses<maximum RETURNING token''',token=token,now=now).first()
            if not invitation:
                fail(403,'La invitación no es válida o ya caducó')
            owner=query(conn,'INSERT INTO users(username,password) VALUES(:name,:password) RETURNING id',
                        name=name,password=hashed).scalar_one()
            session(conn,response,owner)
    except IntegrityError:
        fail(409,'Ese usuario ya existe')
    return {'user':name}

@router.get('/invitations')
def invitations(_=Depends(admin)):
    with engine.connect() as conn:
        return [dict(row) for row in query(conn,'SELECT * FROM invitations ORDER BY created DESC').mappings()]

@router.post('/invitations',status_code=201)
def invite(body:Invitation,_=Depends(admin)):
    code=secrets.token_urlsafe(24)
    now=int(time.time())
    with engine.begin() as conn:
        query(conn,'INSERT INTO invitations(token,created,expires,maximum) VALUES(:token,:now,:expires,:maximum)',
              token=digest(code),now=now,expires=now+3600*body.hours,maximum=body.maximum)
    return {'code':code}

@router.delete('/invitations/{token}')
def revoke(token:str,_=Depends(admin)):
    with engine.begin() as conn:
        if not query(conn,'UPDATE invitations SET revoked=1 WHERE token=:token',token=token).rowcount:
            fail(404)
    return {'ok':True}

@router.get('/community/me')
def my_profile(user=Depends(private)):
    with engine.connect() as conn:
        return {'identity':identity(conn,user['id'],True),'settings':profile(conn,user['id']),'admin':bool(user['admin'])}

@router.put('/community/me')
def edit_profile(body:Profile,user=Depends(private)):
    with engine.begin() as conn:
        query(conn,'''INSERT INTO profiles(owner,body) VALUES(:owner,:body)
                      ON CONFLICT(owner) DO UPDATE SET body=excluded.body''',
              owner=user['id'],body=body.model_dump_json())
    return {'ok':True}

@router.get('/community/people')
def people(q:str='',user=Depends(private)):
    own=user['id']
    phrase=q.strip()
    if not phrase or len(phrase)>80:
        return []
    with engine.connect() as conn:
        entries=query(conn,'''SELECT u.id FROM users u JOIN profiles p ON p.owner=u.id WHERE u.id<>:owner
          AND json_extract(p.body,'$.discoverable')=1
          AND (instr(lower(u.username),lower(:phrase)) OR instr(lower(json_extract(p.body,'$.display')),lower(:phrase)))
          AND NOT EXISTS (SELECT 1 FROM blocks WHERE (owner=u.id AND blocked=:owner) OR (owner=:owner AND blocked=u.id))
          ORDER BY u.username LIMIT 30''',owner=own,phrase=phrase).scalars().all()
        return [identity(conn,other) for other in entries]

@router.get('/community/friends')
def friends(user=Depends(private)):
    own=user['id']
    with engine.connect() as conn:
        links=query(conn,'SELECT * FROM friendships WHERE sender=:own OR recipient=:own',own=own).all()
        hidden=query(conn,'SELECT blocked FROM blocks WHERE owner=:own',own=own).scalars().all()
        result=[]
        for link in links:
            other=link.recipient if link.sender==own else link.sender
            relation='friend' if link.accepted else 'sent' if link.sender==own else 'received'
            result.append({**identity(conn,other),'relation':relation})
        return result+[{'id':other,'relation':'blocked','display':f'Usuario #{other}'} for other in hidden]

@router.post('/community/friends/{other}')
def change_friend(other:int,body:Link,user=Depends(private)):
    own=user['id']
    if own==other:
        fail(422)
    with engine.begin() as conn:
        conn.exec_driver_sql('BEGIN IMMEDIATE')
        if not query(conn,'SELECT 1 FROM users WHERE id=:other',other=other).scalar():
            fail(404)
        link=friendship(conn,own,other)
        action=body.action
        params=dict(own=own,other=other)
        if action=='unblock':
            query(conn,'DELETE FROM blocks WHERE owner=:own AND blocked=:other',**params)
        elif action=='block':
            query(conn,'INSERT OR IGNORE INTO blocks VALUES(:own,:other)',**params)
            query(conn,'''DELETE FROM friendships WHERE (sender=:own AND recipient=:other)
                          OR (sender=:other AND recipient=:own)''',**params)
            query(conn,'''DELETE FROM notifications WHERE (owner=:own AND actor=:other)
                          OR (owner=:other AND actor=:own)''',**params)
        elif blocked(conn,own,other):
            fail(404)
        elif action=='request':
            if link or not profile(conn,other).get('discoverable'):
                fail(409,'No se puede enviar esta solicitud')
            query(conn,'INSERT INTO friendships(sender,recipient) VALUES(:own,:other)',**params)
            alert(conn,other,own,'friend','Tienes una solicitud de amistad')
        elif not link:
            fail(404)
        elif action=='accept':
            if link.recipient!=own or link.accepted:
                fail(409,'No hay una solicitud para aceptar')
            query(conn,'UPDATE friendships SET accepted=1 WHERE sender=:other AND recipient=:own',**params)
            alert(conn,other,own,'friend','Han aceptado tu solicitud de amistad')
        else:
            query(conn,'DELETE FROM friendships WHERE sender=:sender AND recipient=:recipient',
                  sender=link.sender,recipient=link.recipient)
    return {'ok':True}

@router.get('/community/notifications')
def notifications(user=Depends(private)):
    with engine.connect() as conn:
        return [dict(row) for row in query(conn,'''SELECT n.id,n.kind,n.message,n.seen,n.created,u.username AS actor
          FROM notifications n LEFT JOIN users u ON n.actor=u.id WHERE n.owner=:owner
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.owner=n.owner AND b.blocked=n.actor)
          OR (b.blocked=n.owner AND b.owner=n.actor))
          ORDER BY n.id DESC LIMIT 50''',owner=user['id']).mappings()]

@router.post('/community/notifications/read')
def read_notifications(user=Depends(private)):
    with engine.begin() as conn:
        query(conn,'UPDATE notifications SET seen=1 WHERE owner=:owner',owner=user['id'])
    return {'ok':True}

@router.get('/community/groups')
def groups(user=Depends(private)):
    with engine.connect() as conn:
        result=[]
        for entry in query(conn,'''SELECT c.*,m.accepted FROM clubs c JOIN club_members m ON c.id=m.club
            WHERE m.member=:owner ORDER BY c.id DESC''',owner=user['id']).mappings():
            if blocked(conn,user['id'],entry['owner']):
                continue
            members=[]
            if entry['accepted']:
                for row in query(conn,'SELECT member,accepted FROM club_members WHERE club=:club',club=entry['id']):
                    if (row.accepted or entry['owner']==user['id']) and not blocked(conn,user['id'],row.member):
                        members.append({**identity(conn,row.member),'accepted':bool(row.accepted)})
            result.append({**entry,'members':members})
        return result

@router.post('/community/groups',status_code=201)
def create_group(body:Club,user=Depends(private)):
    if not body.name.strip():
        fail(422,'Introduce el nombre del grupo')
    with engine.begin() as conn:
        identifier=query(conn,'''INSERT INTO clubs(owner,name,description,icon)
            VALUES(:owner,:name,:description,:icon) RETURNING id''',
            owner=user['id'],name=body.name.strip(),description=body.description,icon=body.icon).scalar_one()
        query(conn,'INSERT INTO club_members VALUES(:club,:owner,1)',club=identifier,owner=user['id'])
    return {'id':identifier}

@router.put('/community/groups/{club}')
def edit_group(club:int,body:Club,user=Depends(private)):
    if not body.name.strip():
        fail(422,'Introduce el nombre del grupo')
    with engine.begin() as conn:
        if not query(conn,'UPDATE clubs SET name=:name,description=:description,icon=:icon WHERE id=:club AND owner=:owner',
                     name=body.name.strip(),description=body.description,icon=body.icon,club=club,owner=user['id']).rowcount:
            fail(404)
    return {'ok':True}

@router.post('/community/groups/{club}/members/{other}')
def invite_member(club:int,other:int,user=Depends(private)):
    with engine.begin() as conn:
        conn.exec_driver_sql('BEGIN IMMEDIATE')
        if not query(conn,'SELECT 1 FROM clubs WHERE id=:club AND owner=:owner',club=club,owner=user['id']).scalar():
            fail(404)
        link=friendship(conn,user['id'],other)
        if blocked(conn,user['id'],other) or not link or not link.accepted:
            fail(403,'Solo puedes invitar a amigos')
        if query(conn,'INSERT OR IGNORE INTO club_members VALUES(:club,:other,0)',club=club,other=other).rowcount:
            alert(conn,other,user['id'],'group','Te han invitado a un grupo privado')
    return {'ok':True}

@router.post('/community/groups/{club}/accept')
def accept_group(club:int,user=Depends(private)):
    with engine.begin() as conn:
        conn.exec_driver_sql('BEGIN IMMEDIATE')
        owner=query(conn,'SELECT owner FROM clubs WHERE id=:club',club=club).scalar()
        if not owner or blocked(conn,user['id'],owner):
            fail(404)
        if not query(conn,'UPDATE club_members SET accepted=1 WHERE club=:club AND member=:owner',
                     club=club,owner=user['id']).rowcount:
            fail(404)
        query(conn,'INSERT OR IGNORE INTO social_events(owner,event) VALUES(:owner,:event)',
              owner=user['id'],event=f'group:{club}')
    return {'ok':True}

@router.delete('/community/groups/{club}/members/{other}')
def remove_member(club:int,other:int,user=Depends(private)):
    with engine.begin() as conn:
        owner=query(conn,'SELECT owner FROM clubs WHERE id=:club',club=club).scalar()
        if owner is None or (user['id'] not in (owner,other)) or owner==other:
            fail(404)
        query(conn,'DELETE FROM club_members WHERE club=:club AND member=:other',club=club,other=other)
    return {'ok':True}

@router.delete('/community/groups/{club}')
def delete_group(club:int,user=Depends(private)):
    with engine.begin() as conn:
        if not query(conn,'DELETE FROM clubs WHERE id=:club AND owner=:owner',club=club,owner=user['id']).rowcount:
            fail(404)
    return {'ok':True}
