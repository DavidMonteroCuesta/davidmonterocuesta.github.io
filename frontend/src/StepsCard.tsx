import {useCallback,useEffect,useState} from 'react'
import {Footprints} from 'lucide-react'
import {stepsApi,StepDay} from './steps'
import './polish/steps.css'

const goal=8000
export default function StepsCard(){
 const [state,setState]=useState<'loading'|'unavailable'|'denied'|'ready'>('loading')
 const [days,setDays]=useState<StepDay[]>([])
 const load=useCallback(async()=>{
  const status=await stepsApi.getStatus()
  if(!status.available){setState('unavailable');return}
  if(!status.granted){setState('denied');return}
  await stepsApi.start()
  const res=await stepsApi.getSteps({days:7})
  setDays(res.days);setState('ready')
 },[])
 useEffect(()=>{
  load().catch(()=>setState('unavailable'))
  const refresh=()=>{if(document.visibilityState==='visible')load().catch(()=>{})}
  document.addEventListener('visibilitychange',refresh)
  return()=>document.removeEventListener('visibilitychange',refresh)
 },[load])
 const enable=()=>stepsApi.start().then(load).catch(()=>setState('unavailable'))
 const today=days.at(-1)?.steps||0
 const max=Math.max(goal,...days.map(d=>d.steps))
 const pct=Math.min(100,Math.round(today/goal*100))
 return <section className="panel dashboard-panel steps-card" aria-label="Pasos">
  <div className="card-header"><div><h2>Pasos</h2><p>{state==='ready'?'Se cuentan también con la app cerrada':'Contador del móvil'}</p></div><span className="card-icon"><Footprints size={17}/></span></div>
  {state==='loading'&&<p className="steps-note">Cargando…</p>}
  {state==='unavailable'&&<p className="steps-note">Este móvil no tiene sensor de pasos.</p>}
  {state==='denied'&&<div className="steps-note"><p>Permite el reconocimiento de actividad para contar tus pasos.</p><button type="button" className="button primary" onClick={enable}>Activar contador</button></div>}
  {state==='ready'&&<>
   <div className="steps-total"><strong>{today.toLocaleString('es-ES')}</strong><span>/ {goal.toLocaleString('es-ES')} hoy</span></div>
   <div className="steps-bar" role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(today,goal)} aria-label="Progreso diario de pasos"><i style={{width:pct+'%'}}/></div>
   <div className="steps-week">{days.map(d=><div key={d.date} className="steps-day" title={d.steps.toLocaleString('es-ES')+' pasos'}><i style={{height:Math.max(4,Math.round(d.steps/max*56))+'px'}}/><span>{new Intl.DateTimeFormat('es-ES',{weekday:'narrow',timeZone:'UTC'}).format(new Date(d.date+'T12:00Z'))}</span></div>)}</div>
   <p className="steps-note">Los pasos se guardan solo en este móvil.</p>
  </>}
 </section>
}
