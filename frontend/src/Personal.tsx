import {PrivatePhoto} from './services/PrivatePhoto'
import {useState} from 'react'
import {ArrowLeft,ArrowRight,CalendarDays,Camera,Copy,Dumbbell,Plus,Scale,Target,Trash2,Trophy} from 'lucide-react'
import {api,Data,dateLabel,Empty,Field,fold,groups,localDate,Modal,num,PageTitle,quantity,Row,shift,useAction,useApp,uuid} from './core'
import {Chart} from './Progress'
const headings=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom']
const measures=['Peso','Altura','Grasa corporal','Masa muscular','Cintura','Pecho','Cadera','Bíceps izquierdo','Bíceps derecho','Antebrazo izquierdo','Antebrazo derecho','Muslo izquierdo','Muslo derecho','Gemelo izquierdo','Gemelo derecho']
const categories=['Frontal','Lateral','Trasera','Personalizada']
const measurementUnit=(key:string)=>key==='Peso'||key==='Masa muscular'?'kg':key==='Grasa corporal'?'%':'cm'
const todayIn=(prefs:Data)=>localDate(new Date(),prefs.timezone)

export default function Personal({page}:{page:string}){
 return page==='calendario'?<Calendar/>:page==='evolucion'?<Body/>:<Goals/>
}

