import {useState} from 'react'
import {ArrowRight,FlaskConical} from 'lucide-react'
import {Field,num,useAction} from '../core'
import {RankBadge} from '../olympus/RankArt'
import {rankInfo,type Rule,type Score} from '../olympus/model'
import {rpc} from '../services/supabase'
import {DecimalInput} from './decimal'

export function RankJourney({score,calibration,scope='exercise'}:{score?:Score;calibration?:string;scope?:string}){
 const rank=rankInfo(score?.rank)
 const upcoming=score?.rank===34?null:rankInfo((score?.rank||0)+1)
 const points=score?.points||0
 const cap=rank.next??(score?.rank===34?1000:27)
 const reason=calibration==='provisional'?'La variante tiene una referencia provisional.':
   !score?'Todavía faltan marcas compatibles.':score.official?'Clasificación definitiva.':
   scope==='exercise'?'Necesitas marcas válidas en '+score.needed+' días distintos.':
   scope==='muscle'?'Faltan familias definitivas. Se necesitan al menos dos y el 60 % de la ponderación.':
   'El rango global definitivo requiere nueve grupos de fuerza con clasificación definitiva.'
 return <section className="beyond-inset beyond-journey">
  <h3>Camino al siguiente rango</h3>
  <div className="beyond-journey-route"><span><RankBadge rank={score?.rank} size={48}/><b>{rank.label}</b></span>
   {upcoming&&<><ArrowRight size={20}/><span><RankBadge rank={(score?.rank||0)+1} size={48}/><b>{upcoming.label}</b></span></>}</div>
  <p>{points} pts {upcoming&&score? '· '+Math.max(0,cap-points)+' pts para la siguiente división':score?.rank===34?'· Rango máximo alcanzado':''}</p>
  {upcoming&&score&&<progress aria-label="Puntos en la división actual" value={points-rank.floor} max={cap-rank.floor}/>}
  <small>{reason}{score?' '+score.coverage+'/'+score.needed+' '+(scope==='exercise'?'días registrados':scope==='muscle'?'familias oficiales':'músculos definitivos')+'.':''}</small>
 </section>
}

const labels={kg:'Carga o asistencia (kg)',reps:'Repeticiones',rightKg:'Carga derecha (kg)',rightReps:'Repeticiones derechas',seconds:'Duración (s)',km:'Distancia (km)'}
export function RankSimulator({exercise,model}:{exercise:string;model:string}){
 const {run,busy}=useAction()
 const [draft,setDraft]=useState<Record<string,number>>({})
 const [result,setResult]=useState<{points:number;rank:number;provisional:boolean;version:number;muscle:string;muscleBefore?:number;muscleAfter?:number}>()
 const fields=model==='unilateral'?['kg','reps','rightKg','rightReps']:
  model==='body'?['reps']:model==='cardio'?['seconds','km']:model==='isometric'?['seconds','kg']:model==='cardio_duration'?['seconds']:['kg','reps']
 return <details className="inline-details beyond-inset"><summary><FlaskConical size={17}/> Simular una marca</summary>
  <form className="form" onSubmit={event=>{event.preventDefault();run(async()=>setResult(await rpc('forge_beyond_simulate',{p_exercise:exercise,p_mark:draft})))}}>
   <p className="muted">Marca hipotética. El cálculo usa las reglas vigentes y sirve para consultar la puntuación estimada.</p>
   <div className="form-grid">{fields.map(key=><Field label={labels[key]} key={key}><DecimalInput label={labels[key]} min={key.toLowerCase().includes('reps')||key==='seconds'?1:0}
    integer={key.toLowerCase().includes('reps')} value={draft[key]} onValue={value=>{setDraft(previous=>({...previous,[key]:value}));setResult(undefined)}}/></Field>)}</div>
   <button className="button secondary" disabled={busy||!fields.some(key=>draft[key]!=null)}>Calcular simulación</button>
   {result&&<div className="list-row" role="status"><RankBadge rank={result.rank}/><span><b>Simulación · {rankInfo(result.rank).label} · {result.points} pts</b>
    <small>Reglas v{result.version}{result.provisional?' · Referencia provisional':''}
    {result.muscleAfter!=null&&result.muscleBefore!=null?' · '+result.muscle+' con familias ya cubiertas: '+num(result.muscleBefore)+' → '+num(result.muscleAfter)+' pts':''}</small></span></div>}
  </form>
 </details>
}
