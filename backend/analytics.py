from collections import defaultdict
from datetime import datetime
from zoneinfo import ZoneInfo

def volume(series, exercise):
    mode = exercise.get('mode', 'total')
    if mode in ('assisted', 'body', 'cardio', 'duration'):
        return 0
    weight = series.get('weight') or 0
    if mode == 'smith' and exercise.get('smith') == 'discs':
        weight += exercise.get('barWeight') or 0
    reps = series.get('reps') or 0
    if mode == 'unilateral':
        if series.get('side') == 'Ambos':
            right_weight = series.get('rightWeight')
            right_reps = series.get('rightReps')
            return weight * reps + (weight if right_weight is None else right_weight) * (reps if right_reps is None else right_reps)
        return weight * reps
    return weight * reps * (2 if mode == 'dumbbell' else 1)

def load_value(series, exercise):
    weight = series.get('weight') or 0
    if exercise.get('mode') == 'smith' and exercise.get('smith') == 'discs':
        return weight + (exercise.get('barWeight') or 0)
    return weight

def analyze(workouts, warmups=False, zone='Europe/Madrid', formula='Epley'):
    result, records, best = [], [], {}
    progress = defaultdict(list)
    for workout in sorted(workouts, key=lambda row: row['data']['started']):
        data = workout['data']
        if not data.get('ended'):
            continue
        day = datetime.fromisoformat(data['started']).astimezone(ZoneInfo(zone)).date().isoformat()
        duration = max(0, (datetime.fromisoformat(data['ended'])-datetime.fromisoformat(data['started'])).total_seconds())
        stats = dict(id=workout['id'], date=day, name=data['name'], duration=duration, volume=0, sets=0, reps=0, muscles={}, muscleVolume={}, indirect={}, cardio=0, distance=0)
        by_exercise = {}
        workout_metrics = {}
        for exercise in data['exercises']:
            ex = exercise['exercise']
            signature = (ex['id'], ex.get('mode'), ex.get('smith'), ex.get('barWeight'))
            point = by_exercise.setdefault(signature, dict(id=workout['id'], date=day, name=ex['name'], volume=0, sets=0, reps=0, load=0, rm=0, distance=0, duration=0, left=0, right=0, atReps={}, mode=ex.get('mode')))
            metrics = workout_metrics.setdefault(signature, {})
            def track(key, value):
                if value is not None:
                    metrics[key] = max(metrics.get(key, value), value)
            for s in exercise['sets']:
                if not s.get('done') or (not warmups and s.get('type') in ('Calentamiento','Aproximación')):
                    continue
                reps, weight = s.get('reps') or 0, s.get('weight') or 0
                load = volume(s, ex)
                time, distance = s.get('duration') or 0, s.get('distance') or 0
                mode = ex.get('mode')
                stats['sets'] += 1
                stats['reps'] += reps + (s.get('rightReps',reps) if mode=='unilateral' and s.get('side')=='Ambos' else 0)
                stats['volume'] += load
                stats['muscleVolume'][ex['group']]=stats['muscleVolume'].get(ex['group'],0)+load
                stats['cardio'] += time if mode == 'cardio' else 0
                stats['distance'] += distance
                for field, groups in [('muscles',[ex['group']]),('indirect',ex.get('secondary',[]))]:
                    for group in groups:
                        stats[field][group] = stats[field].get(group,0)+1
                point['sets'] += 1
                point['volume'] += load
                point['reps'] = max(point['reps'], reps)
                point['distance'] += distance
                point['duration'] += time
                if s.get('side') in ('Izquierdo','Ambos'):
                    point['left'] += weight * reps
                if s.get('side') in ('Derecho','Ambos'):
                    point['right'] += (s.get('rightWeight', weight) if s.get('rightWeight') is not None else weight) * (s.get('rightReps', reps) if s.get('rightReps') is not None else reps)
                if reps:
                    track('Repeticiones', reps)
                if time:
                    track('Duración', time)
                if distance:
                    track('Distancia', distance)
                if mode == 'assisted' and reps and s.get('weight') is not None:
                    track(f'Menor asistencia · {reps} reps', -weight)
                if mode in ('total','dumbbell','unilateral','smith','weighted','loaded_duration') and (weight or ex.get('barWeight')):
                    comparable = load_value(s, ex)
                    point['load'] = max(point['load'], comparable)
                    track('Carga', comparable)
                    if reps:
                        track(f'Carga · {reps} reps', comparable)
                        point['atReps'][str(reps)] = max(point['atReps'].get(str(reps),0),comparable)
                    if mode in ('total','dumbbell','smith') and 1 <= reps <= 10:
                        rm = comparable if reps == 1 else comparable * (36/(37-reps) if formula=='Brzycki' else 1+reps/30)
                        point['rm'] = max(point['rm'],rm)
                        track('1RM estimado',rm)
        for signature, point in by_exercise.items():
            exercise_id, *_ = signature
            metrics = workout_metrics[signature]
            if point['volume']:
                metrics['Volumen'] = point['volume']
            if point['sets']:
                progress[exercise_id].append(point)
            for metric, value in metrics.items():
                key = (*signature, metric)
                if key not in best or value > best[key]:
                    best[key] = value
                    records.append(dict(exercise=exercise_id, name=point['name'], type=metric, value=round(abs(value),2), date=day, workout=workout['id']))
        result.append(stats)
    return dict(sessions=result, records=list(reversed(records)), exercises=dict(progress))
