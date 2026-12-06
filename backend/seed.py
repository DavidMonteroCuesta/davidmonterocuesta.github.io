import re
import unicodedata
import json
from pathlib import Path

def fold(value):
    return ''.join(c for c in unicodedata.normalize('NFD', value.lower()) if unicodedata.category(c) != 'Mn')

def classify(name, group, subgroup):
    t = fold(name)
    equipment = next((label for key,label in [('smith','Smith'),('mancuerna','Mancuernas'),('polea','Polea'),('barra','Barra'),('maquina','Máquina'),('banda','Banda'),('cinta','Cinta'),('bicicleta','Bicicleta')] if key in t), 'Peso corporal' if any(k in t for k in ('flexion','dominada','fondos','plancha','abdominal')) else 'Otro')
    family = next((label for key,label in [('predicador','Predicador'),('martillo','Martillo'),('inclinado','Press inclinado'),('declinado','Press declinado'),('apertura','Aperturas'),('jalon','Jalón'),('dominada','Dominadas'),('remo','Remo'),('sentadilla','Sentadilla'),('prensa','Prensa'),('peso muerto','Peso muerto'),('zancada','Zancadas'),('hip thrust','Hip thrust'),('curl','Curl'),('extension','Extensión'),('elevacion','Elevación'),('press','Press'),('fondos','Fondos'),('flexion','Flexiones'),('plancha','Plancha'),('crunch','Crunch')] if key in t), group)
    unilateral = any(k in t for k in ('unilateral','alterno','a una','a un','b ligera'))
    mode = ('cardio' if group == 'Cardio' else 'assisted' if 'asistid' in t else 'duration' if 'plancha' in t else 'unilateral' if unilateral else 'dumbbell' if equipment == 'Mancuernas' else 'body' if equipment == 'Peso corporal' else 'total')
    secondary = {'Pecho':['Tríceps','Hombros'],'Espalda':['Bíceps','Antebrazos'],'Hombros':['Trapecios'],'Bíceps':['Antebrazos']}.get(group, [])
    return dict(name=name,group=group,subgroup=subgroup,equipment=equipment,family=family,mode=mode,secondary=secondary,
                side='Unilateral' if unilateral else 'Bilateral',type='Cardio' if group=='Cardio' else 'Fuerza',aliases=[], icon=family, archived=False)

CATALOG = json.loads(Path(__file__).with_name('catalog.json').read_text())
