"""Comparable, consent-filtered sporting results derived from completed workouts."""
from datetime import date, datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from .analytics import analyze
from .community import alert, blocked, can_view, fail, friend_ids, identity, member, profile
from .db import engine
from .main import private, query, rows
from .seed import CATALOG

router=APIRouter(prefix='/api/community')
catalog={exercise['id']:exercise for exercise in CATALOG}
load_metrics={'load','rm','atReps','relative','delta','percent','volume'}
exercise_metrics=load_metrics|{'reps','frequency','distance','pace','cardio'}
metrics=Literal['load','rm','atReps','relative','delta','percent','volume','reps','frequency','sessions',
                'days','weeks','sets','duration','distance','pace','cardio','records']
difficult_modes={'unilateral','smith','weighted','assisted','duration','loaded_duration'}
machines={'Máquina','Polea','Smith','Prensa','Asistida'}

def training(conn, owner):
    return rows(conn,'workout',owner)

def result(conn, owner):
    return analyze(training(conn,owner),False,'Europe/Madrid','Epley')

def lifetime(result):
    sessions=[s for s in result['sessions'] if s['sets']]
    dates={s['date'] for s in sessions if s['duration']>=60}
    # Reward at most one qualifying workout per day, with a bounded lifetime record bonus.
    xp=len(dates)*40+min(len(result['records']),100)*5
    level=1+xp//200
    ranks=['BRONZE','IRON','SILVER','GOLD','PLATINUM','DIAMOND','TITAN','FORGE LEGEND']
    badges=[(f'workouts-{n}',f'{n} entrenamiento'+('s' if n!=1 else '')) for n in (1,10,50,100,250) if len(sessions)>=n]
    badges += [(f'records-{n}',f'{n} récord'+('s' if n!=1 else '')) for n in (1,10) if len(result['records'])>=n]
    for threshold in (10,25):
        if any(len(pts)>=3 and pts[0]['load']>0 and pts[-1]['mode']==pts[0]['mode']
               and pts[-1]['load']/pts[0]['load'] >= 1+threshold/100 for pts in result['exercises'].values()):
            badges.append((f'gain-{threshold}',f'Mejora del {threshold} %'))
    return {'level':level,'xp':xp,'rank':ranks[min((level-1)//4,7)],
            'workouts':len(sessions),'records':len(result['records']),
            'badges':[dict(id=key,label=label) for key,label in badges]}

@router.get('/profile/{other}')
def athlete(other:int,user=Depends(private)):
    own=user['id']
    with engine.begin() as conn:
        prefs=profile(conn,other)
        if own!=other and (blocked(conn,own,other) or not any(can_view(conn,own,other,area,prefs)
                for area in ('activity','achievements','rankings','statistics','records','routines','workouts'))):
            fail(404)
        public=identity(conn,other,True)
        summary=lifetime(result(conn,other))
        if own==other:
            for badge in summary['badges']:
                if query(conn,'INSERT OR IGNORE INTO social_events(owner,event) VALUES(:owner,:event)',
                         owner=other,event='achievement:'+badge['id']).rowcount:
                    alert(conn,other,None,'achievement','Logro desbloqueado · '+badge['label'])
        output={**public,'sharing':{area:can_view(conn,own,other,area,prefs)
                 for area in ('workouts','statistics','records','routines','achievements','activity','rankings')}}
        if output['sharing']['statistics']:
            output['workouts']=summary['workouts']
            output['favorites']=[row['id'] for row in rows(conn,'favorite',other) if row['id'] in catalog]
        if output['sharing']['records']:
            output['records']=summary['records']
        if output['sharing']['achievements']:
            output.update({k:summary[k] for k in ('level','xp','rank','badges')})
        if output['sharing']['routines']:
            output['routines']=[{'name':row['data']['name'],'exercises':len(row['data']['exercises'])}
                                for row in rows(conn,'routine',other) if not row['data'].get('archived')]
        return output

def safe_exercise(current, base, equipment):
    if current['id']!=base['id'] and current.get('sharedExercise')!=base['id']:
        return False
    if current.get('mode')!=base.get('mode') or current.get('side','Bilateral')!=base.get('side','Bilateral'):
        return False
    label=current.get('sharedEquipment','').strip().casefold()
    if base.get('equipment') in machines or base.get('mode')=='smith':
        if not equipment or label!=equipment.casefold():
            return False
    elif current.get('equipment')!=base.get('equipment'):
        return False
    return True

def comparable(workouts,base,equipment):
    output=[]
    for row in workouts:
        entries=[]
        for entry in row['data']['exercises']:
            ex=entry['exercise']
            if not safe_exercise(ex,base,equipment):
                continue
            if ex.get('mode') in ('unilateral','assisted','weighted'):
                continue
            if ex.get('mode')=='smith' and ex.get('smith') not in ('effective','total',None):
                continue
            entries.append({**entry,'exercise':{**ex,'id':base['id']}})
        if entries:
            output.append({**row,'data':{**row['data'],'exercises':entries}})
    return output

def in_dates(points,start,end):
    return [p for p in points if (start is None or p['date']>=start.isoformat())
            and (end is None or p['date']<=end.isoformat())]

def competitors(conn,owner,club,selected):
    if club:
        if not member(conn,club,owner):
            fail(404)
        people=query(conn,'SELECT member FROM club_members WHERE club=:club AND accepted=1',club=club).scalars().all()
    else:
        people=[owner,*friend_ids(conn,owner)]
    return [person for person in people if (not selected or person in selected) and not blocked(conn,owner,person)]

def values_for(rows,exercise,metric,reps):
    out=[]
    for row in rows:
        if metric=='atReps':
            value=row['atReps'].get(str(reps),0)
        elif metric=='pace':
            value=3600*row['distance']/row['duration'] if row['duration'] else 0
        elif metric=='cardio' and exercise:
            value=row['duration']
        elif metric in ('relative','delta','percent'):
            value=row['load']
        elif metric in ('frequency',):
            value=1
        else:
            value=row.get(metric,0)
        if value>0:
            out.append({'date':row['date'],'value':round(value,3),'reps':row['reps'] if exercise else None})
    return out

@router.get('/competition')
def competition(metric:metrics='sessions',exercise:str='', equipment:Annotated[str,Query(max_length=80)]='',
                club:int|None=None,start:date|None=None,end:date|None=None,
                reps:Annotated[int,Query(ge=1,le=100)]=5,muscle:Annotated[str,Query(max_length=40)]='',
                compare:bool=False, selected:Annotated[list[int]|None,Query(max_length=20)]=None,user=Depends(private)):
    if start and end and start>end:
        fail(422,'La fecha inicial debe preceder a la final')
    base=catalog.get(exercise)
    if metric in exercise_metrics and not base:
        fail(422,'Elige un ejercicio del catálogo')
    if metric in load_metrics and base and base.get('mode') in difficult_modes-{'smith'}:
        return {'entries':[],'reason':'Esta modalidad requiere una comparación especializada'}
    if base and (base.get('equipment') in machines or base.get('mode')=='smith') and not equipment.strip():
        return {'entries':[],'reason':'Indica el identificador de máquina acordado por los participantes'}
    if metric in ('pace','distance','cardio') and base and base.get('mode')!='cardio':
        return {'entries':[],'reason':'Selecciona una actividad de cardio equivalente'}
    own=user['id']
    output=[]
    with engine.connect() as conn:
        for person in competitors(conn,own,club,selected):
            prefs=profile(conn,person)
            if not can_view(conn,own,person,'statistics' if compare else 'rankings',prefs):
                continue
            if metric=='relative' and not prefs.get('relative'):
                continue
            work=training(conn,person)
            target=analyze(comparable(work,base,equipment.strip()) if base else work,False,'Europe/Madrid','Epley')
            points=in_dates(target['exercises'].get(exercise,[]) if base else target['sessions'],start,end)
            if muscle and not base:
                points=[entry for entry in points if entry['muscles'].get(muscle)]
                if metric=='sets':
                    points=[{**entry,'sets':entry['muscles'][muscle]} for entry in points]
            if not base:
                points=[p for p in points if p['sets']]
            if metric in ('sessions','days','weeks','records'):
                dates={p['date'] for p in points}
                if metric=='records':
                    if not can_view(conn,own,person,'records',prefs):
                        continue
                    values=[{'date':p['date'],'value':1} for p in in_dates(target['records'],start,end)
                            if p['date'] in dates]
                elif metric=='weeks':
                    week={d:0 for d in dates}
                    for p in points:
                        day=date.fromisoformat(p['date'])
                        monday=(day-timedelta(days=day.weekday())).isoformat()
                        week[monday]=week.get(monday,0)+1
                    settings=rows(conn,'settings',person)
                    goal=settings[0]['data'].get('weekly',4) if settings else 4
                    values=[{'date':day,'value':1} for day,count in sorted(week.items()) if count>=goal]
                elif metric=='days':
                    values=[{'date':day,'value':1} for day in sorted(dates)]
                else:
                    values=[{'date':p['date'],'value':1} for p in points]
            else:
                values=values_for(points,base,metric,reps)
            if not values:
                continue
            if metric=='relative':
                by_date={p['id']:p['data'].get('bodyWeight') for p in work}
                values=[{**value,'value':round(value['value']/by_date[point['id']],1)}
                        for point in points for value in values_for([point],base,metric,reps)
                        if by_date.get(point['id'],0)]
                if not values:
                    continue
            first=values[0]['value']
            last=values[-1]['value']
            best=max(values,key=lambda v:v['value'])
            enough=len({v['date'] for v in values})>=3
            percent=round((last/first-1)*100,2) if enough and first else None
            if metric in ('delta','percent') and not enough:
                continue
            sums={'sessions','days','weeks','records','frequency','sets','cardio','duration','distance','volume'}
            score=(last-first if metric=='delta' else percent if metric=='percent' else
                   sum(v['value'] for v in values) if metric in sums else best['value'])
            output.append(dict(**identity(conn,person),score=round(score,3),best=best['value'],date=best['date'],
                               latest=last,progress=percent,sessions=len({p['id'] for p in points}),
                               bestReps=best.get('reps'),points=values if compare else []))
    output.sort(key=lambda row:(-row['score'],row['date'],row['id']))
    for index,row in enumerate(output):
        row['position']=output[index-1]['position'] if index and output[index-1]['score']==row['score'] else index+1
    return {'entries':output,'reason':''}

@router.get('/feed')
def feed(club:int|None=None,user=Depends(private)):
    own=user['id']
    events=[]
    with engine.connect() as conn:
        for person in competitors(conn,own,club,None):
            prefs=profile(conn,person)
            if not can_view(conn,own,person,'activity',prefs):
                continue
            athlete=identity(conn,person)
            data=result(conn,person)
            events.extend(dict(**athlete,kind='workout',workout=s['id'],date=s['date'],text='Completó un entrenamiento',
                          detail=f"{s['sets']} series de trabajo",cheered=bool(query(conn,'''SELECT 1 FROM cheers
                          WHERE fan=:fan AND owner=:owner AND workout=:workout''',
                          fan=own,owner=person,workout=s['id']).scalar()))
                          for s in data['sessions'][-10:] if s['sets'] and can_view(conn,own,person,'workouts',prefs))
            if can_view(conn,own,person,'records',prefs):
                events.extend(dict(**athlete,kind='record',date=r['date'],text='Consiguió un récord personal',detail=r['name']+' · '+r['type'])
                              for r in data['records'][:5])
            for joined in query(conn,"""SELECT c.id,c.name,s.created FROM social_events s JOIN clubs c
                                ON s.event='group:'||c.id JOIN club_members m ON m.club=c.id AND m.member=s.owner
                                WHERE s.owner=:owner AND m.accepted=1 ORDER BY s.created DESC LIMIT 10""",owner=person):
                if (club is None or joined.id==club) and member(conn,joined.id,own):
                    events.append(dict(**athlete,kind='group',date=joined.created[:10],text='Se incorporó a un grupo',detail=joined.name))
            if can_view(conn,own,person,'achievements',prefs):
                labels={badge['id']:badge['label'] for badge in lifetime(data)['badges']}
                events.extend(dict(**athlete,kind='achievement',date=r.created[:10],text='Desbloqueó un logro',
                                   detail=labels[r.event.split(':',1)[1]])
                              for r in query(conn,'''SELECT event,created FROM social_events WHERE owner=:owner
                                         AND event LIKE 'achievement:%' ORDER BY created DESC LIMIT 10''',owner=person)
                              if r.event.split(':',1)[1] in labels)
    return sorted(events,key=lambda event:event['date'],reverse=True)[:50]

@router.post('/feed/{other}/{workout}/cheer')
def cheer(other:int,workout:str,user=Depends(private)):
    own=user['id']
    with engine.begin() as conn:
        conn.exec_driver_sql('BEGIN IMMEDIATE')
        if own==other or not all(can_view(conn,own,other,area) for area in ('activity','workouts')):
            fail(404)
        if not query(conn,'''SELECT 1 FROM records WHERE owner=:other AND kind='workout' AND id=:workout
                          AND json_extract(body,'$.ended') IS NOT NULL''',other=other,workout=workout).scalar():
            fail(404)
        params=dict(own=own,other=other,workout=workout)
        if query(conn,'INSERT OR IGNORE INTO cheers VALUES(:own,:other,:workout)',**params).rowcount:
            alert(conn,other,own,'cheer','Han felicitado uno de tus entrenamientos')
            return {'cheered':True}
        query(conn,'DELETE FROM cheers WHERE fan=:own AND owner=:other AND workout=:workout',**params)
        return {'cheered':False}