function Calendar(){
 const {store,prefs,go,openWorkout,authorize,save,remove}=useApp()
 const {run,busy}=useAction()
 const today=todayIn(prefs)
 const [selected,setSelected]=useState(()=>{const date=new URLSearchParams(location.search).get('fecha');return date&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&!isNaN(Date.parse(date))?date:today})
 const [view,setView]=useState('month')
 const [query,setQuery]=useState('')
 const [historyFilter,setHistoryFilter]=useState('all')
 const [limit,setLimit]=useState(25)
 const [planner,setPlanner]=useState(false)
 const [routine,setRoutine]=useState('')
 const [confirm,setConfirm]=useState<Row>(null)
 const sessions=store.analytics?.sessions||[]
 const records=store.analytics?.records||[]
 const workouts:Row[]=store.workout||[]
 const routines:Row[]=(store.routine||[]).filter((r:Row)=>!r.data.archived)
 const planned=(day:string)=>{
   const date=new Date(day+'T12:00Z')
   const explicit=(store.schedule||[]).filter((r:Row)=>r.data.date===day)
   const periodic=explicit.length?[]:routines.filter(r=>r.data.days?.includes((date.getUTCDay()+6)%7))
   return [...explicit.map((r:Row)=>({row:r,routine:routines.find(item=>item.id===r.data.routineId)})),...periodic.map(r=>({row:null,routine:r}))]
 }
 const activities=(day:string)=>{
   const list=sessions.filter((s:Data)=>s.date===day)
   const measurement=(store.measurement||[]).filter((r:Row)=>r.data.date===day)
   return {list,measurement,records:records.filter((r:Data)=>r.date===day),plans:planned(day)}
 }
 const first=view==='week'?selected:selected.slice(0,7)+'-01'
 const offset=(new Date(first+'T12:00Z').getUTCDay()+(prefs.firstDay==='Domingo'?0:6))%7
 const spanStart=shift(first,-offset)
 const move=(d:number)=>{
   if(view==='week'){setSelected(shift(selected,7*d));return}
   const date=new Date(selected.slice(0,7)+'-01T12:00Z');date.setUTCMonth(date.getUTCMonth()+d);setSelected(date.toISOString().slice(0,10))
 }
 const day=activities(selected)
 const history=[...sessions].reverse().filter((s:Data)=>fold(s.name).includes(fold(query))&&(historyFilter==='all'||(historyFilter==='cardio'?s.cardio||s.distance:!s.cardio&&!s.distance)))
 const monthCount=sessions.filter((s:Data)=>s.date.startsWith(selected.slice(0,7))).length
 const yearActivity=new Map<string,number>()
 sessions.forEach((s:Data)=>yearActivity.set(s.date,(yearActivity.get(s.date)||0)+1))
 const labels=prefs.firstDay==='Domingo'?['Dom',...headings.slice(0,6)]:headings
 return <>
  <PageTitle title="Calendario e historial" description="Consulta tu actividad y planifica próximas sesiones." action={<button className="button primary" onClick={()=>authorize()&&setPlanner(true)}><Plus size={16}/> Planificar</button>}/>
  <div className="toolbar">{Object.entries({month:'Mes',week:'Semana',list:'Agenda'}).map(([v,label])=><button key={v} className={'button '+(view===v?'primary':'secondary')} onClick={()=>setView(v)}>{label}</button>)}</div>
  <div className="calendar-summary"><strong>{monthCount} entrenos este mes</strong><span>● Hecho</span><span>● Planificado</span><span>● Récord</span></div>
  {view!=='list'&&<section className="panel page-panel"><div className="actions flush" style={{marginBottom:12}}><button className="icon-button" aria-label="Periodo anterior" onClick={()=>move(-1)}><ArrowLeft size={16}/></button><h3 style={{textTransform:'capitalize'}}>{new Intl.DateTimeFormat('es-ES',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(selected+'T12:00Z'))}</h3><div className="actions"><button className="button secondary" onClick={()=>setSelected(today)}>Hoy</button><button className="icon-button" aria-label="Periodo siguiente" onClick={()=>move(1)}><ArrowRight size={16}/></button></div></div><div className="calendar">{labels.map(d=><span key={d}>{d}</span>)}{Array.from({length:view==='week'?7:42},(_,i)=>{
   const date=shift(spanStart,i);const {list,measurement,plans,records}=activities(date)
   return <button key={date} aria-label={[dateLabel(date),list.length?'Entreno completado':'',plans.length?'Planificación':'',records.length?'Récord':''].filter(Boolean).join(' · ')} aria-pressed={selected===date} className={'day '+(selected===date?'selected ':'')+(date.slice(0,7)!==selected.slice(0,7)?'outside':'')} onClick={()=>setSelected(date)}><b>{Number(date.slice(8))}</b>{list.length>0&&<small>● <i>{list.some((s:Data)=>s.cardio||s.distance)?'Cardio':'Entreno'}</i></small>}{plans.length>0&&<small style={{color:plans.find(plan=>plan.routine?.data.color)?.routine.data.color||'#80b8f5'}}>● <i>{plans.some(p=>p.routine)?'Rutina':'Descanso'}</i></small>}{measurement.length>0&&<small style={{color:'#b599fb'}}>● <i>Medida</i></small>}{records.length>0&&<small style={{color:'#f4ab69'}}>● <i>Récord</i></small>}</button>
  })}</div></section>}
  <section className="panel page-panel"><h2>Actividad del {dateLabel(selected)}</h2>{view==='list'&&<Field label="Selecciona día"><input type="date" value={selected} onChange={e=>e.target.value&&setSelected(e.target.value)}/></Field>}<div className="stack">
   {day.plans.map((p,i)=><div className="list-row" key={p.row?.id||p.routine?.id||i}><CalendarDays size={16}/><span><b>{p.routine?.data.name||'Descanso'}</b><small>{p.row?'Planificación puntual':'Rutina semanal'}</small></span>{p.routine&&<button className="button primary" onClick={()=>go('entrenar?rutina='+p.routine.id)}>Iniciar</button>}{p.row&&<button className="icon-button danger" disabled={busy} aria-label="Quitar planificación" onClick={()=>run(()=>remove('schedule',p.row))}><Trash2 size={15}/></button>}</div>)}
   {day.list.map((s:Data)=><button className="list-row" key={s.id} onClick={()=>openWorkout(s.id)}><Dumbbell size={16}/><span>{s.name}</span><b>{s.sets} series</b></button>)}
   {day.measurement.map((r:Row)=><button className="list-row" key={r.id} onClick={()=>go('evolucion')}><Scale size={16}/><span>Registro corporal</span>{r.data.values?.Peso!=null&&<b>{num(r.data.values.Peso,1)} kg</b>}</button>)}
   {!!day.records.length&&<button className="list-row" onClick={()=>go('records')}><Trophy size={16}/><span>{day.records.length} récords en esta fecha</span></button>}
   {!day.plans.length&&!day.list.length&&!day.measurement.length&&!day.records.length&&<Empty icon={CalendarDays} title="Sin actividad para este día"/>}
  </div></section>
  <section className="panel page-panel"><h2>Historial de entrenamientos</h2><div className="toolbar"><input type="search" aria-label="Buscar entrenamientos" placeholder="Buscar por nombre" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Tipo de entrenamiento" value={historyFilter} onChange={e=>setHistoryFilter(e.target.value)}><option value="all">Todos</option><option value="strength">Fuerza</option><option value="cardio">Cardio</option></select></div><div className="stack">{history.slice(0,limit).map((s:Data)=><div className="list-row" key={s.id}><button className="text-button" onClick={()=>openWorkout(s.id)}>{s.name}</button><span><small>{dateLabel(s.date)} · {s.sets} series</small></span><button aria-label={'Duplicar '+s.name} className="icon-button" onClick={()=>go('entrenar?duplicar='+s.id)}><Copy size={15}/></button><button aria-label={'Eliminar '+s.name} className="icon-button danger" onClick={()=>setConfirm(workouts.find(r=>r.id===s.id))}><Trash2 size={15}/></button></div>)}{!history.length&&<Empty icon={Dumbbell} title="Sin entrenamientos registrados"/>}{history.length>limit&&<button className="button secondary" onClick={()=>setLimit(limit+25)}>Ver más sesiones</button>}</div></section>
  <section className="panel page-panel"><h2>Actividad de los últimos 12 meses</h2><p className="muted" style={{marginBottom:9}}>{[...yearActivity.keys()].filter(date=>date>=shift(today,-364)&&date<=today).length} días con entrenamientos</p><div className="activity-heatmap">{Array.from({length:365},(_,index)=>{
    const date=shift(today,index-364)
    const count=yearActivity.get(date)||0
    return <button key={date} style={count?{background:'color-mix(in srgb,var(--lime) '+Math.min(35+count*16,100)+'%,var(--raised))'}:undefined}
      aria-label={dateLabel(date)+': '+count+' sesiones'} title={dateLabel(date)+' · '+count+' sesiones'} tabIndex={date===selected||(!yearActivity.has(selected)&&index===364)?0:-1}
      onClick={()=>{setSelected(date);setView('month');window.scrollTo(0,0)}}/>
  })}</div></section>
  {planner&&<Modal title="Planificar un día" onClose={()=>setPlanner(false)}><form className="form" onSubmit={e=>{e.preventDefault();run(async()=>{await save('schedule',{date:selected,routineId:routine||null});setPlanner(false)})}}><Field label="Fecha"><input type="date" value={selected} required onChange={e=>setSelected(e.target.value)}/></Field><Field label="Actividad"><select value={routine} onChange={e=>setRoutine(e.target.value)}><option value="">Día de descanso</option>{routines.map(r=><option key={r.id} value={r.id}>{r.data.name}</option>)}</select></Field><button className="button primary" disabled={busy}>Guardar planificación</button></form></Modal>}
  {confirm&&<Modal title="Eliminar sesión" onClose={()=>setConfirm(null)}><p>Se eliminará «{confirm.data.name}» y se recalcularán tus estadísticas.</p><button className="button secondary danger" disabled={busy} onClick={()=>run(async()=>{await remove('workout',confirm);setConfirm(null)})}>Eliminar definitivamente</button></Modal>}
 </>
}

