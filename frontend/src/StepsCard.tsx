import {useCallback,useEffect,useState} from 'react'
import {Footprints} from 'lucide-react'
import {stepsApi,StepDay,StepStatus} from './steps'
import {rpc} from './services/supabase'
import './polish/steps.css'

const goal=8000
const askedKey='forge-steps-asked'
const autostartKey='forge-steps-autostart'
const format=(value:number)=>value.toLocaleString('es-ES')

/** Adds what the account already has (once per install), then uploads the local totals. */
async function syncSteps(restored:boolean){
 if(!restored)await stepsApi.restore({days:await rpc('forge_steps_list',{p_days:59})})
 const {days}=await stepsApi.getSteps({days:60})
 await rpc('forge_steps_sync',{p_days:days.filter(day=>day.steps>0)})
}

export default function StepsCard(){
 const [status,setStatus]=useState<StepStatus>()
 const [days,setDays]=useState<StepDay[]>([])
 const [failed,setFailed]=useState(false)
 const [synced,setSynced]=useState(false)
 const [autostart,setAutostart]=useState(()=>localStorage.getItem(autostartKey)==='1')
 const read=useCallback(async()=>setDays((await stepsApi.getSteps({days:7})).days),[])
 const load=useCallback(async()=>{
  let next=await stepsApi.getStatus()
  // First launch: ask straight away so counting starts without looking for a button.
  if(next.available&&!next.granted&&!localStorage.getItem(askedKey)){
   localStorage.setItem(askedKey,'1')
   next=await stepsApi.start()
  }
  setStatus(next)
  if(!next.available||!next.granted)return
  await read()
  try{await syncSteps(next.restored);setSynced(true);await read()}catch{setSynced(false)/* offline or signed out: the phone keeps the data */}
 },[read])
 useEffect(()=>{
  const refresh=()=>{if(document.visibilityState==='visible')load().catch(()=>setFailed(true))}
  refresh()
  document.addEventListener('visibilitychange',refresh)
  return()=>document.removeEventListener('visibilitychange',refresh)
 },[load])
 const counting=Boolean(status?.available&&status.granted)
 useEffect(()=>{
  if(!counting)return
  const timer=setInterval(()=>{if(document.visibilityState==='visible')read().catch(()=>{})},10_000)
  return()=>clearInterval(timer)
 },[counting,read])
 // Android stops showing the dialog after repeated refusals; then only its settings screen can grant it.
 const enable=async()=>{
  const next=await stepsApi.start()
  setStatus(next)
  if(next.granted)await load()
  else await stepsApi.openSettings({target:'app'})
 }
 const allowAutostart=()=>{
  localStorage.setItem(autostartKey,'1')
  setAutostart(true)
  stepsApi.openSettings({target:'autostart'}).catch(()=>{})
 }
 const today=days.at(-1)?.steps||0
 const max=Math.max(goal,...days.map(day=>day.steps))
 return <section className="panel steps-card" aria-label="Pasos">
  <div className="card-header"><div><h2>Pasos</h2><p>{counting?'Cuenta también con la app cerrada':'Contador del móvil'}</p></div><span className="card-icon"><Footprints size={17}/></span></div>
  {!status&&<p className="steps-note">{failed?'No se ha podido leer el contador.':'Cargando…'}</p>}
  {status&&!status.available&&<p className="steps-note">Este móvil no tiene sensor de pasos.</p>}
  {status?.available&&!status.granted&&<div className="steps-note"><p>Permite el acceso a la actividad física para contar tus pasos.</p><button type="button" className="button primary" onClick={()=>enable().catch(()=>setFailed(true))}>Activar contador</button></div>}
  {counting&&<>
   <div className="steps-main">
    <div className="steps-total"><strong>{format(today)}</strong><span>/ {format(goal)} hoy</span></div>
    <div className="steps-week" role="img" aria-label={'Últimos 7 días: '+days.map(day=>format(day.steps)).join(', ')}>{days.map(day=><div key={day.date} className="steps-day"><i style={{height:Math.max(3,Math.round(day.steps/max*34))+'px'}}/><span>{['D','L','M','X','J','V','S'][new Date(day.date+'T12:00Z').getUTCDay()]}</span></div>)}</div>
   </div>
   <div className="steps-bar" role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(today,goal)} aria-label="Progreso diario de pasos"><i style={{width:Math.min(100,today/goal*100)+'%'}}/></div>
   {(!status!.batteryExempt||(status!.xiaomi&&!autostart))&&<div className="steps-note"><p>Para que el móvil no detenga el contador:</p><div className="steps-actions">
    {!status!.batteryExempt&&<button type="button" className="button" onClick={()=>stepsApi.openSettings({target:'battery'}).catch(()=>{})}>Quitar límite de batería</button>}
    {status!.xiaomi&&!autostart&&<button type="button" className="button" onClick={allowAutostart}>Permitir inicio automático</button>}
   </div></div>}
   <p className="steps-note">{synced?'Guardados en este móvil y en tu cuenta.':'Guardados en este móvil.'}</p>
  </>}
 </section>
}
