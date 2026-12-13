import {DropFields,SeriesTypeFields} from './ascension/SeriesFields'
import {patchSeries} from './ascension/series'
import {lazy,Suspense,useState} from 'react'
import {Archive,ArrowDown,ArrowUp,ClipboardList,Copy,Play,Plus,Trash2} from 'lucide-react'
import {Data,Empty,Field,Modal,PageTitle,quantity,Row,Sport,useAction,useApp,uuid} from './core'
import {PickExercise} from './Library'

import {cloudEnabled} from './services/supabase'
const SendPlan=lazy(()=>import('./beyond/Sharing').then(module=>({default:module.SendPlan})))
const weekdays=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom']
export default function Routines(){
 const {store,exercises,authorize,save,go,notify}=useApp()
 const {busy,run}=useAction()
 const [sharing,setSharing]=useState<Row>()
 const [editing,setEditing]=useState<Row>(null)
 const [archived,setArchived]=useState(false)
 const rows=(store.routine||[]).filter((r:Row)=>Boolean(r.data.archived)===archived)
 const plans=[...new Set(rows.map((r:Row)=>r.data.plan||'Sin plan'))] as string[]
 return <>
  <PageTitle title="Rutinas" description="Organiza tus ejercicios, descansos y días de entrenamiento." action={<button className="button primary" onClick={()=>authorize()&&setEditing({id:uuid(),revision:0,data:{name:'',exercises:[],days:[]}})}><Plus size={16}/> Crear rutina</button>}/>
  <div className="toolbar"><button className={'button '+(!archived?'primary':'secondary')} onClick={()=>setArchived(false)}>Activas</button><button className={'button '+(archived?'primary':'secondary')} onClick={()=>setArchived(true)}>Archivadas</button></div>
  {!rows.length&&<div className="panel"><Empty icon={ClipboardList} title={archived?'Sin rutinas archivadas':'Aún no tienes rutinas'}>Crea una rutina para guardar tus ejercicios y repetirlos en futuras sesiones.</Empty></div>}
  {plans.map(plan=><section className="page-panel panel" key={plan}><h2>{plan}</h2><div className="tiles">{rows.filter((r:Row)=>(r.data.plan||'Sin plan')===plan).map((r:Row)=><article className="tile panel" key={r.id}><h3>{r.data.name}</h3>{r.data.description&&<p className="muted">{r.data.description}</p>}<span className="muted">{r.data.exercises.length} ejercicios · {(r.data.days||[]).map((d:number)=>weekdays[d]).join(', ')||'Sin días asignados'}</span><div className="actions">{!archived&&<button className="button primary" onClick={()=>go('entrenar?rutina='+r.id)}><Play size={14}/> Iniciar</button>}<button className="button secondary" onClick={()=>setEditing(r)}>Editar</button>{cloudEnabled&&<button className="button secondary" onClick={()=>setSharing(r)}>Compartir</button>}</div></article>)}</div></section>)}
  {sharing&&<Suspense><SendPlan kind="routine" row={sharing} close={()=>setSharing(undefined)}/></Suspense>}
  {editing&&<RoutineEditor key={editing.id} row={editing} exercises={exercises} busy={busy} close={()=>setEditing(null)} commit={(data:Data,duplicate=false)=>run(async()=>{await save('routine',data,duplicate?undefined:editing);setEditing(null);notify('Rutina guardada')})}/>}
 </>
}
function RoutineEditor({row,exercises,busy,close,commit}:any){
 const [draft,setDraft]=useState(row.data)
 const [picker,setPicker]=useState(false)
 const [drag,setDrag]=useState(null)
 const write=(key:string,value:any)=>setDraft((p:Data)=>({...p,[key]:value}))
 function patch(index:number,key:string,value:any){write('exercises',draft.exercises.map((x:Data,i:number)=>i===index?{...x,[key]:value}:x))}
 function move(from:number,to:number){if(to<0||to>=draft.exercises.length)return;const next=[...draft.exercises];next.splice(to,0,...next.splice(from,1));write('exercises',next)}
 return <Modal wide title={row.revision?'Editar rutina':'Crear rutina'} onClose={close}><form className="form" onSubmit={e=>{e.preventDefault();commit(draft)}}>
  <div className="form-grid"><Field label="Color en calendario"><input type="color" value={draft.color||'#80b8f5'} onChange={event=>setDraft({...draft,color:event.target.value})}/></Field><Field label="Nombre"><input required maxLength={160} value={draft.name} onChange={e=>write('name',e.target.value)}/></Field><Field label="Plan"><input placeholder="Por ejemplo, Torso/Pierna" value={draft.plan||''} onChange={e=>write('plan',e.target.value)}/></Field><Field label="Descripción"><textarea value={draft.description||''} onChange={e=>write('description',e.target.value)}/></Field></div>
  <div className="actions">{weekdays.map((day,i)=><label className="check chip" key={day}><input type="checkbox" checked={draft.days?.includes(i)||false} onChange={e=>write('days',e.target.checked?[...(draft.days||[]),i]:(draft.days||[]).filter((d:number)=>i!==d))}/>{day}</label>)}</div>
  <div className="stack">{draft.exercises.map((item:Data,index:number)=>{
    const ex=exercises.find((e:Data)=>e.id===item.exerciseId)||{name:'Ejercicio no disponible'}
    const repetition=!['cardio','duration','loaded_duration'].includes(ex.mode)
    const targets={sets:'Series',...(repetition?{reps:'Reps mín.',maxReps:'Reps máx.'}:{duration:'Duración (s)'}),
      ...(!['body','cardio','duration'].includes(ex.mode)?{weight:ex.mode==='assisted'?'Ayuda (kg)':'Peso (kg)'}:{}),
      ...(ex.mode==='cardio'?{distance:'Distancia (km)'}:{}),rest:'Descanso (s)'}
    const changeSeries=(changes:Data)=>write('exercises',draft.exercises.map((entry,i)=>i===index?patchSeries(entry,changes,ex.mode):entry))
    return <section className="panel tile" key={item.uid||index} draggable onDragStart={()=>setDrag(index)} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(drag!==null)move(drag,index);setDrag(null)}}>
      <div className="routine-row"><Sport exercise={ex}/><b>{ex.name}</b><button type="button" aria-label="Subir ejercicio" className="icon-button" disabled={!index} onClick={()=>move(index,index-1)}><ArrowUp size={15}/></button><button type="button" aria-label="Bajar ejercicio" className="icon-button" disabled={index===draft.exercises.length-1} onClick={()=>move(index,index+1)}><ArrowDown size={15}/></button><button type="button" aria-label="Quitar ejercicio" className="icon-button danger" onClick={()=>write('exercises',draft.exercises.filter((_:Data,i:number)=>i!==index))}><Trash2 size={15}/></button></div>
      <div className="routine-row">{Object.entries(targets).map(([key,label])=><Field key={key} label={label}><input type="number" min={key==='sets'?1:0} max={key==='sets'?100:undefined} step={['weight','distance'].includes(key)?'any':1} required={['sets','reps','rest'].includes(key)} value={item[key]??''} onChange={e=>patch(index,key,quantity(e.target.value))}/></Field>)}</div>
      <details className="inline-details"><summary>Tipo de serie e intensidad{item.type?' · '+item.type:''}</summary>
        <div className="form-grid"><SeriesTypeFields value={item} mode={ex.mode} rirLabel={'RIR objetivo de '+ex.name} onChange={changeSeries}/></div>
        <DropFields value={item} mode={ex.mode} index={index+1} onChange={changeSeries} template/>
      </details>
    </section>
  })}</div>
  <div className="actions"><button className="button secondary" type="button" onClick={()=>setPicker(true)}><Plus size={16}/> Añadir ejercicio</button><button className="button primary" disabled={busy}>Guardar rutina</button>{!!row.revision&&<><button type="button" className="button secondary" disabled={busy} onClick={()=>commit({...draft,name:draft.name+' · Copia',archived:false},true)}><Copy size={15}/> Duplicar</button><button type="button" className="button secondary" disabled={busy} onClick={()=>commit({...draft,archived:!draft.archived})}><Archive size={15}/>{draft.archived?'Restaurar':'Archivar'}</button></>}</div>
 </form>{picker&&<PickExercise onClose={()=>setPicker(false)} onPick={ex=>{write('exercises',[...draft.exercises,{uid:uuid(),exerciseId:ex.id,sets:3,...(['cardio','duration','loaded_duration'].includes(ex.mode)?{}:{reps:10}),rest:90}]);setPicker(false)}}/>}</Modal>
}
