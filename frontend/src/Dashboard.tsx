import CustomSelect from './components/CustomSelect'
import {useEffect,useState} from 'react'
import {Activity,ArrowDown,ArrowRight,ArrowUp,CalendarDays,ChartNoAxesCombined,Check,Clock3,Dumbbell,Flame,ListChecks,Play,Scale,SlidersHorizontal,Target,Trophy,Users,Weight} from 'lucide-react'
import {dayFocus,DayIcon} from './dayFocus'
import './polish/day-focus.css'
import './polish/week-focus.css'
import {Area,AreaChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import StepsCard from './StepsCard'
import {stepsSupported} from './steps'
import {api,Data,dateLabel,Empty,fallback,localDate,Modal,num,Row,shift,useAction,useApp} from './core'

const moduleLabels:Record<string,string>={stats:'Estadísticas',volume:'Volumen de entrenamiento',next:'Próxima rutina',recent:'Actividad reciente',records:'Récords recientes',muscles:'Distribución muscular',goals:'Objetivos',weight:'Evolución del peso',trend:'Comparación entre periodos',improvement:'Progreso por ejercicio',community:'Comunidad',favorites:'Favoritos',...(stepsSupported()?{steps:'Pasos'}:{})}
const keys=Object.keys(moduleLabels)
const total=(rows:Data[],field:string)=>rows.reduce((sum,row)=>sum+(row[field]||0),0)
export default function Dashboard(){
 const {store,prefs,user,exercises,go,authorize,save,openWorkout}=useApp()
 const {run,busy}=useAction()
 const [feed,setFeed]=useState<Data[]>([])
 useEffect(()=>{
   let active=true
   setFeed([])
   if(user)api('/community/feed').then(items=>{if(active)setFeed(items.filter(item=>item.display!==user).slice(0,3))}).catch(()=>{})
   return()=>{active=false}
 },[user])
 const [custom,setCustom]=useState(false)
 const [range,setRange]=useState('7')
 const [modules,setModules]=useState<string[]>([])
 const [hidden,setHidden]=useState<string[]>([])
 const analytics=store.analytics||fallback
 const sessions=analytics.sessions as Data[]
 const today=localDate(new Date(),prefs.timezone)
 const weekday=(new Date(today+'T12:00Z').getUTCDay()+6)%7
 const week=shift(today,-((weekday+(prefs.firstDay==='Domingo'?1:0))%7))
 const thisWeek=sessions.filter(w=>w.date>=week&&w.date<=today)
 const thisMonth=sessions.filter(w=>w.date.startsWith(today.slice(0,7)))
 const previous=sessions.filter(w=>w.date>=shift(week,-7)&&w.date<week)
 const lastMonth=new Date(today.slice(0,7)+'-01T12:00:00Z')
 lastMonth.setUTCMonth(lastMonth.getUTCMonth()-1)
 const previousMonth=sessions.filter(w=>w.date.startsWith(lastMonth.toISOString().slice(0,7)))
 const physical=(store.measurement||[]).filter((r:Row)=>r.data.values?.Peso!=null).sort((a:Row,b:Row)=>a.data.date.localeCompare(b.data.date))
 const weight=physical.at(-1)?.data.values.Peso
 const active=store.workout?.find((r:Row)=>!r.data.ended)
 const schedules=(store.schedule||[]).filter((r:Row)=>r.data.date>=today&&r.data.routineId).map((r:Row)=>({...r.data,routine:(store.routine||[]).find((item:Row)=>item.id===r.data.routineId)})).filter((s:Data)=>s.routine)
 const recurrence=(store.routine||[]).filter((r:Row)=>!r.data.archived).flatMap((routine:Row)=>(routine.data.days||[]).map((day:number)=>({routine,date:shift(today,(day-weekday+7)%7)})))
 const next=[...schedules,...recurrence].filter(plan=>!sessions.some(session=>session.date===plan.date&&session.name===plan.routine.data.name)).sort((a,b)=>a.date.localeCompare(b.date))[0]
 const data=Array.from({length:Number(range)},(_,i)=>{
   const date=shift(today,i+1-Number(range))
   return {date,label:new Intl.DateTimeFormat('es-ES',{weekday:'short',timeZone:'UTC'}).format(new Date(date+'T12:00Z')).replace('.',''),volume:total(sessions.filter(s=>s.date===date),'volume')}
 })
 const order=[...(prefs.modules||[]),...keys.filter(key=>!prefs.modules?.includes(key))]
 const unit=prefs.units==='lb'?'lb':'kg'
 const weightText=(value:number)=>num(unit==='lb'?value*2.20462262:value,1)
 const stats=[
  {label:'Entrenos esta semana',value:num(thisWeek.length),suffix:'/ '+(prefs.weekly||4),icon:Dumbbell,detail:'Objetivo semanal',color:'green'},
  {label:'Volumen semanal',value:weightText(total(thisWeek,'volume')),suffix:unit,icon:Weight,detail:'Carga externa acumulada',color:'blue'},
  {label:'Series completadas',value:num(total(thisWeek,'sets')),suffix:'',icon:ListChecks,detail:'Series efectivas esta semana',color:'violet'},
  {label:'Tiempo de entrenamiento',value:num(total(thisWeek,'duration')/60),suffix:'min',icon:Clock3,detail:'Duración esta semana',color:'green'},
  {label:'Peso corporal',value:weight==null?'—':weightText(weight),suffix:unit,icon:Scale,detail:weight==null?'Sin registros todavía':'Última medición',color:'orange'},
 ]
 const counts:Data={}
 thisWeek.forEach(w=>Object.entries(w.muscles).forEach(([key,value])=>counts[key]=(counts[key]||0)+value))
 const streakDays=new Set(sessions.map(s=>s.date))
 let streak=0
 let cursor=streakDays.has(today)?today:shift(today,-1)
 while(streakDays.has(cursor)){streak++;cursor=shift(cursor,-1)}
 const components:Record<string,React.ReactNode>={
  steps:stepsSupported()?<StepsCard/>:null,
  stats:<div className="stat-grid">{stats.map(({label,value,suffix,icon:Icon,detail,color})=><button type="button" className="stat panel" onClick={()=>go(label==='Peso corporal'?'evolucion':'progreso')} key={label}><div className="stat-top"><span className={'stat-icon '+color}><Icon size={18}/></span><ArrowRight size={15} className="stat-arrow"/></div><span className="stat-label">{label}</span><div className="stat-number">{value} <small>{suffix}</small></div><div className="stat-detail">{detail}</div></button>)}</div>,
  volume:<section className="panel dashboard-panel volume-card"><div className="card-header"><div><h2>Volumen de entrenamiento</h2><p>Carga externa acumulada por día</p></div><CustomSelect aria-label="Periodo de volumen" value={range} onValueChange={setRange} options={[{value:"7",label:"Últimos 7 días"}, {value:"30",label:"Últimos 30 días"}]}/></div><div className="chart-wrap">
    <ResponsiveContainer width="100%" height={194}><AreaChart data={data} margin={{top:12,right:10,bottom:0,left:0}}><defs><linearGradient id="dashboardArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--lime)" stopOpacity={.3}/><stop offset="100%" stopColor="var(--lime)" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="var(--line)" strokeDasharray="4 5" vertical={false}/><XAxis dataKey={range==='7'?'label':'date'} minTickGap={23} tickLine={false} axisLine={false} tick={{fill:'var(--muted)',fontSize:11}}/><YAxis width={62} tickLine={false} axisLine={false} tick={{fill:'var(--muted)',fontSize:11}} domain={[0,data.some(d=>d.volume)?'auto':1000]} tickCount={5} tickFormatter={v=>weightText(v)+' '+unit}/>{data.some(d=>d.volume)&&<Tooltip contentStyle={{background:'var(--panel)',borderColor:'var(--line)',borderRadius:8}} formatter={(v:number)=>[weightText(v)+' '+unit,'Volumen']}/>}<Area type="monotone" dataKey="volume" stroke="var(--lime)" strokeWidth={2} fill="url(#dashboardArea)" isAnimationActive={false}/></AreaChart></ResponsiveContainer>
    {!data.some(d=>d.volume)&&<div className="chart-empty"><ChartNoAxesCombined size={19}/><span>Sin datos en este periodo</span></div>}
  </div></section>,
  next:<section className="panel dashboard-panel next-card"><div className="card-header"><div><h2>Próxima rutina</h2><p>Tu planificación de entrenamiento</p></div><div className="card-icon"><CalendarDays size={18}/></div></div>{next?<div className="next-routine"><strong>{next.routine.data.name}</strong><p>{next.date===today?'Hoy':next.date.split('-').reverse().join('/')}</p><button className="button secondary" onClick={()=>go('entrenar?rutina='+next.routine.id)}><Play size={15}/> Iniciar rutina</button></div>:<Empty icon={ClipboardIcon} title="Nada planificado">Programa una rutina para verla aquí.</Empty>}<button className="card-link" onClick={()=>go('calendario')}>Ver calendario <ArrowRight size={16}/></button></section>,
  recent:<section className="panel dashboard-panel"><div className="card-header"><div><h2>Actividad reciente</h2><p>Tus últimas sesiones registradas</p></div><button className="text-button" onClick={()=>go('calendario')}>Ver historial <ArrowRight size={15}/></button></div>{sessions.length?<div className="stack">{[...sessions].reverse().slice(0,3).map(s=><button className="list-row" key={s.id} onClick={()=>openWorkout(s.id)}><Dumbbell size={17}/><span><b>{s.name}</b><small>{s.date}</small></span><span>{num(s.sets)} series</span></button>)}</div>:<Empty icon={Activity} title="Aún no hay entrenamientos">Tu historial aparecerá al completar tu primera sesión.</Empty>}</section>,
  records:<section className="panel dashboard-panel"><div className="card-header"><div><h2>Récords recientes</h2><p>Tus mejores marcas</p></div><button className="icon-button" aria-label="Ver récords" onClick={()=>go('records')}><Trophy size={18}/></button></div>{analytics.records.length?<div className="stack">{analytics.records.slice(0,3).map((r,i)=><button className="list-row" key={i} onClick={()=>openWorkout(r.workout)}><Trophy size={17}/><span><b>{r.name}</b><small>{r.type}</small></span><b>{num(r.value,2)}</b></button>)}</div>:<Empty icon={Trophy} title="Sin récords todavía">Tus marcas se detectarán al guardar sesiones.</Empty>}</section>,
  muscles:<section className="panel dashboard-panel"><div className="card-header"><div><h2>Distribución muscular</h2><p>Series directas esta semana</p></div><Activity size={18}/></div>{Object.keys(counts).length?Object.entries(counts).sort((a,b)=>Number(b[1])-Number(a[1])).map(([key,v])=><div className="list-row" key={key}><span>{key}</span><b>{String(v)} series</b></div>):<Empty icon={Activity} title="Sin series registradas"/>}</section>,
  goals:<section className="panel dashboard-panel"><div className="card-header"><div><h2>Objetivos</h2><p>Sesiones de la semana</p></div><Target size={18}/></div><progress value={Math.min(thisWeek.length,prefs.weekly)} max={prefs.weekly}/><div className="stat-detail">{thisWeek.length} de {prefs.weekly} entrenamientos · Racha actual de {streak} días</div></section>,
  weight:<section className="panel dashboard-panel"><div className="card-header"><div><h2>Evolución del peso</h2><p>Últimas mediciones</p></div><Scale size={18}/></div>{physical.length?physical.slice(-4).reverse().map(r=><div className="list-row" key={r.id}><span>{r.data.date}</span><b>{weightText(r.data.values.Peso)} {unit}</b></div>):<Empty icon={Scale} title="Sin mediciones"/>}</section>,
  trend:<section className="panel dashboard-panel"><div className="card-header"><div><h2>Comparación entre periodos</h2><p>Frecuencia y carga externa</p></div><ChartNoAxesCombined size={18}/></div><div className="list-row"><span>Semana actual / anterior</span><b>{thisWeek.length} / {previous.length} sesiones</b></div><div className="list-row"><span>Mes actual / anterior</span><b>{thisMonth.length} / {previousMonth.length} sesiones</b></div><div className="list-row"><span>Volumen mensual actual / anterior</span><b>{weightText(total(thisMonth,'volume'))} / {weightText(total(previousMonth,'volume'))} {unit}</b></div><div className="list-row"><span>Duración acumulada este mes</span><b>{num(total(thisMonth,'duration')/60)} min</b></div></section>,
  improvement:<section className="panel dashboard-panel"><div className="card-header"><div><h2>Progreso por ejercicio</h2><p>Cambio desde la primera sesión comparable</p></div><Flame size={18}/></div>{Object.entries(analytics.exercises as Record<string,Data[]>).filter(([,p])=>p.length>1&&p[0].load>0).map(([id,p])=>({id,name:p[0].name,change:(p.at(-1).load/p[0].load-1)*100})).sort((a,b)=>b.change-a.change).slice(0,4).map(p=><button className="list-row" key={p.id} onClick={()=>go('progreso/'+p.id)}><span>{p.name}</span><b>{num(p.change,1)} %</b></button>)}{!Object.values(analytics.exercises as Record<string,Data[]>).some(p=>p.length>1&&p[0].load>0)&&<Empty icon={ChartNoAxesCombined} title="Sin sesiones comparables"/>}</section>,
 }
 const routineItems=next?.routine.data.exercises||[]
 const routineGroups=[...new Set(routineItems.map((item:Data)=>exercises.find(ex=>ex.id===item.exerciseId)?.group).filter(Boolean))]
 const routineSets=total(routineItems,'sets')
 const favorite=(store.favorite||[]).map((item:Row)=>({exercise:exercises.find(ex=>ex.id===item.id),points:analytics.exercises[item.id]||[]}))
   .find((item:Data)=>item.exercise&&item.points.some((point:Data)=>point.load>0))
 components.community=<section className="panel dashboard-panel"><div className="card-header"><div><h2>Comunidad</h2><p>Actividad compartida por tus amigos</p></div><button className="icon-button" aria-label="Abrir ranking" onClick={()=>go('ranking')}><Users size={17}/></button></div>{feed.length?<div className="stack">{feed.map((item,i)=><button className="list-row" key={i} onClick={()=>go('perfil/'+item.id)}><span><b>{item.display}</b><small>{item.text}</small></span><small>{dateLabel(item.date)}</small></button>)}</div>:<Empty icon={Users} title="Sin actividad compartida" action={<button className="text-button" onClick={()=>go('ranking/amigos')}>Ver amigos <ArrowRight size={14}/></button>}/>}</section>
 components.favorites=<section className="panel dashboard-panel"><div className="card-header"><div><h2>Progreso en favoritos</h2><p>{favorite?.exercise.name||'Carga máxima por sesión'}</p></div><button className="icon-button" aria-label="Ver ejercicios favoritos" onClick={()=>go(favorite?'progreso/'+favorite.exercise.id:'ejercicios')}><ChartNoAxesCombined size={17}/></button></div>{favorite?<ResponsiveContainer width="100%" height={140}><AreaChart data={favorite.points.slice(-15).map((p:Data)=>({...p,load:unit==='lb'?p.load*2.20462262:p.load}))}><XAxis dataKey="date" hide/><YAxis hide/><Tooltip labelFormatter={dateLabel}/><Area type="linear" dataKey="load" name={'Carga '+unit} stroke="var(--lime)" fill="var(--lime)" fillOpacity={.12} isAnimationActive={false}/></AreaChart></ResponsiveContainer>:<Empty icon={ChartNoAxesCombined} title="Sin marcas en favoritos">Marca un ejercicio como favorito y registra una sesión.</Empty>}</section>
 const visible=order.filter(k=>!(prefs.hidden||[]).includes(k))
 return <>
  <div className="dashboard-heading"><div><div className="day-title">{new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'long',timeZone:prefs.timezone}).format(new Date())}</div><h1>{user?'Hola, '+user:'Panel de entrenamiento'}</h1><p>{user?'Consulta tu actividad y planifica la próxima sesión.':'Consulta tu actividad y registra tu próxima sesión.'}</p></div><button className="button secondary" aria-label="Personalizar panel" onClick={()=>{setModules(order);setHidden(prefs.hidden||[]);setCustom(true)}}><SlidersHorizontal size={16}/> <span>Personalizar</span></button></div>
  <div className="dashboard-top">
   <section className="training-feature">
    <div className="feature-kicker"><Dumbbell size={15}/>{active?'Sesión activa':'Próximo entrenamiento'}</div>
    <h2>{active?.data.name||next?.routine.data.name||'Tu próxima sesión'}</h2>
    <p>{active?'Continúa registrando tus series.':next?[next.date===today?'Hoy':dateLabel(next.date),routineItems.length+' ejercicios',routineSets+' series',...routineGroups].join(' · '):'Inicia una sesión libre o sigue una rutina.'}</p>
    <button className="button primary" onClick={()=>active?openWorkout(active.id):go(next?'entrenar?rutina='+next.routine.id:'entrenar')}><Play size={16} fill="currentColor"/>{active?'Continuar entrenamiento':next?'Iniciar rutina':'Iniciar entrenamiento'}<ArrowRight size={16}/></button>
   </section>
   <section className="panel week-card">
    <div className="card-header"><div><h2>Actividad semanal</h2><p>{dateLabel(week)} – {dateLabel(shift(week,6))}</p></div><button className="icon-button" aria-label="Abrir calendario" onClick={()=>go('calendario')}><CalendarDays size={17}/></button></div>
    <div className="week-track">{Array.from({length:7},(_,i)=>{
      const date=shift(week,i)
      const done=thisWeek.some(session=>session.date===date)
      const day=(new Date(date+'T12:00Z').getUTCDay()+6)%7
      const explicit=store.schedule?.find((row:Row)=>row.data.date===date)
      const planned=explicit?Boolean(explicit.data.routineId):(store.routine||[]).some((r:Row)=>!r.data.archived&&r.data.days?.includes(day))
      const marker=done?'Completado':planned?'Planificado':'Sin entrenamiento'
      return <button key={date} title={marker} aria-label={dateLabel(date)+' · '+marker} onClick={()=>go('calendario?fecha='+date)}><span>{['L','M','X','J','V','S','D'][day]}</span><span className={'week-day '+(done?'done':planned?'planned':date===today?'today':'')}>{done?<DayIcon focus={dayFocus(thisWeek.filter(session=>session.date===date))} size={20}/>:planned?<Dumbbell size={14}/>:Number(date.slice(-2))}</span></button>
    })}</div>
    <div className="week-meta"><span className="week-summary">Objetivo semanal</span><strong>{thisWeek.length} / {prefs.weekly||4}</strong></div>
    <progress aria-label="Cumplimiento semanal" value={Math.min(thisWeek.length,prefs.weekly||4)} max={prefs.weekly||4}/>
   </section>
  </div>
  <div className="overview-title"><h2>Resumen de actividad</h2><span><CalendarDays size={14}/> Esta semana</span></div>
  <div className="dashboard-grid">{visible.map(k=><div className={'module module-'+k} key={k}>{components[k]}</div>)}</div>
  {custom&&<Modal title="Personalizar panel" onClose={()=>setCustom(false)}><div className="stack">{modules.map((key,i)=><div className="list-row" key={key}><label className="check"><input type="checkbox" checked={!hidden.includes(key)} onChange={()=>setHidden(hidden.includes(key)?hidden.filter(x=>x!==key):[...hidden,key])}/>{moduleLabels[key]}</label><button className="icon-button" disabled={!i} aria-label={'Subir '+moduleLabels[key]} onClick={()=>{const copy=[...modules];[copy[i],copy[i-1]]=[copy[i-1],copy[i]];setModules(copy)}}><ArrowUp size={15}/></button><button className="icon-button" disabled={i===modules.length-1} aria-label={'Bajar '+moduleLabels[key]} onClick={()=>{const copy=[...modules];[copy[i],copy[i+1]]=[copy[i+1],copy[i]];setModules(copy)}}><ArrowDown size={15}/></button></div>)}</div><button className="button primary" disabled={busy} onClick={()=>{if(!authorize())return;run(async()=>{await save('settings',{...prefs,modules,hidden},store.settings?.[0]||{id:'preferences',revision:0,data:{}});setCustom(false)})}}><Check size={16}/> Guardar cambios</button></Modal>}
 </>
}
const ClipboardIcon=CalendarDays
