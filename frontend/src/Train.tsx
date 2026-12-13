import {RankTag} from './olympus/RankArt'
import {markLabel} from './olympus/model'
import {useRankedSummary} from './olympus/service'
import CustomSelect, {selectOptions} from './components/CustomSelect'
import {lazy,Suspense,useEffect,useMemo,useRef,useState} from 'react'
import {ArrowDown,ArrowUp,CalendarDays,Check,ChevronDown,ClipboardList,Clock3,Copy,Dumbbell,History,Minus,Play,Plus,RefreshCcw,Star,Trash2,Trophy} from 'lucide-react'
import {ApiError,Data,Empty,Field,fmtTime,Modal,modes,num,PageTitle,quantity,Row,Sport,useAction,useApp,uuid} from './core'
import {loadOperation,WorkoutOperation,writeOperation} from './workoutQueue'
import {PickExercise} from './Library'
import {DecimalInput} from './beyond/decimal'
import {applyProgression,programSchedule,programSnapshot} from './beyond/programModel'
import {DropFields,SeriesRir,SeriesTypeFields} from './ascension/SeriesFields'
import {acceptsRir,atFailure,copySeries,dropsOf,isDrop,patchSeries,summarizeSeries} from './ascension/series'
const PlateCalculator=lazy(()=>import('./beyond/PlateCalculator'))

