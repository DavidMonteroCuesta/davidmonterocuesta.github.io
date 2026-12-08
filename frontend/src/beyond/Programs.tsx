import {useState} from 'react'
import {ArrowDown,ArrowUp,CalendarDays,Copy,Plus,Share2,Trash2} from 'lucide-react'
import {Data,Empty,Field,localDate,Modal,num,PageTitle,type Row,useAction,useApp,uuid,dateLabel} from '../core'
import CustomSelect from '../components/CustomSelect'
import {DecimalInput} from './decimal'
import {applyProgression,programLink,programSchedule,type ProgramWeek} from './programModel'
import {SendPlan} from './Sharing'

const weekdays=['Día 1','Día 2','Día 3','Día 4','Día 5','Día 6','Día 7']
const statuses={draft:'Borrador',active:'Activo',paused:'En pausa',complete:'Completado'}
const weekNames={kg:'Ajuste de carga (kg)',scale:'Carga base (%)',sets:'Series por ejercicio',reps:'Repeticiones objetivo',rest:'Descanso (s)'}
const blankWeek=():ProgramWeek=>({slots:[]})
export default function Programs(){
 const {store,user,authorize,prefs,go,save,remove,exercises,openWorkout}=useApp()
 const {run,busy}=useAction()
 const rows:Row[]=store.program||[]
 const routines:Row[]=store.routine||[]
 const today=localDate(new Date(),prefs.timezone)
 const [edit,setEdit]=useState<Row>()
 const [sharing,setSharing]=useState<Row>()
 const [confirm,setConfirm]=useState<Row>()
 const stats=programSchedule(rows,store.workout)
 const create=()=>{if(authorize())setEdit({id:uuid(),revision:0,data:{name:'',status:'draft',start:'',weeks:[blankWeek()]}})}
 return <>
  <PageTitle title="Programas" description="Organiza rutinas, descansos y progresión por semanas." action={<button className="button primary" onClick={create}><Plus size={16}/> Crear programa</button>}/>
  {!rows.length&&<div className="panel page-panel"><Empty icon={CalendarDays} title={user?'Aún no tienes programas':'Accede a FORGE para planificar'}/></div>}
  {rows.map(row=>{
   const slots=stats.filter(item=>item.program.id===row.id)
   const byWeek=row.data.weeks.map((week:ProgramWeek,index:number)=>{
    const entries=week.slots.flatMap(slot=>routines.find(routine=>routine.id===slot.routine)?.data.exercises?.map(entry=>applyProgression(entry,week))||[])
    const muscles=new Map<string,{sets:number;exercises:Set<string>}>()
    for(const entry of entries){
      const muscle=exercises.find(exercise=>exercise.id===entry.exerciseId)?.group
      if(!muscle)continue
      const group=muscles.get(muscle)||{sets:0,exercises:new Set<string>()}
      group.sets+=entry.sets||0;group.exercises.add(entry.exerciseId);muscles.set(muscle,group)
    }
    const actual=slots.filter(slot=>slot.index===index&&slot.session).flatMap(slot=>slot.session.data.exercises)
    const actualMuscles=new Map<string,number>()
    for(const entry of actual){
      const key=entry.exercise.group
      actualMuscles.set(key,(actualMuscles.get(key)||0)+entry.sets.filter(set=>set.done&&!['Calentamiento','Aproximación'].includes(set.type)).length)
    }
    return {muscles,actualMuscles,count:actual.length}
   })
   const training=slots.filter(item=>item.routine)
   const finished=training.filter(item=>item.session).length
   const next=training.find(item=>item.date>=today&&!item.session)
   return <article className="panel page-panel beyond-program" key={row.id}><div className="card-header">
    <div><h2>{row.data.name}</h2><p>{statuses[row.data.status]} · {row.data.weeks.length} semanas{row.data.start?' · '+dateLabel(row.data.start):''}</p></div>
    <div className="actions"><button className="button secondary" onClick={()=>setEdit(row)}>Editar</button>
    <button className="icon-button" aria-label={'Duplicar '+row.data.name} onClick={()=>setEdit({id:uuid(),revision:0,data:{...row.data,
      name:(row.data.name+' · Copia').slice(0,120),status:'draft',weeks:row.data.weeks.map(week=>({...week,slots:week.slots.map(slot=>({...slot,id:uuid(),date:undefined}))}))}})}><Copy size={17}/></button><button className="icon-button" aria-label={'Compartir '+row.data.name} onClick={()=>setSharing(row)}><Share2 size={18}/></button><button className="icon-button danger" aria-label={'Eliminar '+row.data.name} onClick={()=>setConfirm(row)}><Trash2 size={17}/></button></div>
   </div>
   {row.data.description&&<p>{row.data.description}</p>}{row.data.objective&&<p className="muted">Objetivo · {row.data.objective}</p>}
   {training.length>0&&<div className="stack"><progress aria-label="Sesiones del programa completadas" max={training.length} value={finished}/><small>{finished} de {training.length} sesiones completadas · {num(finished/training.length*100)} %</small></div>}
   {next&&<button className="button primary" onClick={()=>go(programLink(next))}>Próximo · {dateLabel(next.date)} · {routines.find(routine=>routine.id===next.routine)?.data.name||'Rutina'}</button>}
   <details className="inline-details"><summary>Semanas, agenda y cumplimiento</summary><div className="stack">
    {byWeek.map(({muscles,actualMuscles,count},index:number)=><section className="beyond-inset" key={index}><h3>Semana {index+1}{row.data.weeks[index].deload?' · Descarga':''}</h3>
      <p className="muted">{row.data.weeks[index].slots.filter(slot=>slot.routine).length} sesiones previstas · {slots.filter(slot=>slot.index===index&&slot.session).length} realizadas · {count} ejercicios registrados</p>
      <div className="actions">{[...new Set([...muscles.keys(),...actualMuscles.keys()])].map(muscle=><span className="chip" key={muscle}>{muscle} · {actualMuscles.get(muscle)||0}/{muscles.get(muscle)?.sets||0} series · {muscles.get(muscle)?.exercises.size||0} ejercicios previstos</span>)}</div>
      {slots.filter(slot=>slot.index===index).map(slot=><div className="list-row" key={slot.id}><span>{dateLabel(slot.date)} · {routines.find(routine=>routine.id===slot.routine)?.data.name||(slot.routine?'Rutina no disponible':'Descanso')}<small>{slot.session?'Completada':slot.date!==slot.original?'Reprogramada':slot.routine?'Pendiente':''}</small></span>
       {slot.session?<button className="button secondary" onClick={()=>openWorkout(slot.session.id)}>Ver sesión</button>:slot.routine&&<button className="button secondary" onClick={()=>go('calendario?fecha='+slot.date)}>Ver en calendario</button>}</div>)}
    </section>)}
   </div></details>
  </article>
  })}
  {edit&&<ProgramEditor row={edit} close={()=>setEdit(undefined)} onSave={data=>run(async()=>{await save('program',data,edit);setEdit(undefined)})} busy={busy}/>}
  {sharing&&<SendPlan kind="program" row={sharing} close={()=>setSharing(undefined)}/>}
  {confirm&&<Modal title="Eliminar programa" onClose={()=>setConfirm(undefined)}><p>Los entrenamientos históricos conservarán su copia del programa.</p>
   <button className="button secondary danger" disabled={busy} onClick={()=>run(async()=>{await remove('program',confirm);setConfirm(undefined)})}>Confirmar eliminación</button></Modal>}
 </>
}
function ProgramEditor({row,close,onSave,busy}:{row:Row;close:()=>void;onSave:(data:Data)=>void;busy:boolean}){
 const {store,go}=useApp()
 const routines:Row[]=(store.routine||[]).filter(routine=>!routine.data.archived)
 const [draft,setDraft]=useState(row.data)
 const weeks=draft.weeks as ProgramWeek[]
 const edit=(key:string,value:unknown)=>setDraft(previous=>({...previous,[key]:value}))
 const changeWeek=(index:number,patch:Partial<ProgramWeek>)=>edit('weeks',weeks.map((week,i)=>i===index?{...week,...patch}:week))
 const rotate=(index:number,offset:number)=>{
  const next=weeks.slice();[next[index],next[index+offset]]=[next[index+offset],next[index]];edit('weeks',next)
 }
 const duplicate=(index:number)=>edit('weeks',[...weeks.slice(0,index+1),{...weeks[index],slots:weeks[index].slots.map(slot=>({...slot,id:uuid(),date:undefined}))},...weeks.slice(index+1)])
 return <Modal title={row.revision?'Editar programa':'Crear programa'} onClose={close} wide><form className="form" onSubmit={event=>{event.preventDefault();onSave(draft)}}>
  <div className="form-grid">
   <Field label="Nombre"><input required maxLength={120} value={draft.name} onChange={event=>edit('name',event.target.value)}/></Field>
   <Field label="Fecha de inicio"><input type="date" value={draft.start||''} onChange={event=>edit('start',event.target.value)}/></Field>
   <Field label="Estado"><CustomSelect value={draft.status} onValueChange={value=>edit('status',value)} options={Object.entries(statuses).map(([value,label])=>({value,label}))}/></Field>
   <Field label="Objetivo"><input value={draft.objective||''} maxLength={400} onChange={event=>edit('objective',event.target.value)}/></Field>
   <Field label="Descripción"><textarea value={draft.description||''} maxLength={2400} onChange={event=>edit('description',event.target.value)}/></Field>
   <Field label="Notas privadas"><textarea value={draft.notes||''} maxLength={4000} onChange={event=>edit('notes',event.target.value)}/></Field>
  </div>
  {!routines.length&&<button type="button" className="button secondary" onClick={()=>go('rutinas')}>Crear una rutina primero</button>}
  {weeks.map((week,index)=><section className="beyond-inset stack" key={index}><div className="card-header"><h3>Semana {index+1}</h3><div className="actions">
    <button type="button" className="icon-button" aria-label={'Subir semana '+(index+1)} disabled={index===0} onClick={()=>rotate(index,-1)}><ArrowUp size={16}/></button>
    <button type="button" className="icon-button" aria-label={'Bajar semana '+(index+1)} disabled={index===weeks.length-1} onClick={()=>rotate(index,1)}><ArrowDown size={16}/></button>
    <button type="button" className="icon-button" aria-label={'Repetir semana '+(index+1)} disabled={weeks.length>=24} onClick={()=>duplicate(index)}><Copy size={16}/></button>
    <button type="button" className="icon-button danger" aria-label={'Quitar semana '+(index+1)} disabled={weeks.length===1} onClick={()=>edit('weeks',weeks.filter((_,i)=>i!==index))}><Trash2 size={16}/></button>
   </div></div>
   {week.slots.map((slot,i)=>{const change=(data:Partial<typeof slot>)=>changeWeek(index,{slots:week.slots.map(item=>item.id===slot.id?{...item,...data}:item)})
    return <div className="beyond-slot" key={slot.id}>
      <Field label={'Día de la sesión '+(i+1)}><CustomSelect value={String(slot.day)} onValueChange={value=>change({day:Number(value)})} options={weekdays.map((label,j)=>({value:String(j),label}))}/></Field>
      <Field label="Rutina"><CustomSelect value={slot.routine||''} onValueChange={value=>change({routine:value||null})}
       options={[{value:'',label:'Descanso'},...routines.map(routine=>({value:routine.id,label:routine.data.name}))]}/></Field>
      <button type="button" className="icon-button" aria-label="Adelantar sesión" disabled={i===0} onClick={()=>{
       const next=week.slots.slice();[next[i],next[i-1]]=[next[i-1],next[i]];changeWeek(index,{slots:next})
      }}><ArrowUp size={16}/></button>
      <button type="button" className="icon-button danger" aria-label="Quitar sesión" onClick={()=>changeWeek(index,{slots:week.slots.filter(item=>item.id!==slot.id)})}><Trash2 size={16}/></button>
    </div>
   })}
   <button type="button" className="button secondary" disabled={week.slots.length>=14}
    onClick={()=>changeWeek(index,{slots:[...week.slots,{id:uuid(),day:Math.min(week.slots.length,6),routine:null}]})}><Plus size={15}/> Añadir día</button>
   <details className="inline-details"><summary>Progresión manual y descarga</summary><label className="check"><input type="checkbox" checked={Boolean(week.deload)} onChange={event=>changeWeek(index,{deload:event.target.checked})}/> Semana de descarga</label>
    <div className="form-grid">{Object.entries(weekNames).map(([key,label])=><Field label={label} key={key}><DecimalInput label={label} value={week[key]}
     min={key==='kg'?-100:['reps','sets'].includes(key)?1:0} max={{kg:100,scale:200,sets:30,reps:1000,rest:3600}[key]} integer={['sets','reps','rest'].includes(key)} onValue={value=>changeWeek(index,{[key]:value})}/></Field>)}</div>
   </details>
  </section>)}
  <div className="actions"><button type="button" className="button secondary" disabled={weeks.length>=24} onClick={()=>edit('weeks',[...weeks,blankWeek()])}><Plus size={16}/> Añadir semana</button>
   <button className="button primary" disabled={busy}>Guardar programa</button></div>
 </form></Modal>
}
