from backend.analytics import analyze, volume

def test_volume_by_measurement_convention():
    assert volume(dict(weight=30,reps=10),dict(mode='dumbbell'))==600
    assert volume(dict(weight=15,reps=10,side='Ambos',rightWeight=15,rightReps=12),dict(mode='unilateral'))==330
    assert volume(dict(weight=15,reps=12,side='Derecho'),dict(mode='unilateral'))==180
    assert volume(dict(weight=20,reps=10),dict(mode='smith',smith='discs',barWeight=10))==300
    assert volume(dict(weight=20,reps=10),dict(mode='assisted'))==0
    assert volume(dict(weight=10,reps=10),dict(mode='weighted'))==100

def test_assistance_is_compared_at_same_repetition_count():
    def row(identifier,day,weight,reps,kind='Normal'):
        return dict(id=identifier,data=dict(started=f'2026-03-{day}T08:00:00Z',ended=f'2026-03-{day}T09:00:00Z',name='Pull',
            exercises=[dict(exercise=dict(id='ex',name='Fondos asistidos',group='Pecho',mode='assisted'),
            sets=[dict(done=True,reps=reps,weight=weight,type=kind)])]))
    data=[row('a','01',35,10),row('b','02',40,10),row('c','03',25,10),row('d','04',12,10,'Calentamiento')]
    results=analyze(data)
    marks=[r for r in results['records'] if r['type'].startswith('Menor')]
    assert [(r['workout'],r['value']) for r in marks]==[('c',25),('a',35)]
    assert results['sessions'][-1]['sets']==0
    assert analyze(data,True)['sessions'][-1]['sets']==1

def test_repeated_exercise_entries_share_one_workout_point():
    exercise=dict(id='press',name='Press',group='Pecho',mode='dumbbell')
    entry=dict(exercise=exercise,sets=[dict(done=True,reps=10,weight=30)])
    workout=dict(id='one',data=dict(name='Empuje',started='2026-03-01T08:00:00Z',
                 ended='2026-03-01T09:00:00Z',exercises=[entry,entry]))
    analysis=analyze([workout])
    assert len(analysis['exercises']['press'])==1
    assert analysis['exercises']['press'][0]['volume']==1200
    assert [r['value'] for r in analysis['records'] if r['type']=='Volumen']==[1200]