function Body(){
 const {store,prefs,authorize,save,remove,reload,notify}=useApp()
 const {run,busy}=useAction()
 const [tab,setTab]=useState('metrics')
 const [metric,setMetric]=useState('Peso')
 const [editing,setEditing]=useState<Row>(null)
 const [showPhoto,setShowPhoto]=useState<Data>(null)
 const [upload,setUpload]=useState(false)
 const [selected,setSelected]=useState<string[]>([])
 const [comparison,setComparison]=useState(false)
 const [slider,setSlider]=useState(50)
 const [filter,setFilter]=useState({from:'',to:'',category:''})
 const [deleting,setDeleting]=useState<Data>(null)
 const today=todayIn(prefs)
 const rows:Row[]=(store.measurement||[]).slice().sort((a:Row,b:Row)=>a.data.date.localeCompare(b.data.date))
 const allMeasures=[...new Set([...measures,...rows.flatMap(r=>Object.keys(r.data.values||{}))])]
 const points=rows.filter(r=>r.data.values?.[metric]!=null).map(r=>({date:r.data.date,value:r.data.values[metric],mean:undefined}))
 if(metric==='Peso')points.forEach((point,i)=>{
   const prior=points.slice(0,i+1).filter(p=>p.date>=shift(point.date,-6))
   if(prior.length>=2)point.mean=prior.reduce((sum,p)=>sum+p.value,0)/prior.length
 })
 const photos=(store.photos||[]).filter((p:Data)=>p.date>=filter.from&&(!filter.to||p.date<=filter.to)&&(!filter.category||p.category===filter.category))
 return <>
  <PageTitle title="Evolución física" description="Registra tus medidas y consulta cambios a lo largo del tiempo." action={<button className="button primary" onClick={()=>authorize()&&(tab==='metrics'?setEditing({id:uuid(),revision:0,data:{date:today,values:{}}}):setUpload(true))}><Plus size={16}/>{tab==='metrics'?'Registrar medida':'Subir fotografía'}</button>}/>
  <div className="toolbar"><button className={'button '+(tab==='metrics'?'primary':'secondary')} onClick={()=>setTab('metrics')}><Scale size={16}/> Medidas</button><button className={'button '+(tab==='photos'?'primary':'secondary')} onClick={()=>setTab('photos')}><Camera size={16}/> Fotografías</button></div>
  {tab==='metrics'?<>
   <section className="panel page-panel"><div className="card-header"><div><h2>Evolución de medidas</h2><p>{points.length>1?'Cambio entre primera y última medición · '+num(points.at(-1).value-points[0].value,2)+' '+measurementUnit(metric):'Valores registrados'}</p></div><select aria-label="Medida en gráfica" value={metric} onChange={e=>setMetric(e.target.value)}>{allMeasures.map(k=><option key={k}>{k}</option>)}</select></div><Chart rows={points} fields={metric==='Peso'?{value:'Peso (kg)',mean:'Media móvil 7 días'}:{value:metric+' ('+measurementUnit(metric)+')'}}/></section>
   <section className="panel page-panel"><h2>Historial de medidas</h2><div className="stack">{[...rows].reverse().map(r=><div className="list-row" key={r.id}><button className="text-button" onClick={()=>setEditing(r)}>{dateLabel(r.data.date)}</button><span>{Object.entries(r.data.values||{}).map(([k,v])=>k+' '+num(Number(v),2)+' '+measurementUnit(k)).join(' · ')||'Sin valores'}<small>{r.data.estimated?'Estimado':'Medido'}{r.data.notes?' · '+r.data.notes:''}</small></span><button className="icon-button danger" aria-label="Eliminar medición" onClick={()=>setDeleting({kind:'measurement',row:r})}><Trash2 size={15}/></button></div>)}{!rows.length&&<Empty icon={Scale} title="Todavía no hay medidas"/>}</div></section>
  </>:<section className="panel page-panel"><div className="toolbar"><input aria-label="Fotos desde" type="date" value={filter.from} onChange={e=>setFilter({...filter,from:e.target.value})}/><input aria-label="Fotos hasta" type="date" value={filter.to} onChange={e=>setFilter({...filter,to:e.target.value})}/><select aria-label="Perspectiva" value={filter.category} onChange={e=>setFilter({...filter,category:e.target.value})}><option value="">Todas las perspectivas</option>{categories.map(c=><option key={c}>{c}</option>)}</select><button className="button secondary" disabled={selected.length!==2} onClick={()=>setComparison(true)}>Comparar fotografías ({selected.length}/2)</button></div>{photos.length?<div className="tiles photo-grid">{photos.map((p:Data)=><article className="tile panel" key={p.id}><button className="photo-open" onClick={()=>setShowPhoto(p)} aria-label={'Ampliar foto del '+dateLabel(p.date)}><PrivatePhoto id={p.id} thumb alt={p.category+' del '+dateLabel(p.date)}/></button><span>{dateLabel(p.date)} · {p.category}</span><div className="actions flush"><label className="check"><input type="checkbox" checked={selected.includes(p.id)} disabled={selected.length===2&&!selected.includes(p.id)} onChange={e=>setSelected(e.target.checked?[...selected,p.id]:selected.filter(id=>id!==p.id))}/> Comparar</label><button className="icon-button danger" aria-label="Eliminar foto" onClick={()=>setDeleting({kind:'photo',row:p})}><Trash2 size={15}/></button></div></article>)}</div>:<Empty icon={Camera} title="Sin fotografías para mostrar">Las imágenes se guardan en tu espacio privado.</Empty>}</section>}
  {editing&&<MeasurementEditor row={editing} keys={allMeasures} busy={busy} close={()=>setEditing(null)} commit={(data:Data)=>run(async()=>{await save('measurement',data,editing);setEditing(null);notify('Medida guardada')})}/>}
  {upload&&<Modal title="Subir fotografía privada" onClose={()=>setUpload(false)}><form className="form" onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);run(async()=>{await api('/photos','POST',form);await reload();setUpload(false);notify('Fotografía guardada')})}}><Field label="Fecha"><input name="day" type="date" defaultValue={today} required/></Field><Field label="Perspectiva"><select name="category">{categories.map(c=><option key={c}>{c}</option>)}</select></Field><Field label="Imagen (JPG, PNG o WebP, hasta 10 MB)"><input name="file" type="file" accept="image/jpeg,image/png,image/webp" required/></Field><button className="button primary" disabled={busy}>Subir fotografía</button></form></Modal>}
  {showPhoto&&<Modal wide title={showPhoto.category+' · '+dateLabel(showPhoto.date)} onClose={()=>setShowPhoto(null)}><PrivatePhoto className="photo-view" id={showPhoto.id} alt={showPhoto.category}/><button className="button secondary" onClick={(e)=>e.currentTarget.previousElementSibling?.requestFullscreen?.()}>Pantalla completa</button></Modal>}
  {comparison&&<Modal wide title="Comparar fotografías" onClose={()=>setComparison(false)}><div className="compare"><PrivatePhoto id={selected[0]} alt="Primera foto"/><PrivatePhoto id={selected[1]} alt="Segunda foto" style={{clipPath:'inset(0 0 0 '+slider+'%)'}}/></div><input aria-label="Deslizador de comparación" type="range" min="0" max="100" value={slider} onChange={e=>setSlider(Number(e.target.value))}/></Modal>}
  {deleting&&<Modal title={deleting.kind==='photo'?'Eliminar fotografía':'Eliminar medición'} onClose={()=>setDeleting(null)}><p>Esta acción elimina el registro de tu historial.</p><button className="button secondary danger" disabled={busy} onClick={()=>run(async()=>{if(deleting.kind==='photo'){await api('/photos/'+deleting.row.id,'DELETE');setSelected(selected.filter(id=>id!==deleting.row.id));await reload()}else await remove('measurement',deleting.row);setDeleting(null)})}>Eliminar definitivamente</button></Modal>}
 </>
}
function MeasurementEditor({row,keys,busy,close,commit}:any){
 const [draft,setDraft]=useState(row.data)
 const [custom,setCustom]=useState('')
 const labels=[...new Set([...keys,...Object.keys(draft.values)])] as string[]
 return <Modal title={row.revision?'Editar medición':'Registrar medición'} wide onClose={close}><form className="form" onSubmit={e=>{e.preventDefault();commit(draft)}}><div className="form-grid"><Field label="Fecha"><input type="date" required value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})}/></Field><label className="check"><input type="checkbox" checked={Boolean(draft.estimated)} onChange={e=>setDraft({...draft,estimated:e.target.checked})}/> Valores estimados</label>{labels.map(key=><Field key={key} label={key+' ('+measurementUnit(key)+')'}><input type="number" step="any" min="0" value={draft.values[key]??''} onChange={e=>setDraft({...draft,values:{...draft.values,[key]:quantity(e.target.value)}})}/></Field>)}<Field label="Medida personalizada"><input value={custom} maxLength={70} onChange={e=>setCustom(e.target.value)}/></Field><button type="button" className="button secondary" disabled={!custom.trim()||labels.includes(custom.trim())} onClick={()=>{setDraft({...draft,values:{...draft.values,[custom.trim()]:null}});setCustom('')}}>Añadir campo</button><Field label="Notas"><textarea value={draft.notes||''} onChange={e=>setDraft({...draft,notes:e.target.value})}/></Field></div><button className="button primary" disabled={busy}>Guardar medición</button></form></Modal>
}

