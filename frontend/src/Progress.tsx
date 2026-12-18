import {RankJourney,RankSimulator} from './beyond/RankJourney'
import {RankTag} from './olympus/RankArt'
import {markLabel,rankInfo,ranks,type RankHome} from './olympus/model'
import {useRankedResource,useRankedSummary} from './olympus/service'
import CustomSelect, {selectOptions} from './components/CustomSelect'
import './polish/progress-periodo.css'
import './polish/progress-resumen.css'
import './polish/progress-filtros.css'
import './polish/muscle-colors.css'
import './polish/muscle-shape.css'
import './polish/muscle-volume.css'
import {useState} from 'react'
import MuscleFocus from './MuscleFocus'
import {Activity,ChartNoAxesCombined,Dumbbell,Layers,Repeat,Search,Trophy,Weight} from 'lucide-react'
import {Area,AreaChart,CartesianGrid,Line,LineChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {Data,Empty,fallback,dateLabel,localDate,num,PageTitle,shift,Sport,useApp,fold} from './core'

export function Chart({rows,fields,select}:{rows:Data[],fields:Record<string,string>,select?:(id:string)=>void}){
 if(!rows.length)return <Empty icon={ChartNoAxesCombined} title="Sin datos en este periodo"/>
 return <ResponsiveContainer width="100%" height={235}><LineChart data={rows} margin={{top:8,right:12,bottom:3,left:0}}>
  <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 5"/><XAxis dataKey="date" tickFormatter={dateLabel} minTickGap={20} tick={{fill:'var(--muted)',fontSize:11}}/><YAxis width={47} tick={{fill:'var(--muted)',fontSize:11}}/>
  <Tooltip labelFormatter={dateLabel} contentStyle={{background:'var(--panel)',borderColor:'var(--line)',borderRadius:8}}/>
  {Object.entries(fields).map(([field,label],index)=><Line key={field} dataKey={field} name={label} type="monotone" stroke={index===0?'var(--lime)':'#83bafb'} strokeWidth={2} dot={{r:3}} activeDot={{r:6,onClick:(_event:any,payload:any)=>select?.(payload.payload?.id)}} connectNulls isAnimationActive={false}/>)}
 </LineChart></ResponsiveContainer>
}
export function VolumeArea({rows,label,select}:{rows:Data[],label:string,select?:(id:string)=>void}){
 if(!rows.length)return <Empty icon={ChartNoAxesCombined} title="Sin datos en este periodo"/>
 return <ResponsiveContainer width="100%" height={220}><AreaChart data={rows} margin={{top:10,right:8,bottom:0,left:0}}>
  <defs><linearGradient id="progressVolumeArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--lime)" stopOpacity={.35}/><stop offset="100%" stopColor="var(--lime)" stopOpacity={0}/></linearGradient></defs>
  <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 5"/><XAxis dataKey="date" tickFormatter={dateLabel} minTickGap={24} tickLine={false} axisLine={false} tick={{fill:'var(--muted)',fontSize:11}}/><YAxis width={40} tickLine={false} axisLine={false} tick={{fill:'var(--muted)',fontSize:11}} tickFormatter={(v:number)=>v>=1000?(v/1000).toFixed(v%1000?1:0)+'k':String(v)}/>
  <Tooltip labelFormatter={dateLabel} contentStyle={{background:'var(--panel)',borderColor:'var(--line)',borderRadius:8}}/>
  <Area type="monotone" dataKey="volume" name={label} stroke="var(--lime)" strokeWidth={2.5} fill="url(#progressVolumeArea)" dot={false} activeDot={{r:7,onClick:(_event:any,payload:any)=>select?.(payload.payload?.id)}} isAnimationActive={false}/>
 </AreaChart></ResponsiveContainer>
}
const zones:Record<string,{group:string,front?:string,back?:string}> = {
 Pectorales:{group:'Pecho',front:'M49 49 67 43 75 54 74 77 51 73Z'},
 'Deltoides anteriores':{group:'Hombros',front:'M45 45 60 43 49 68 35 65Z'},
 'Deltoides laterales':{group:'Hombros',front:'M37 67 47 67 40 86 31 79Z',back:'M36 58 47 63 42 79 31 76Z'},
 'Deltoides posteriores':{group:'Hombros',back:'M43 46 58 44 55 58 43 65 35 61Z'},
 Bíceps:{group:'Bíceps',front:'M31 82 43 84 36 109 25 106Z'},
 Tríceps:{group:'Tríceps',back:'M30 80 43 79 36 108 24 106Z'},
 Antebrazos:{group:'Antebrazos',front:'M25 108 36 111 26 143 17 141Z',back:'M24 109 36 111 25 143 17 139Z'},
 Trapecios:{group:'Trapecios',back:'M64 39 75 42 75 79 56 56Z'},
 Dorsales:{group:'Espalda',back:'M54 77 67 82 61 119 51 106 48 81Z'},
 'Espalda media':{group:'Espalda',back:'M55 60 72 76 74 101 65 98 67 81 53 75Z'},
 'Zona lumbar':{group:'Espalda',back:'M66 101 75 103 75 126 60 126Z'},
 Abdominales:{group:'Abdominales',front:'M63 79 75 80 75 119 65 115Z'},
 Oblicuos:{group:'Abdominales',front:'M49 77 61 80 63 114 54 119 51 103Z'},
 Cuádriceps:{group:'Pierna',front:'M53 138 67 139 66 177 59 203 48 196 47 159Z'},
 Isquiotibiales:{group:'Pierna',back:'M49 150 66 150 66 178 59 202 48 197 47 163Z'},
 Glúteos:{group:'Pierna',back:'M54 127 75 129 74 143 67 155 51 150Z'},
 Aductores:{group:'Pierna',front:'M69 143 75 151 71 181 66 188Z'},
 Abductores:{group:'Pierna',front:'M49 123 61 122 51 140 46 160 45 142Z'},
 Gemelos:{group:'Pierna',front:'M49 212 59 212 59 231 54 262 46 262 45 237Z',back:'M48 211 59 210 61 232 55 252 47 251 44 230Z'}
}
// Suaviza polígonos (curvas Catmull-Rom) para que las zonas tengan formas orgánicas en vez de aristas rectas.
const bodyOutline="M66 34 62 43 42 45 33 60 26 91 17 136 12 156 19 161 28 148 42 116 49 87 49 107 53 120 44 142 44 180 47 203 43 229 46 264 40 277 59 279 60 263 64 227 62 204 72 174 75 151 78 174 88 204 86 227 90 263 91 279 110 277 104 264 107 229 103 203 106 180 106 142 97 120 101 107 101 87 108 116 122 148 131 161 138 156 133 136 124 91 117 60 108 45 88 43 84 34Z"
const smoothed=new Map<string,string>()
function smooth(d:string,k=1/7){
 const hit=smoothed.get(d)
 if(hit)return hit
 const n=(d.match(/-?\d+(?:\.\d+)?/g)||[]).map(Number)
 const p:[number,number][]=[]
 for(let i=0;i+1<n.length;i+=2)p.push([n[i],n[i+1]])
 if(p.length<3)return d
 const at=(i:number)=>p[(i+p.length)%p.length]
 let out='M'+p[0][0]+' '+p[0][1]
 for(let i=0;i<p.length;i++){
  const a=at(i-1),b=at(i),c=at(i+1),e=at(i+2)
  out+='C'+(b[0]+(c[0]-a[0])*k).toFixed(1)+' '+(b[1]+(c[1]-a[1])*k).toFixed(1)+' '+(c[0]-(e[0]-b[0])*k).toFixed(1)+' '+(c[1]-(e[1]-b[1])*k).toFixed(1)+' '+c[0]+' '+c[1]
 }
 out+='Z'
 smoothed.set(d,out)
 return out
}
function Anatomy({sessions}:{sessions:Data[]}){
 const {exercises,go,store,prefs}=useApp()
 const [selected,setSelected]=useState('Pectorales')
 const counts:Data={}
 const indirect:Data={}
 for(const s of sessions){
  Object.entries(s.muscles).forEach(([k,v])=>counts[k]=(counts[k]||0)+v)
  Object.entries(s.indirect).forEach(([k,v])=>indirect[k]=(indirect[k]||0)+v)
 }
 const group=zones[selected].group
 const summary=useRankedSummary()
 // Rango competitivo real del grupo (mismo dato que la pestaña Competir: puntos del modo absoluto).
 const scoreOf=(name:string)=>summary?.scores.find(item=>item.scope==='muscle'&&item.subject===name)
 const paint=(name:string)=>{
  const score=scoreOf(name)
  return score&&score.rank>0?'color-mix(in srgb,'+rankInfo(score.rank).color+' 82%,var(--panel))':'color-mix(in srgb,var(--text) 9%,var(--raised))'
 }
 const present=[...new Map([...new Set(Object.values(zones).map(zone=>zone.group))].flatMap(name=>{
  const score=scoreOf(name)
  return score&&score.rank>0?[[rankInfo(score.rank).tier,rankInfo(score.rank)] as const]:[]
 })).values()]
 const groupScore=scoreOf(group)
 const groupInfo=groupScore&&groupScore.rank>0?rankInfo(groupScore.rank):null
 const scoped=exercises.filter(ex=>ex.group===group)
 const render=(view:'front'|'back')=><svg key={view} viewBox="0 0 150 290" aria-label={view==='front'?'Vista frontal':'Vista posterior'}>
  <defs><linearGradient id={'muscle-shine-'+view} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".26"/><stop offset=".55" stopColor="#fff" stopOpacity="0"/><stop offset="1" stopColor="#000" stopOpacity=".24"/></linearGradient><linearGradient id={'body-shade-'+view} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#000" stopOpacity=".3"/><stop offset=".3" stopColor="#000" stopOpacity="0"/><stop offset=".7" stopColor="#000" stopOpacity="0"/><stop offset="1" stopColor="#000" stopOpacity=".3"/></linearGradient></defs>
  <path d="M68 30 82 30 83 44 67 44Z" fill="var(--raised)" stroke="var(--line)" strokeWidth="1.5"/>
  <ellipse cx="75" cy="21" rx="13" ry="17" fill="var(--raised)" stroke="var(--line)" strokeWidth="1.5"/>
  <path d={smooth(bodyOutline,1/9)} fill="var(--raised)" stroke="var(--line)" strokeWidth="2"/>
  <path d={smooth(bodyOutline,1/9)} fill={'url(#body-shade-'+view+')'} stroke="none" pointerEvents="none"/>
  {Object.entries(zones).filter(([,z])=>z[view]).map(([label,z])=><g key={label} role="button" aria-label={label} aria-pressed={selected===label} tabIndex={0} style={{outline:'none'}} onClick={()=>setSelected(label)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(label)}}} fill={paint(z.group)}><title>{label}</title><path className="muscle" d={smooth(z[view])}/><path className="muscle" transform="translate(150 0) scale(-1 1)" d={smooth(z[view])}/><path className="muscle-shine" fill={'url(#muscle-shine-'+view+')'} d={smooth(z[view])}/><path className="muscle-shine" fill={'url(#muscle-shine-'+view+')'} transform="translate(150 0) scale(-1 1)" d={smooth(z[view])}/></g>)}
  <g className="anatomy-line" aria-hidden="true"><path d={view==='front'?'M75 44V120':'M75 40V128'}/><path d={view==='front'?'M74 45Q62 41 50 46M52 74Q63 79 74 77M64 91H75M65 102H75M66 112H75M52 79 56 83M51 85 55 89M51 91 55 95M55 143Q60 165 56 195M49 200Q54 205 59 200':'M56 62Q62 76 58 90M52 82Q58 100 62 118M62 128Q68 140 66 152M57 152 57 195M52 214Q53 235 52 250'}/><path transform="translate(150 0) scale(-1 1)" d={view==='front'?'M74 45Q62 41 50 46M52 74Q63 79 74 77M64 91H75M65 102H75M66 112H75M52 79 56 83M51 85 55 89M51 91 55 95M55 143Q60 165 56 195M49 200Q54 205 59 200':'M56 62Q62 76 58 90M52 82Q58 100 62 118M62 128Q68 140 66 152M57 152 57 195M52 214Q53 235 52 250'}/></g>
 </svg>
 const latest=sessions.filter(s=>s.muscles[group]).at(-1)
 return <section className="panel page-panel"><h2>Mapa muscular</h2><p className="muted" style={{marginBottom:12}}>Cada zona muestra el rango competitivo de su grupo muscular, el mismo de la sección Competir. Selecciona una zona para explorar su grupo.</p><div className="muscle-layout"><div className="anatomy-wrap"><div className="anatomy">{render('front')}{render('back')}</div><div className="muscle-legend" role="list" aria-label="Rangos competitivos de tus grupos">{present.length?present.map(info=><span role="listitem" className="muscle-chip" key={info.tier} style={{'--rank-color':info.color} as React.CSSProperties}>{ranks.find(r=>r[0]===info.tier)?.[1]}</span>):<small>Sin rango competitivo todavía: registra marcas válidas en días distintos.</small>}</div></div><div className="stack"><CustomSelect aria-label="Zona muscular" value={selected} onValueChange={setSelected} options={selectOptions(Object.keys(zones))}/><h3>{selected} · {group}</h3>{groupInfo?<RankTag score={groupScore}/>:<span className="muted">Sin rango competitivo</span>}{groupInfo&&groupScore&&<span className="muted">{groupInfo.next?Math.max(0,Math.ceil(groupInfo.next-groupScore.points))+' pts para la siguiente división':'Rango máximo alcanzado'}</span>}<span className="muted">{counts[group]||0} series directas · {indirect[group]||0} indirectas</span><span className="muted">Última sesión en el periodo: {latest?dateLabel(latest.date):'—'}</span>{prefs.muscleGoals?.[group]>0&&<span className="muted">Objetivo semanal · {prefs.muscleGoals[group]} series</span>}{scoped.slice().sort((a,b)=>(store.analytics?.exercises[b.id]?.length||0)-(store.analytics?.exercises[a.id]?.length||0)).slice(0,5).map(ex=><button className="list-row" key={ex.id} onClick={()=>go('progreso/'+ex.id)}><span>{ex.name}</span><small>{store.analytics?.exercises[ex.id]?.length||0} sesiones</small></button>)}</div></div></section>
}
export default function Progress({page,id}:{page:string,id?:string}){
 const {store,exercises,prefs,go,openWorkout}=useApp()
 const [period,setPeriod]=useState('30')
 const [custom,setCustom]=useState({from:'',to:''})
 const [query,setQuery]=useState('')
 const [metric,setMetric]=useState('all')
 const [recordLimit,setRecordLimit]=useState(40)
 const [chart,setChart]=useState('load')
 const [repsTarget,setRepsTarget]=useState('10')
 const analytics=store.analytics||fallback
 const today=localDate(new Date(),prefs.timezone)
 const since=period==='all'?'':period==='custom'?custom.from:shift(today,1-Number(period))
 const to=period==='custom'?custom.to||today:today
 const within=(r:Data)=>r.date>=since&&r.date<=to
 const sessions=analytics.sessions.filter(within)
 const points=(analytics.exercises[id]||[]).filter(within)
 const ex=exercises.find(item=>item.id===id)
 const sum=(field:string)=>sessions.reduce((acc:number,s:Data)=>acc+(s[field]||0),0)
 const records=analytics.records.filter((r:Data)=>within(r)&&(metric==='all'||r.type.startsWith(metric))&&fold(r.name).includes(fold(query)))
 const weightUnit=prefs.units==='lb'?'lb':'kg'
 const weight=(kg:number)=>prefs.units==='lb'?kg*2.20462262:kg
 const chartFields:Record<string,string>={load:'Mejor carga ('+weightUnit+')',reps:'Mejor serie (reps)',volume:'Volumen ('+weightUnit+')',rm:'1RM estimado ('+weightUnit+')',atReps:'Carga a las mismas repeticiones',duration:'Duración (s)',distance:'Distancia (km)',left:'Volumen izquierdo',right:'Volumen derecho'}
 const recordMode=page==='records'
 const comparable=points.filter((p:Data)=>p.load>0&&p.mode===points.at(-1)?.mode)
 const trends=[['load','Fuerza'],['volume','Volumen'],['distance','Distancia'],['duration','Duración']].flatMap(([key,label])=>{
   const range=points.filter((p:Data)=>p[key]>0&&p.mode===points.at(-1)?.mode).slice(-(prefs.trendSamples||3))
   if(range.length<(prefs.trendSamples||3))return []
   const change=(range.at(-1)[key]/range[0][key]-1)*100
   const threshold=prefs.trendThreshold||5
   return [{label,change,trend:change>=threshold?'En aumento':change<=-threshold?'En descenso':'Estable'}]
 })
 const change=comparable.length>1?(comparable.at(-1).load/comparable[0].load-1)*100:null
 return <>
  <PageTitle title={recordMode?'Récords personales':ex?.name||'Progreso'} description={recordMode?'Marcas calculadas a partir de tus series guardadas.':ex?ex.group+' · '+ex.equipment:'Consulta tu rendimiento, frecuencia y distribución muscular.'} action={ex&&<button className="button secondary" onClick={()=>go('progreso')}>Progreso global</button>}/>
  <div className="period-chips" role="group" aria-label="Periodo rápido">{[['7','7 d'],['30','30 d'],['90','3 m'],['365','1 año'],['all','Todo']].map(([value,label])=><button key={value} type="button" className="chip" aria-pressed={period===value} onClick={()=>setPeriod(value)}>{label}</button>)}</div>
  <div className="toolbar progress-filters"><CustomSelect aria-label="Periodo" value={period} onValueChange={setPeriod} options={Object.entries({'7':'Últimos 7 días','30':'Últimos 30 días','90':'Últimos 90 días','183':'Últimos 6 meses','365':'Último año',all:'Historial completo',custom:'Intervalo personalizado'}).map(([v,label])=>({value:String(v),label:String(label)}))}/>{period==='custom'&&<><input aria-label="Desde" type="date" value={custom.from} onChange={e=>setCustom({...custom,from:e.target.value})}/><input aria-label="Hasta" type="date" value={custom.to} onChange={e=>setCustom({...custom,to:e.target.value})}/></>}
  {!recordMode&&<CustomSelect aria-label="Ver ejercicio" value={id||''} onValueChange={next=>go('progreso'+(next?'/'+next:''))} options={[{value:"",label:"Todos los ejercicios"}, ...exercises.map(e=>({value:String(e.id),label:String(e.name)}))]}/>}</div>
  {recordMode?<section className="panel page-panel"><div className="toolbar"><input type="search" aria-label="Buscar récords" placeholder="Buscar por ejercicio" value={query} onChange={e=>setQuery(e.target.value)}/><CustomSelect aria-label="Tipo de récord" value={metric} onValueChange={setMetric} options={['all','Carga','Repeticiones','Volumen','1RM estimado','Duración','Distancia','Menor asistencia'].map(v=>({value:String(v),label:String(v==='all'?'Todos los récords':v)}))}/></div>{records.length?<div className="stack">{records.slice(0,recordLimit).map((r:Data,i:number)=><button className="list-row" key={i} onClick={()=>openWorkout(r.workout)}><Trophy size={17}/><span><b>{r.name}</b><small>{r.type} · {dateLabel(r.date)}</small></span><b>{num(r.value,2)}</b></button>)}{records.length>recordLimit&&<button className="button secondary" onClick={()=>setRecordLimit(recordLimit+40)}>Ver más récords</button>}</div>:<Empty icon={Trophy} title="Sin récords en este periodo">Las marcas aparecerán al finalizar entrenamientos con series compatibles.</Empty>}</section>:ex?<>
   <section className="panel page-panel"><div className="card-header"><div className="tile-title"><Sport exercise={ex}/><div><h2>Historial de rendimiento</h2><p>{points.length} sesiones{change!==null?' · Cambio de carga '+num(change,1)+' %':''}{points.length?' · Última sesión '+dateLabel(points.at(-1).date):''}</p></div></div><CustomSelect aria-label="Métrica del gráfico" value={chart} onValueChange={setChart} options={Object.entries({...chartFields,both:'Comparación entre lados'}).map(([k,v])=>({value:String(k),label:String(v)}))}/></div>
   {chart==='atReps'&&<FieldForReps value={repsTarget} setValue={setRepsTarget}/>}
   <Chart rows={points.map((p:Data)=>({...p,load:weight(p.load),volume:weight(p.volume),rm:weight(p.rm),atReps:p.atReps?.[repsTarget]!=null?weight(p.atReps[repsTarget]):null}))} fields={chart==='both'?{left:chartFields.left,right:chartFields.right}:{[chart]:chartFields[chart]}} select={openWorkout}/>{chart==='rm'&&<p className="muted">Estimación {prefs.formula} para series de hasta 10 repeticiones con una carga compatible.</p>}</section>
   {trends.length>0&&<section className="panel page-panel"><h2>Tendencias</h2><p className="muted" style={{marginBottom:8}}>Cambio entre la primera y última de {prefs.trendSamples||3} sesiones compatibles. Umbral del {prefs.trendThreshold||5} %.</p><div className="stack">{trends.map(t=><div className="list-row" key={t.label}><span>{t.label} · {t.trend}</span><b>{num(t.change,1)} %</b></div>)}</div></section>}
   {!!points.length&&<section className="panel page-panel"><h2>Sesiones</h2><div className="stack">{[...points].reverse().slice(0,50).map((p:Data)=><button className="list-row" key={p.id} onClick={()=>openWorkout(p.id)}><span>{dateLabel(p.date)}<small>{p.sets} series · {p.reps} reps en la mejor serie</small></span><b>{num(weight(p.load),1)} {weightUnit}</b></button>)}</div></section>}
   <ExerciseRankHistory exercise={ex.sharedExercise||ex.id}/>
  </>:<>
   <section className="progress-summary" aria-label="Resumen del periodo">
    <article className="panel summary-hero"><span className="summary-icon" aria-hidden="true"><Dumbbell size={22}/></span><div><span className="muted">Entrenamientos</span><b className="stat-number">{sessions.length}</b></div><div className="summary-side"><span className="muted">Duración media</span><b>{sessions.length?num(sum('duration')/sessions.length/60,1)+' min':'—'}</b></div></article>
    <div className="summary-grid">{([['Volumen externo',num(weight(sum('volume')),1)+' '+weightUnit,Weight],['Series efectivas',sum('sets'),Layers],['Repeticiones',sum('reps'),Repeat]] as [string,string|number,any][]).map(([k,v,Icon])=><article className="panel summary-card" key={k}><header><Icon size={15} aria-hidden="true"/>{k}</header><b className="stat-number">{v}</b></article>)}</div>
   </section>
   <section className="panel page-panel"><h2>Volumen por sesión</h2><VolumeArea rows={sessions.map((s:Data)=>({...s,volume:weight(s.volume)}))} label={'Volumen ('+weightUnit+')'} select={openWorkout}/></section><MuscleFocus sessions={sessions}/>
  </>}
 </>
}