const emptySet=(target:Data={},mode='total',template=false)=>copySeries({
  weight:target.weight,reps:target.reps,
  rir:template||acceptsRir(mode,target.type)&&!atFailure(target)?target.rir:undefined,rightWeight:target.rightWeight,rightReps:target.rightReps,duration:target.duration,
  distance:target.distance,rest:target.rest,side:target.side||'Ambos',
  type:template?target.type:'Normal',toFailure:template?target.toFailure:undefined,drops:template?target.drops:undefined,
},mode,uuid)
const copyExercises=(previous:Data[])=>previous.map(e=>({...e,id:uuid(),sets:e.sets.map((set:Data)=>copySeries(set,e.exercise.mode,uuid))}))
const snapshot=(ex:Data)=>{const copy={...ex};delete copy.image;return copy}
export default function Train({id}: {id?:string}){
 const {store,exercises,prefs,user,go,authorize,save,stageWorkout,openWorkout,notify}=useApp()
 const {run,busy}=useAction()
 const rows:Row[]=store.workout||[]
 const active=rows.find(row=>!row.data.ended)
 const row=rows.find(row=>row.id===id)
 const routineId=new URLSearchParams(location.search).get('rutina')
 const duplicateId=new URLSearchParams(location.search).get('duplicar')
 const programId=new URLSearchParams(location.search).get('programa')
 const planSlot=new URLSearchParams(location.search).get('dia')
 const plan=programSchedule((store.program||[]).filter(row=>row.id===programId),rows).find(slot=>slot.id===planSlot&&slot.routine===routineId)
 const routines=(store.routine||[]).filter((r:Row)=>!r.data.archived)
 const [choice,setChoice]=useState(routineId?'routine':duplicateId?'history':'')
 const [selected,setSelected]=useState(routineId||duplicateId||'')
 useEffect(()=>{setChoice(routineId?'routine':duplicateId?'history':'');setSelected(routineId||duplicateId||'')},[routineId,duplicateId])
 const start=(kind:string)=>{
   if(!authorize())return
   if(active){openWorkout(active.id);return}
   run(async()=>{
     const picked=routines.find((r:Row)=>r.id===selected)
     const template=rows.find(r=>r.id===selected)
     if((kind==='routine'&&!picked)||(kind==='history'&&!template))throw new Error('Selecciona una sesión o rutina')
     const fromRoutine=(picked?.data.exercises||[]).flatMap((t:Data)=>{
       const exercise=exercises.find(e=>e.id===t.exerciseId&&!e.archived)
       const target=applyProgression(t,plan?.week)
       return exercise?[{id:uuid(),exercise:snapshot(exercise),rest:target.rest,sets:Array.from({length:target.sets},()=>emptySet(target,exercise.mode,true))}]:[]
     })
     const favorite=(store.favorite||[]).flatMap((r:Row)=>{
       const exercise=exercises.find(e=>e.id===r.id&&!e.archived)
       return exercise?[{id:uuid(),exercise:snapshot(exercise),rest:prefs.rest,sets:[emptySet({},exercise.mode)]}]:[]
     })
     if(kind==='favorites'&&!favorite.length)throw new Error('Marca algún ejercicio como favorito en la biblioteca.')
     const lastWeight=(store.measurement||[]).filter((m:Row)=>m.data.values?.Peso!=null).sort((a:Row,b:Row)=>b.data.date.localeCompare(a.data.date))[0]?.data.values.Peso
     const data={name:kind==='routine'?picked.data.name:kind==='history'?template.data.name:'Entrenamiento libre',started:new Date().toISOString(),bodyWeight:lastWeight,routineId:kind==='routine'?picked.id:undefined,program:kind==='routine'?programSnapshot(plan):undefined,exercises:kind==='routine'?fromRoutine:kind==='history'?copyExercises(template.data.exercises):kind==='favorites'?favorite:[]}
     const next=navigator.onLine?await save('workout',data):await stageWorkout(data)
     openWorkout(next.id)
   })
 }
 if(id&&row)return <WorkoutEditor key={row.id} initial={row}/>
 if(id)return <div className="panel"><Empty title="Sesión no disponible" action={<button className="button secondary" onClick={()=>user?go('entrenar'):authorize()}>{user?'Volver a entrenar':'Acceder a FORGE'}</button>}/></div>
 const options=[['free','Entrenamiento libre','Añade los ejercicios sobre la marcha.',Dumbbell],['routine','Desde una rutina','Usa una plantilla con tus series y descansos.',ClipboardList],['history','Repetir una sesión','Parte de los ejercicios de un entrenamiento anterior.',History],['favorites','Ejercicios favoritos','Empieza con tus movimientos favoritos.',Star]] as const
 return <>
  <PageTitle title="Entrenar" description="Inicia una sesión y registra cada serie a tu ritmo."/>
  {active&&<section className="panel page-panel"><h2>Sesión en curso</h2><button className="button primary" onClick={()=>openWorkout(active.id)}><Play size={16}/> Continuar {active.data.name}</button></section>}
  <div className="tiles">{options.map(([kind,title,desc,Icon])=><article className="panel tile" key={kind}><span className="stat-icon green"><Icon size={18}/></span><h3>{title}</h3><p className="muted">{desc}</p><button className="button secondary" disabled={busy} onClick={()=>kind==='routine'||kind==='history'?(setChoice(kind),setSelected('')):start(kind)}>{kind==='routine'||kind==='history'?'Seleccionar':'Iniciar'} <Play size={13}/></button></article>)}</div>
  {choice&&<section className="panel page-panel" style={{marginTop:14}}><h2>{choice==='routine'?'Selecciona una rutina':'Selecciona una sesión anterior'}</h2><div className="toolbar"><CustomSelect value={selected} aria-label="Sesión o rutina" onValueChange={setSelected} options={[{value:"",label:"Selecciona…"}, ...(choice==='routine'?routines:rows.filter(r=>r.data.ended)).map((r:Row)=>({value:String(r.id),label:String(r.data.name)}))]}/><button className="button primary" disabled={!selected||busy} onClick={()=>start(choice)}><Play size={15}/> Iniciar sesión</button>{choice==='routine'&&!routines.length&&<button className="button secondary" onClick={()=>go('rutinas')}>Ir a rutinas</button>}</div></section>}
 </>
}
function WorkoutEditor({initial}:{initial:Row}){
 const {save,remove,store,prefs,go,reload,user,draftOwner,notify}=useApp()
 const ranked=useRankedSummary()
 const [draft,setDraft]=useState<Data>(initial.data)
 const draftRef=useRef(draft)
 const rev=useRef(initial.revision)
 const operation=useRef<WorkoutOperation|null>(null)
 const flight=useRef<Promise<boolean>|null>(null)
 const [status,setStatus]=useState('Guardado')
 const [ready,setReady]=useState(false)
 const [quick,setQuick]=useState(()=>localStorage.getItem('forge-workout-view:'+draftOwner)==='quick')
 const [focus,setFocus]=useState(0)
 const [plates,setPlates]=useState<number>()
 const [undo,setUndo]=useState<{exercise:string;set:Data;index:number}>()
 const [folded,setFolded]=useState<string[]>([])
 const retries=useRef(0)
 const retryTimer=useRef(0)
 const storage=useRef(Promise.resolve())
 const [conflict,setConflict]=useState(false)
 const [picker,setPicker]=useState<string|null>(null)
 const [summary,setSummary]=useState(false)
 const [confirm,setConfirm]=useState(false)
 const [now,setNow]=useState(Date.now())
 const [finishData,setFinishData]=useState<Data>({})
 const [tick,setTick]=useState(0)
 const restDone=useRef('')
 const {run,busy}=useAction()
 const draftStatus=()=>navigator.onLine?'Pendiente':'Pendiente · sin conexión'
 function persist(entry:WorkoutOperation|null){
   storage.current=storage.current.catch(()=>{}).then(()=>writeOperation(draftOwner,initial.id,entry))
   return storage.current
 }
 useEffect(()=>{
   let active=true
   loadOperation(draftOwner,user,initial.id).then(entry=>{
     if(!active||!entry)return
     if(navigator.onLine&&entry.revision>initial.revision){
       setConflict(true);setStatus('Conflicto de sincronización')
     }else setStatus(draftStatus())
     rev.current=entry.revision
     operation.current=entry
     draftRef.current=entry.data
     setDraft(entry.data)
   }).catch(()=>notify('No se pudo leer el borrador local')).finally(()=>{if(active)setReady(true)})
   return()=>{active=false;clearTimeout(retryTimer.current)}
 },[draftOwner,user,initial.id])
 function change(next:Data){
   const entry={id:uuid(),data:next,revision:rev.current}
   operation.current=entry
   draftRef.current=next
   setDraft(next)
   setStatus(draftStatus())
   persist(entry).then(()=>{if(!navigator.onLine&&operation.current?.id===entry.id)setStatus('Guardado localmente · pendiente')})
     .catch(()=>setStatus('Error al guardar localmente'))
   setTick(v=>v+1)
 }
 function flush(){
   if(flight.current)return flight.current
   const entry=operation.current
   if(!entry)return Promise.resolve(true)
   if(!navigator.onLine){setStatus('Guardado localmente · pendiente');return Promise.resolve(false)}
   setStatus('Sincronizando…')
   const job=save('workout',entry.data,{id:initial.id,revision:entry.revision,data:entry.data},Boolean(entry.data.ended),entry.id).then(next=>{
     rev.current=next.revision
     retries.current=0
     if(operation.current?.id===entry.id){
       operation.current=null
       persist(null).catch(()=>{})
       setStatus('Guardado')
     }else if(operation.current){
       operation.current={...operation.current,revision:next.revision}
       persist(operation.current).catch(()=>setStatus('Error al guardar localmente'))
       setStatus(draftStatus());setTick(v=>v+1)
     }
     return true
   }).catch(error=>{
     if(error instanceof ApiError&&error.status===409){setConflict(true);setStatus('Conflicto de sincronización')}
     else{
       setStatus(navigator.onLine?'Pendiente · reintentar':'Pendiente · sin conexión')
       if(navigator.onLine&&(!(error instanceof ApiError)||error.status>=500)&&retries.current<4){
         clearTimeout(retryTimer.current)
         retryTimer.current=window.setTimeout(()=>setTick(v=>v+1),1000*2**retries.current++)
       }
     }
     return false
   }).finally(()=>{flight.current=null})
   flight.current=job
   return job
 }
 useEffect(()=>{
   if(!ready||conflict)return
   const timer=window.setTimeout(()=>void flush(),450)
   return()=>clearTimeout(timer)
 },[ready,tick,conflict])
 useEffect(()=>{
   const timer=window.setInterval(()=>setNow(Date.now()),1000)
   const retry=()=>{retries.current=0;setTick(v=>v+1)}
   window.addEventListener('online',retry)
   return()=>{clearInterval(timer);window.removeEventListener('online',retry)}
 },[])
 const remaining=draft.restPaused??(draft.restUntil?Math.max(0,Math.ceil((Date.parse(draft.restUntil)-now)/1000)):0)
 useEffect(()=>{
   if(!draft.restUntil||draft.ended||remaining||restDone.current===draft.restUntil||now-Date.parse(draft.restUntil)>2500)return
   restDone.current=draft.restUntil
   if(prefs.vibration)navigator.vibrate?.(220)
   if(prefs.sounds){
     try{const a=new AudioContext(), oscillator=a.createOscillator(), gain=a.createGain();oscillator.connect(gain);gain.connect(a.destination);gain.gain.value=.12;oscillator.frequency.value=720;oscillator.start();oscillator.stop(a.currentTime+.2);oscillator.onended=()=>void a.close()}catch{}
   }
 },[remaining,now,draft.restUntil,draft.ended,prefs.sounds,prefs.vibration])
 const seconds=Math.max(0,Math.floor(((draft.ended?Date.parse(draft.ended):now)-Date.parse(draft.started))/1000))
 function patchExercise(id:string,fn:(x:Data)=>Data){const data=draftRef.current;change({...data,exercises:data.exercises.map((x:Data)=>x.id===id?fn(x):x)})}
 function patchSet(ex:Data,id:string,patch:Data){
   const data=draftRef.current
   const next:Data={...data,exercises:data.exercises.map((x:Data)=>x.id===ex.id?{...x,sets:x.sets.map((s:Data)=>s.id===id?patchSeries(s,patch,x.exercise.mode):s)}:x)}
   if(patch.done&&!data.ended&&quick){
     const current=next.exercises.find(item=>item.id===ex.id)
     const index=current.sets.findIndex(item=>item.id===id)
     const later=current.sets.slice(index+1).find(item=>!item.done)
     const source=current.sets[index]
     if(later){
       const prepared={...later}
       for(const key of ['weight','reps','rightWeight','rightReps','duration','distance']){
         if(prepared[key]==null&&source[key]!=null)prepared[key]=source[key]
       }
       current.sets=current.sets.map(item=>item.id===later.id?prepared:item)
     }
   }
   if(patch.done&&!data.ended&&prefs.restAuto!==false){
     next.restPaused=null
     const target=ex.sets.find((s:Data)=>s.id===id)
     next.restLength=target?.rest??ex.rest??prefs.rest
     next.restUntil=new Date(Date.now()+1000*next.restLength).toISOString()
   }
   change(next)
 }
 function move(index:number,offset:number){const items=[...draft.exercises];[items[index],items[index+offset]]=[items[index+offset],items[index]];change({...draft,exercises:items})}
 async function finalize(){
   const data=draftRef.current
   if(!data.name.trim())throw new Error('Introduce un nombre para el entrenamiento.')
   if(!data.exercises.some((x:Data)=>x.sets.some((s:Data)=>s.done)))throw new Error('Completa al menos una serie antes de finalizar.')
   if(flight.current&&!await flight.current)return
   const next={...draftRef.current,...finishData,ended:new Date().toISOString(),restUntil:null,restPaused:null}
   change(next)
   if(await flush()){setSummary(false);notify('Entrenamiento guardado')}else if(!navigator.onLine){setSummary(false);notify('Sesión finalizada en este dispositivo. Pendiente de sincronizar.')}
 }
 const savedStats=store.analytics?.sessions.find((s:Data)=>s.id===initial.id)
 const effort=useMemo(()=>summarizeSeries(draft.exercises,prefs.formula),[draft.exercises,prefs.formula])
 const previousId=draft.ended?store.analytics?.sessions.filter((s:Data)=>s.id!==initial.id&&s.name===draft.name&&(!savedStats||s.date<=savedStats.date)).at(-1)?.id:undefined
 const previousExercises=previousId?(store.workout||[]).find((row:Row)=>row.id===previousId)?.data.exercises:undefined
 const previousVolume=useMemo(()=>previousExercises?summarizeSeries(previousExercises,prefs.formula).volume:null,[previousExercises,prefs.formula])
 if(!ready)return <div className="loading">Recuperando entrenamiento…</div>
 const upcoming=draft.exercises.find((entry:Data)=>entry.sets.some((set:Data)=>!set.done))
 const resetRest=(value:number,paused=false)=>{
   const next=Math.max(0,Math.min(3600,value))
   change({...draftRef.current,restPaused:paused&&next?next:null,restUntil:!paused&&next?new Date(Date.now()+next*1000).toISOString():null})
 }
 const changeRest=(difference:number)=>resetRest(remaining+difference,Boolean(draft.restPaused))
 const focusIndex=Math.min(focus,Math.max(0,draft.exercises.length-1))
 const modeKey='forge-workout-view:'+draftOwner
 const switchMode=(next:boolean)=>{setQuick(next);localStorage.setItem(modeKey,next?'quick':'classic');if(next)setFocus(Math.max(0,draft.exercises.findIndex(item=>item.id===upcoming?.id)))}
 const undoDelete=()=>{if(!undo)return;patchExercise(undo.exercise,x=>{const sets=x.sets.slice();sets.splice(undo.index,0,undo.set);return {...x,sets}});setUndo(undefined)}
 const records=store.analytics?.records.filter((r:Data)=>r.workout===initial.id)||[]
 return <>
  <PageTitle title={draft.ended?'Detalle del entrenamiento':'Entrenamiento en curso'} description={draft.ended?'Consulta y edita el registro de tu sesión.':'Tus cambios se guardan automáticamente.'} action={<button className="button secondary" onClick={()=>go('calendario')}><CalendarDays size={16}/> Historial</button>}/>
  <div className="panel page-panel workout-top"><input aria-label="Nombre del entrenamiento" maxLength={160} value={draft.name} onChange={e=>change({...draft,name:e.target.value})}/><span className="timer"><Clock3 size={16}/> {fmtTime(seconds)}</span><span className="badge" role="status">{status}</span><span className="chip">{effort.effective}/{effort.completed} series efectivas{effort.volume!=null?' · '+num(effort.volume,1)+' kg totales':''}</span>{status!=='Guardado'&&<button className="icon-button" disabled={conflict} aria-label="Reintentar guardado" onClick={()=>void flush()}><RefreshCcw size={15}/></button>}{!draft.ended&&<button className="button primary" disabled={conflict} onClick={()=>{setFinishData({notes:draft.notes||'',rating:draft.rating});setSummary(true)}}><Check size={16}/> Finalizar</button>}</div>
  <div className="actions beyond-workout-navigation">
   <button className="button secondary" aria-pressed={!quick} onClick={()=>switchMode(false)}>Modo clásico</button>
   <button className="button secondary" aria-pressed={quick} onClick={()=>switchMode(true)}>Modo rápido</button>
   {quick&&draft.exercises.length>0&&<><button className="button secondary" disabled={!focusIndex} onClick={()=>setFocus(focusIndex-1)}>Anterior</button>
    <span aria-live="polite">{focusIndex+1}/{draft.exercises.length} ejercicios</span><button className="button secondary" disabled={focusIndex>=draft.exercises.length-1} onClick={()=>setFocus(focusIndex+1)}>Siguiente</button></>}
   {undo&&<button className="button secondary" onClick={undoDelete}>Deshacer eliminación de serie</button>}
   {!draft.ended&&!remaining&&<button className="button secondary" onClick={()=>resetRest(upcoming?.rest??prefs.rest)}>Iniciar descanso</button>}
  </div>
  {quick&&draft.exercises.length>0&&<progress className="beyond-wide-progress" aria-label="Series completadas" max={draft.exercises.reduce((total,x)=>total+x.sets.length,0)||1} value={effort.completed}/>}
  {conflict&&<div className="page-panel error" role="alert">Hay cambios de otro dispositivo. Tu borrador sigue en este navegador. <button className="button secondary" onClick={()=>{const payload=JSON.stringify(draft,null,2);const url=URL.createObjectURL(new Blob([payload],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='forge-borrador.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}}>Descargar borrador</button> <button className="button secondary" onClick={()=>run(async()=>{await persist(null);location.reload()})}>Cargar versión del servidor</button></div>}
  {remaining>0&&!draft.ended&&<div className="panel rest-dock">
   <div className="rest-ring"><svg viewBox="0 0 42 42" aria-hidden="true"><circle cx="21" cy="21" r="18" stroke="var(--line)"/><circle cx="21" cy="21" r="18" stroke="var(--lime)" pathLength="100" strokeDasharray={Math.min(100,100*remaining/(draft.restLength||prefs.rest||remaining))+' 100'} transform="rotate(-90 21 21)"/></svg><Clock3 size={15}/></div>
   <div className="rest-copy"><span>{draft.restPaused?'Descanso pausado':'Descanso'} <b className="timer">{fmtTime(remaining)}</b></span>{upcoming&&<small>Siguiente: {upcoming.exercise.name} · Serie {upcoming.sets.findIndex((s:Data)=>!s.done)+1}</small>}</div>
   <div className="actions rest-actions">
    <button className="button secondary" onClick={()=>resetRest(remaining,!draft.restPaused)}>{draft.restPaused?'Reanudar':'Pausar'}</button>
    <button className="button secondary" onClick={()=>resetRest(draft.restLength??prefs.rest)}>Reiniciar</button>
    {[-30,-15,15,30].map(delta=><button className="button secondary" key={delta} onClick={()=>changeRest(delta)}>{delta>0?'+':''}{delta} s</button>)}
    <button className="button primary" onClick={()=>resetRest(0)}>Saltar descanso</button></div>
  </div>}
  {draft.ended&&<section className="panel page-panel"><h2>Resumen de la sesión</h2>
   <div className="actions asc-session-stats">
    <span className="chip">{draft.exercises.length} ejercicios</span><span className="chip">{effort.completed} series completadas</span>
    <span className="chip">{effort.effective} efectivas</span>{effort.warmup>0&&<span className="chip">{effort.warmup} de calentamiento</span>}
    {effort.approach>0&&<span className="chip">{effort.approach} de aproximación</span>}
    {effort.failure>0&&<span className="chip">{effort.failure} al fallo</span>}{effort.drop>0&&<span className="chip">{effort.drop} drop sets</span>}
    {effort.reps!=null&&<span className="chip">{effort.reps} repeticiones</span>}
    {effort.volume!=null&&<span className="chip">{num(effort.volume,1)} kg de volumen total</span>}
    {effort.effectiveVolume!=null&&<span className="chip">{num(effort.effectiveVolume,1)} kg de volumen efectivo</span>}
    {effort.volume!=null&&previousVolume!=null&&<span className="chip">{num(effort.volume-previousVolume,1)} kg de volumen frente a la sesión anterior</span>}
    {savedStats&&Object.keys(savedStats.muscles).map(group=><span className="chip" key={group}>{group}</span>)}
    {records.length>0&&<span className="chip"><Trophy size={13}/> {records.length} récords</span>}
   </div>
   <div className="form"><Field label="Notas generales"><textarea value={draft.notes||''} onChange={e=>change({...draft,notes:e.target.value})}/></Field>
    <Field label="Valoración personal"><CustomSelect value={draft.rating||''} onValueChange={next=>change({...draft,rating:quantity(next)})} options={[{value:'',label:'Sin valoración'},...selectOptions([1,2,3,4,5])]}/></Field>
   </div></section>}
  {!draft.exercises.length&&<div className="panel page-panel"><Empty title="Añade tu primer ejercicio">Puedes añadir, sustituir y ordenar ejercicios durante la sesión.</Empty></div>}
  {draft.exercises.map((entry:Data,index:number)=>{
    if(quick&&index!==focusIndex)return null
    const ex=entry.exercise
    const others:Row[]=(store.workout||[]).filter((r:Row)=>r.id!==initial.id&&r.data.ended).sort((a:Row,b:Row)=>b.data.started.localeCompare(a.data.started))
    const previous=others.flatMap(r=>r.data.exercises).find(e=>e.exercise.id===ex.id&&e.exercise.mode===ex.mode)
    const best=store.analytics?.records.find((r:Data)=>r.exercise===ex.id&&r.type==='Carga')
    const duration=['cardio','duration','loaded_duration'].includes(ex.mode)
    const weight=!['body','duration','cardio'].includes(ex.mode)
    const primary=duration?'duration':weight?'weight':'reps'
    const secondary=ex.mode==='cardio'?'distance':ex.mode==='loaded_duration'?'weight':weight&&!duration?'reps':null
    const fields:Data={duration:'Duración (s)',distance:'Distancia (km)',weight:ex.mode==='assisted'?'Ayuda (kg)':'Peso (kg)',reps:'Reps'}
    const done=entry.sets.length>0&&entry.sets.every((set:Data)=>set.done)
    return <section className={'panel page-panel exercise-session '+(done?'all-done':upcoming?.id===entry.id?'in-focus':'')} key={entry.id}>
     <div className="card-header"><div className="tile-title"><Sport exercise={ex}/><div><h3>{ex.name}</h3><small>{ex.group} · {modes[ex.mode]}{best?' · Récord '+num(best.value,1)+' kg':''}</small>
       <WorkoutRank ranked={ranked} exercise={ex}/></div></div><div className="actions"><button className="icon-button" aria-expanded={!folded.includes(entry.id)} aria-label={(folded.includes(entry.id)?'Desplegar ':'Plegar ')+ex.name} onClick={()=>setFolded(previous=>previous.includes(entry.id)?previous.filter(id=>id!==entry.id):[...previous,entry.id])}><ChevronDown size={16}/></button><button className="icon-button" aria-label="Subir ejercicio" disabled={!index} onClick={()=>move(index,-1)}><ArrowUp size={15}/></button><button className="icon-button" aria-label="Bajar ejercicio" disabled={index===draft.exercises.length-1} onClick={()=>move(index,1)}><ArrowDown size={15}/></button></div></div>
     {!folded.includes(entry.id)&&<>
     <div className={'set-grid set-head '+(quick?'beyond-quick-set':'')}><span>Serie</span><span>Anterior</span><span>{fields[primary]}</span><span>{secondary?fields[secondary]:''}</span><span className="quick-rir">{acceptsRir(ex.mode)&&entry.sets.some(set=>acceptsRir(ex.mode,set.type))?"RIR":""}</span><span>Hecha</span><span/></div>
     {entry.sets.map((s:Data,i:number)=>{
       const prev=previous?.sets.filter((v:Data)=>v.done)[i]
       const timerFields=ex.mode==='cardio'?{speed:'Velocidad (km/h)',resistance:'Resistencia',incline:'Inclinación (%)'}:{}
       const numeric=(key:string,label:string)=> <DecimalInput min={key==='incline'?-100:0} max={{rpe:10,rest:3600,rir:100,reps:100000,rightReps:100000}[key]??1000000}
        integer={['reps','rightReps','rir','rest'].includes(key)} label={label+' serie '+(i+1)} value={s[key]} onValue={value=>patchSet(entry,s.id,{[key]:value})}/>
       return <div key={s.id}><div className={'set-grid '+(quick?'beyond-quick-set':'')}><span>{i+1}</span><span className="muted">{prev?(duration?(prev.duration??0)+' s':weight?(prev.weight??0)+' × '+(prev.reps??0):prev.reps+' reps'):'—'}</span>{numeric(primary,fields[primary])}{secondary?numeric(secondary,fields[secondary]):<span/>}<span className="quick-rir"><SeriesRir value={s} mode={ex.mode} label={'RIR serie '+(i+1)} onChange={patch=>patchSet(entry,s.id,patch)}/></span><button className={'icon-button '+(s.done?'completed':'')} aria-label={(s.done?'Desmarcar':'Completar')+' serie '+(i+1)} aria-pressed={s.done} onClick={()=>patchSet(entry,s.id,{done:!s.done})}><Check size={19}/></button><button className="icon-button danger" aria-label={'Quitar serie '+(i+1)} onClick={()=>{setUndo({exercise:entry.id,set:s,index:i});patchExercise(entry.id,x=>({...x,sets:x.sets.filter((v:Data)=>v.id!==s.id)}))}}><Trash2 size={14}/></button></div>
       <details className="inline-details"><summary>Opciones de la serie {i+1}{isDrop(s.type)?' · '+dropsOf(s).length+' descensos':s.type&&s.type!=='Normal'?' · '+s.type:''}</summary>
       <div className="form-grid"><SeriesTypeFields value={s} mode={ex.mode} rirLabel={'RIR avanzado serie '+(i+1)} onChange={patch=>patchSet(entry,s.id,patch)}/><Field label="RPE">{numeric('rpe','RPE')}</Field><Field label="Descanso (s)">{numeric('rest','Descanso')}</Field>{ex.mode==='unilateral'&&<><Field label="Lado"><CustomSelect value={s.side||'Ambos'} onValueChange={next=>patchSet(entry,s.id,{side:next})} options={[{value:"Ambos",label:"Ambos"}, {value:"Izquierdo",label:"Izquierdo"}, {value:"Derecho",label:"Derecho"}]}/></Field>{(s.side||'Ambos')==='Ambos'&&<><Field label="Peso derecho (kg)">{numeric('rightWeight','Peso derecho')}</Field><Field label="Reps derechas">{numeric('rightReps','Reps derechas')}</Field></>}</>}{Object.entries(timerFields).map(([k,v])=><Field key={k} label={v}>{numeric(k,v)}</Field>)}<Field label="Notas"><textarea value={s.note||''} onChange={e=>patchSet(entry,s.id,{note:e.target.value})}/></Field></div>
       <DropFields value={s} mode={ex.mode} index={i+1} onChange={patch=>patchSet(entry,s.id,patch)}/>
       {weight&&<div className="actions"><button className="button secondary" onClick={()=>patchSet(entry,s.id,{weight:Math.max(0,(s.weight||0)-2.5)})}><Minus size={13}/> 2,5 kg</button><button className="button secondary" onClick={()=>patchSet(entry,s.id,{weight:(s.weight||0)+2.5})}><Plus size={13}/> 2,5 kg</button></div>}
       <div className="actions">
       <button className="button secondary" disabled={!i&&!prev} onClick={()=>{const source=entry.sets[i-1]||prev;patchSet(entry,s.id,{weight:source.weight,reps:source.reps,rightWeight:source.rightWeight,rightReps:source.rightReps,duration:source.duration,distance:source.distance})}}>Copiar valores anteriores</button>
       {!duration&&[-1,1].map(delta=><button className="button secondary" key={delta} onClick={()=>patchSet(entry,s.id,{reps:Math.max(0,(s.reps||0)+delta)})}>{delta>0?'+1':'−1'} rep</button>)}
       {prev?.note&&<span className="muted">Nota anterior · {prev.note}</span>}
       </div>
       <button className="button secondary" onClick={()=>patchExercise(entry.id,x=>({...x,sets:[...x.sets,copySeries(s,ex.mode,uuid)]}))}><Copy size={15}/> Duplicar serie</button></details></div>
     })}
     <div className="actions">{ex.mode==='total'&&ex.equipment==='Barra'&&<button className="button secondary" onClick={()=>setPlates(entry.sets.at(-1)?.weight??60)}>Calcular discos</button>}<button className="button secondary" onClick={()=>patchExercise(entry.id,x=>({...x,sets:[...x.sets,emptySet(x.sets.at(-1)||previous?.sets[0],ex.mode)]}))}><Plus size={16}/> Añadir serie</button>{previous&&<button className="button secondary" onClick={()=>patchExercise(entry.id,x=>({...x,sets:copyExercises([previous])[0].sets}))}><Copy size={15}/> Copiar anterior</button>}<button className="text-button" onClick={async()=>{if(await flush())go('progreso/'+ex.id)}}>Historial</button></div>
     <details className="inline-details"><summary>Opciones del ejercicio</summary><div className="form-grid"><Field label="Descanso predeterminado (s)"><input type="number" min="0" value={entry.rest??prefs.rest} onChange={e=>patchExercise(entry.id,x=>({...x,rest:quantity(e.target.value)}))}/></Field><Field label="Grupo / superserie"><input value={entry.superset||''} onChange={e=>patchExercise(entry.id,x=>({...x,superset:e.target.value}))}/></Field></div><div className="actions" style={{marginTop:9}}><button className="button secondary" onClick={()=>setPicker(entry.id)}>Sustituir</button><button className="button secondary danger" onClick={()=>change({...draft,exercises:draft.exercises.filter((x:Data)=>x.id!==entry.id)})}>Quitar ejercicio</button></div></details>
    </>}
    </section>
  })}
  <div className="actions"><button className="button primary" onClick={()=>setPicker('add')}><Plus size={16}/> Añadir ejercicio</button>{draft.ended&&<button className="button secondary" onClick={async()=>{if(await flush())go('entrenar?duplicar='+initial.id)}}><Copy size={15}/> Duplicar sesión</button>}<button className="button secondary danger" onClick={()=>setConfirm(true)}><Trash2 size={15}/> Eliminar sesión</button></div>
  {plates!=null&&<Suspense fallback={null}><PlateCalculator initial={plates} onClose={()=>setPlates(undefined)}/></Suspense>}
  {picker&&<PickExercise onClose={()=>setPicker(null)} onPick={ex=>{const next={id:uuid(),exercise:snapshot(ex),rest:prefs.rest,sets:[emptySet({},ex.mode)]};change({...draft,exercises:picker==='add'?[...draft.exercises,next]:draft.exercises.map((x:Data)=>x.id===picker?next:x)});if(quick&&picker==='add')setFocus(draft.exercises.length);setPicker(null)}}/>}
  {summary&&<Modal title="Finalizar entrenamiento" onClose={()=>setSummary(false)}><p className="muted">{fmtTime(seconds)} · {draft.exercises.length} ejercicios · {draft.exercises.flatMap((x:Data)=>x.sets).filter((s:Data)=>s.done).length} series completadas</p><Field label="Notas generales"><textarea value={finishData.notes||''} onChange={e=>setFinishData({...finishData,notes:e.target.value})}/></Field><Field label="Valoración opcional"><CustomSelect value={finishData.rating||''} onValueChange={next=>setFinishData({...finishData,rating:quantity(next)})} options={[{value:"",label:"Sin valoración"}, ...selectOptions([1,2,3,4,5])]}/></Field><button className="button primary" disabled={busy||conflict} onClick={()=>run(finalize)}><Check size={16}/> Guardar y finalizar</button></Modal>}
  {confirm&&<Modal title="Eliminar entrenamiento" onClose={()=>setConfirm(false)}><p>Se eliminarán sus ejercicios y series y se recalcularán tus estadísticas.</p><button className="button secondary danger" disabled={busy} onClick={()=>run(async()=>{if(flight.current)await flight.current;if(rev.current>0)await remove('workout',{...initial,revision:rev.current});await persist(null);await reload().catch(()=>{});go('calendario');notify('Entrenamiento eliminado')})}>Eliminar definitivamente</button></Modal>}
 </>
}

function WorkoutRank({ranked,exercise}:{ranked:ReturnType<typeof useRankedSummary>;exercise:Data}){
 const id=exercise.sharedExercise||exercise.id
 const rule=ranked?.rules.find(item=>item.exercise===id)
 if(!rule)return null
 const score=ranked.scores.find(item=>item.scope==='exercise'&&item.subject===id)
 return <><RankTag score={score} provisional={rule.calibration==='provisional'}/>{score?.record&&<small>Mejor serie competitiva · {markLabel(score.record)}</small>}</>
}