const metrics:Record<string,string>={weight:'Peso corporal',strength:'Fuerza (1RM estimado)',load:'Carga en un ejercicio',reps:'Repeticiones en un ejercicio',frequency:'Frecuencia semanal',sessions:'Número de entrenamientos',sets:'Series por grupo muscular',volume:'Volumen externo',measure:'Medida corporal',duration:'Duración de cardio (s)',distance:'Distancia (km)'}
function Goals(){
 const {store,exercises,prefs,authorize,save,remove}=useApp()
 const {run,busy}=useAction()
 const [editing,setEditing]=useState<Row>(null)
 const [deleting,setDeleting]=useState<Row>(null)
 const today=todayIn(prefs)
 const goals:Row[]=store.goal||[]
 function current(goal:Data){
   if(goal.manual)return goal.current
   const sessions=(store.analytics?.sessions||[]).filter((s:Data)=>s.date>=goal.date)
   const measurements=(store.measurement||[]).filter((r:Row)=>r.data.date>=goal.date).sort((a:Row,b:Row)=>a.data.date.localeCompare(b.data.date))
   const points=(store.analytics?.exercises[goal.exercise]||[]).filter((p:Data)=>p.date>=goal.date)
   const sum=(field:string)=>sessions.reduce((acc:number,s:Data)=>acc+(s[field]||0),0)
   if(goal.metric==='weight'||goal.metric==='measure')return measurements.map((r:Row)=>r.data.values?.[goal.metric==='weight'?'Peso':goal.measure]).filter((v:number)=>v!=null).at(-1)??goal.start
   if(['strength','load','reps'].includes(goal.metric))return points.length?Math.max(...points.map((p:Data)=>p[goal.metric==='strength'?'rm':goal.metric]||0)):goal.start
   if(goal.metric==='frequency')return sessions.filter((s:Data)=>s.date>=shift(today,-((new Date(today+'T12:00Z').getUTCDay()+(prefs.firstDay==='Domingo'?0:6))%7))).length
   if(goal.metric==='sessions')return sessions.length
   if(goal.metric==='sets')return sessions.reduce((acc:number,s:Data)=>acc+(s.muscles[goal.group]||0),0)
   return sum(goal.metric==='duration'?'cardio':goal.metric)
 }
 return <>
  <PageTitle title="Objetivos" description="Define metas y sigue su progreso a partir de tus registros." action={<button className="button primary" onClick={()=>authorize()&&setEditing({id:uuid(),revision:0,data:{name:'',metric:'sessions',date:today,start:0,target:10,current:0}})}><Plus size={16}/> Crear objetivo</button>}/>
  {goals.length?<div className="tiles">{goals.map(row=>{
   const g=row.data
   const actual=current(g)
   const value=g.target===g.start?(actual===g.target?100:0):Math.max(0,Math.min(100,(actual-g.start)/(g.target-g.start)*100))
   return <article className="panel tile" key={row.id}><div className="actions flush"><span className="stat-icon green"><Target size={18}/></span><span className="badge">{value>=100?'Alcanzado':g.due&&g.due<today?'Vencido':'En progreso'}</span></div><h3>{g.name}</h3><span className="muted">{metrics[g.metric]}{g.due?' · '+dateLabel(g.due):''}</span><progress className="goal-progress" value={value} max={100}/><b>{num(actual,2)} / {num(g.target,2)} · {num(value)} %</b>{g.notes&&<p className="muted">{g.notes}</p>}<div className="actions"><button className="button secondary" onClick={()=>setEditing(row)}>Editar</button><button aria-label="Eliminar objetivo" className="icon-button danger" onClick={()=>setDeleting(row)}><Trash2 size={15}/></button></div></article>
  })}</div>:<div className="panel"><Empty icon={Target} title="Aún no tienes objetivos">Crea una meta de frecuencia, fuerza, salud física o rendimiento.</Empty></div>}
  {editing&&<GoalEditor row={editing} exercises={exercises} busy={busy} close={()=>setEditing(null)} commit={(data:Data)=>run(async()=>{await save('goal',data,editing);setEditing(null)})}/>}
  {deleting&&<Modal title="Eliminar objetivo" onClose={()=>setDeleting(null)}><p>Se eliminará «{deleting.data.name}».</p><button className="button secondary danger" disabled={busy} onClick={()=>run(async()=>{await remove('goal',deleting);setDeleting(null)})}>Eliminar definitivamente</button></Modal>}
 </>
}
function GoalEditor({row,exercises,busy,close,commit}:any){
 const [draft,setDraft]=useState(row.data)
 const field=(key:string,value:any)=>setDraft((p:Data)=>({...p,[key]:value}))
 return <Modal title={row.revision?'Editar objetivo':'Crear objetivo'} onClose={close}><form className="form" onSubmit={e=>{e.preventDefault();commit(draft)}}><Field label="Nombre"><input required value={draft.name} onChange={e=>field('name',e.target.value)}/></Field><Field label="Métrica"><select value={draft.metric} onChange={e=>field('metric',e.target.value)}>{Object.entries(metrics).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></Field>
 {['strength','load','reps'].includes(draft.metric)&&<Field label="Ejercicio"><select required value={draft.exercise||''} onChange={e=>field('exercise',e.target.value)}><option value="">Selecciona un ejercicio</option>{exercises.map((ex:Data)=><option value={ex.id} key={ex.id}>{ex.name}</option>)}</select></Field>}
 {draft.metric==='sets'&&<Field label="Grupo muscular"><select required value={draft.group||''} onChange={e=>field('group',e.target.value)}><option value="">Selecciona un grupo</option>{groups.map(g=><option key={g}>{g}</option>)}</select></Field>}
 {draft.metric==='measure'&&<Field label="Medida corporal"><input list="measures" required value={draft.measure||''} onChange={e=>field('measure',e.target.value)}/><datalist id="measures">{measures.map(m=><option key={m} value={m}/>)}</datalist></Field>}
 <div className="form-grid"><Field label="Fecha inicial"><input required type="date" value={draft.date} onChange={e=>field('date',e.target.value)}/></Field><Field label="Fecha objetivo"><input type="date" min={draft.date} value={draft.due||''} onChange={e=>field('due',e.target.value)}/></Field>{Object.entries({start:'Valor inicial',target:'Valor objetivo',...(draft.manual?{current:'Valor actual'}:{})}).map(([key,label])=><Field label={label} key={key}><input required type="number" step="any" value={draft[key]??''} onChange={e=>field(key,quantity(e.target.value))}/></Field>)}</div><label className="check"><input type="checkbox" checked={Boolean(draft.manual)} onChange={e=>field('manual',e.target.checked)}/> Actualizar progreso manualmente</label><Field label="Notas"><textarea value={draft.notes||''} onChange={e=>field('notes',e.target.value)}/></Field><button className="button primary" disabled={busy}>Guardar objetivo</button></form></Modal>
}