function FieldForReps({value,setValue}:{value:string,setValue:(v:string)=>void}){return <label className="check muted">Repeticiones <input type="number" min={1} max={100} value={value} onChange={event=>setValue(event.target.value)}/></label>}

function ExerciseRankHistory({exercise}:{exercise:string}){
 const {go}=useApp()
 const summary=useRankedSummary()
 const rule=summary?.rules.find(item=>item.exercise===exercise)
 const score=summary?.scores.find(item=>item.scope==='exercise'&&item.subject===exercise)
 const [open,setOpen]=useState(false)
 const history=useRankedResource<{timeline:{date:string;points:number;rank:number}[];events:RankHome['events']}>(
   'forge_ranked_exercise_history',{p_exercise:exercise},Boolean(rule&&open))
 if(!rule)return null
 const points=history.data?.timeline||[]
 return <section className="panel page-panel">
  <div className="card-header"><h2>Evolución competitiva</h2><RankTag score={score} provisional={rule.calibration==='provisional'}/></div>
  <RankJourney score={score} calibration={rule.calibration}/>
  {rule.model&&<RankSimulator exercise={exercise} model={rule.model}/>}
  {score?.record&&<p className="muted">Mejor serie válida · {markLabel(score.record)}</p>}
  <details className="inline-details" onToggle={event=>setOpen(event.currentTarget.open)}>
   <summary>Ver puntuación y ascensos</summary>
   {history.error&&<p className="error" role="alert">{history.error}</p>}
   {!history.data&&!history.error&&open&&<p role="status">Cargando evolución…</p>}
   {!!points.length&&<Chart rows={points} fields={{points:'Puntuación competitiva'}}/>}
   {history.data&&!points.length&&<p className="muted">Aún faltan marcas compatibles registradas en días distintos.</p>}
   {history.data?.events.map(event=><div className="list-row" key={event.id}>
    <span>{dateLabel(event.captured.slice(0,10))}<small>{rankInfo(event.before_rank).label} → {rankInfo(event.after_rank).label}</small></span><b>{event.after_points} pts</b>
   </div>)}
   <button className="button secondary" onClick={()=>go('ranking/rangos')}>Ver todos mis rangos</button>
  </details>
 </section>
}
