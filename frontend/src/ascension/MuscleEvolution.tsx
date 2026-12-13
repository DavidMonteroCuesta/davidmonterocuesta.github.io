import {memo,useEffect,useMemo,useRef,useState} from 'react'
import {ChartNoAxesCombined,Maximize2} from 'lucide-react'
import {CartesianGrid,Line,LineChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {dateLabel,Empty,Field,fold,groups,Modal,num,PageTitle,useApp,type Row} from '../core'
import CustomSelect from '../components/CustomSelect'
import {buildMuscleHistory,madridDate,metricHistory,metrics,type Metric,type MuscleLine} from './series'

const periods={month:'Último mes','3':'Últimos 3 meses','6':'Últimos 6 meses','12':'Último año',all:'Todo el historial',custom:'Periodo personalizado'}
const options=(items:Record<string,string>)=>Object.entries(items).map(([value,label])=>({value,label}))
const palette=['#a6d75b','#72b7ff','#f2a088','#c9a3ff','#61d8b8','#f2c65f','#ef90cb','#74d0e7']
const strokes=['','8 3','4 3','1 3','7 2 2 2']
const lineLimit=6
const units:Record<Metric,string>={load:'kg',average:'kg',volume:'kg × reps',effectiveVolume:'kg × reps',rm:'kg',reps:'reps',effective:'series'}
type LineData=MuscleLine&ReturnType<typeof metricHistory>
const format=(value:number,unit:string)=>num(value,1)+' '+unit

function monthOffset(today:string,months:number){
 const result=new Date(today+'T12:00Z')
 const day=result.getUTCDate()
 result.setUTCDate(1);result.setUTCMonth(result.getUTCMonth()-months)
 const limit=new Date(Date.UTC(result.getUTCFullYear(),result.getUTCMonth()+1,0)).getUTCDate()
 result.setUTCDate(Math.min(day,limit))
 return result.toISOString().slice(0,10)
}
function styleFor(key:string){
 let hash=0
 for(const char of key)hash=(Math.imul(hash,31)+char.charCodeAt(0))>>>0
 return {color:palette[hash%palette.length],dash:strokes[Math.floor(hash/palette.length)%strokes.length]}
}

export default function MuscleEvolution(){
 const {store,exercises,prefs}=useApp()
 const today=madridDate.format(new Date())
 const [metric,setMetric]=useState<Metric>('load')
 const [period,setPeriod]=useState('month')
 const [percent,setPercent]=useState(false)
 const [favoritesOnly,setFavoritesOnly]=useState(false)
 const [from,setFrom]=useState(monthOffset(today,1))
 const [to,setTo]=useState(today)
 const start=period==='all'?'':period==='custom'?from:monthOffset(today,period==='month'?1:Number(period))
 const end=period==='custom'?to||today:today
 const reversed=start>end
 const index=useMemo(()=>buildMuscleHistory(store.workout??[],exercises,prefs.formula),[store.workout,exercises,prefs.formula])
 const favorites=useMemo(()=>new Set((store.favorite??[]).map((row:Row)=>row.id)),[store.favorite])
 const panels=useMemo(()=>{
  const byGroup=new Map<string,LineData[]>()
  if(reversed)return byGroup
  for(const entry of index){
   if(favoritesOnly&&!favorites.has(entry.exercise))continue
   const history=metricHistory(entry,metric,start,end,percent)
   if(!history.points.length)continue
   const group=byGroup.get(entry.group)??[]
   group.push({...entry,...history})
   byGroup.set(entry.group,group)
  }
  return byGroup
 },[index,favorites,favoritesOnly,metric,start,end,percent,reversed])
 const order=[...new Set([...groups,...panels.keys()])]
 return <>
  <PageTitle title="Evolución muscular" description="Compara tus propios ejercicios según su grupo muscular principal."/>
  <section className="panel page-panel">
   <div className="form-grid">
    <Field label="Métrica"><CustomSelect value={metric} onValueChange={value=>setMetric(value as Metric)} options={options(metrics)}/></Field>
    <Field label="Periodo"><CustomSelect value={period} onValueChange={setPeriod} options={options(periods)}/></Field>
    <Field label="Visualización"><CustomSelect value={percent?'percent':'absolute'} onValueChange={value=>setPercent(value==='percent')}
     options={[{value:'absolute',label:'Valores absolutos'},{value:'percent',label:'Evolución porcentual'}]}/></Field>
    {period==='custom'&&<><Field label="Desde"><input type="date" value={from} onChange={event=>setFrom(event.target.value)}/></Field>
     <Field label="Hasta"><input type="date" value={to} onChange={event=>setTo(event.target.value)}/></Field></>}
   </div>
   <label className="check"><input type="checkbox" checked={favoritesOnly} onChange={event=>setFavoritesOnly(event.target.checked)}/> Solo favoritos</label>
   <p className="muted asc-chart-note">Los días sin registros quedan vacíos. Las métricas de carga excluyen asistencia, peso corporal sin lastre y cardio. En 1RM se aplican los límites de la fórmula de FORGE.</p>
   {percent&&<p className="muted">Cada línea empieza en su primer valor mayor que cero. Los datos anteriores quedan sin referencia porcentual.</p>}
   {reversed&&<p className="error" role="status">La fecha inicial debe ser anterior o igual a la final.</p>}
  </section>
  {!reversed&&!panels.size&&<div className="panel page-panel"><Empty icon={ChartNoAxesCombined} title="Sin ejercicios para esta métrica">Prueba con otro periodo o registra una serie completada compatible.</Empty></div>}
  {order.filter(group=>panels.has(group)).map(group=><MusclePanel key={group} name={group} lines={panels.get(group)} unit={units[metric]} percent={percent}/>)}
 </>
}

const MusclePanel=memo(function MusclePanel({name,lines,unit,percent}:{name:string;lines:LineData[];unit:string;percent:boolean}){
 const ref=useRef<HTMLElement>(null)
 const [reached,setReached]=useState(false)
 const [open,setOpen]=useState(true)
 const [expanded,setExpanded]=useState(false)
 const [selection,setSelection]=useState<string[]>()
 const [query,setQuery]=useState('')
 useEffect(()=>{
  if(!('IntersectionObserver' in window)){setReached(true);return}
  const observer=new IntersectionObserver(([entry])=>{
   if(entry.isIntersecting){setReached(true);observer.disconnect()}
  },{rootMargin:'180px'})
  if(ref.current)observer.observe(ref.current)
  return()=>observer.disconnect()
 },[])
 const matching=lines.filter(line=>!percent||line.hasBaseline)
 const shown=selection?matching.filter(line=>selection.includes(line.key)):matching.slice(0,4)
 const chosen=new Set(shown.map(line=>line.key))
 const legend=lines.filter(line=>fold(line.name+' '+line.convention).includes(fold(query)))
 const count=new Set(lines.map(line=>line.exercise)).size
 const title=name+' · '+count+(count===1?' ejercicio':' ejercicios')
 return <section ref={ref} className="panel page-panel asc-muscle">
  <div className="card-header asc-muscle-header">
   <button type="button" className="text-button" aria-expanded={open} onClick={()=>setOpen(!open)}><h2>{title}</h2><small>{open?'Plegar':'Desplegar'}</small></button>
   <button type="button" className="icon-button" disabled={!shown.length} aria-label={'Ampliar gráfica de '+name} onClick={()=>setExpanded(true)}><Maximize2 size={17}/></button>
  </div>
  {open&&<>
   {shown.length?(reached?<TrendChart lines={shown} unit={unit} percent={percent}/>:<div className="asc-chart-placeholder" aria-hidden="true"/>):
    <Empty icon={ChartNoAxesCombined} title={matching.length?'Selecciona una línea':'Sin referencia mayor que cero'}/>}
   <details className="inline-details asc-legend" open={lines.length<=6}><summary>Seleccionar líneas · {chosen.size}/{lineLimit}</summary>
    {lines.length>6&&<input type="search" aria-label={'Buscar líneas de '+name} placeholder="Buscar ejercicio" value={query} onChange={event=>setQuery(event.target.value)}/>}
    <div className="stack">{legend.map(line=>{
     const {color,dash}=styleFor(line.key)
     const checked=chosen.has(line.key)
     const available=!percent||line.hasBaseline
     return <label className="check asc-line-option" key={line.key}>
      <input type="checkbox" checked={checked} disabled={!available||!checked&&chosen.size>=lineLimit}
       onChange={event=>setSelection(event.target.checked?[...chosen,line.key]:[...chosen].filter(key=>key!==line.key))}/>
      <svg aria-hidden="true" width="23" height="10"><path d="M1 5h21" stroke={color} strokeWidth="3" strokeDasharray={dash}/></svg>
      <span><b>{line.name}</b>{line.convention&&<small>{line.convention}</small>}</span>
      <span className="asc-line-latest">{format(line.last,unit)}<small>{line.change==null?'Variación no disponible':(line.change>0?'+':'')+format(line.change,'%')}</small></span>
     </label>
    })}</div>
   </details>
  </>}
  {expanded&&shown.length>0&&<Modal wide title={title} onClose={()=>setExpanded(false)}>
   <TrendChart lines={shown} unit={unit} percent={percent} large/>
  </Modal>}
 </section>
})

function TrendChart({lines,unit,percent,large=false}:{lines:LineData[];unit:string;percent:boolean;large?:boolean}){
 const {openWorkout}=useApp()
 const [picked,setPicked]=useState('')
 const shownUnit=percent?'%':unit
 const points=useMemo(()=>{
  const byDate=new Map<string,{date:string;values:Record<string,number>;workouts:Set<string>}>()
  for(const line of lines)for(const point of line.points){
   if(point.value==null)continue
   const row=byDate.get(point.date)??{date:point.date,values:{},workouts:new Set<string>()}
   row.values[line.key]=point.value
   point.workouts.forEach(id=>row.workouts.add(id))
   byDate.set(point.date,row)
  }
  return [...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date))
 },[lines])
 const selected=points.find(p=>p.date===picked)||points.at(-1)
 if(!selected)return <Empty title="Sin registros representables"/>
 return <div className="asc-chart">
  <ResponsiveContainer width="100%" height={large?350:245} minWidth={0}>
   <LineChart data={points} margin={{top:8,right:12,bottom:3,left:0}}
    onClick={state=>{if(typeof state?.activeLabel==='string')setPicked(state.activeLabel)}}>
    <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 5"/>
    <XAxis dataKey="date" tickFormatter={dateLabel} minTickGap={23} tick={{fill:'var(--muted)',fontSize:11}}/>
    <YAxis width={47} unit={percent?' %':undefined} tick={{fill:'var(--muted)',fontSize:11}} allowDecimals={!['reps','series'].includes(shownUnit)}/>
    <Tooltip
      labelFormatter={value => dateLabel(String(value))}
      allowEscapeViewBox={{x:false,y:false}}
      wrapperStyle={{
        width:'min(250px, 100%)',
        maxWidth:'100%',
        pointerEvents:'none'
      }}
      contentStyle={{
        background:'var(--panel)',
        borderColor:'var(--line)',
        borderRadius:'8px',
        boxSizing:'border-box',
        whiteSpace:'normal',
        overflowWrap:'anywhere',
        fontSize:'12px'
      }}
      itemStyle={{
        whiteSpace:'normal',
        overflowWrap:'anywhere',
        lineHeight:1.4
      }}
      formatter={value =>
        typeof value==='number'
          ? format(value,shownUnit)
          : '—'
      }
    />
    {lines.map(line=>{
     const {color,dash}=styleFor(line.key)
     return <Line key={line.key} dataKey={row=>row.values[line.key]??null} name={line.name}
      type="linear" connectNulls stroke={color} strokeDasharray={dash} strokeWidth={2}
      isAnimationActive={false} dot={points.length>180?false:{r:2}} activeDot={{r:5}}/>
    })}
   </LineChart>
  </ResponsiveContainer>
  <div className="asc-point">
   <Field label="Registro en la gráfica"><CustomSelect value={selected.date} onValueChange={setPicked}
    options={points.map(point=>({value:point.date,label:dateLabel(point.date)}))}/></Field>
   <div className="actions">{[...selected.workouts].map((id,i)=><button type="button" key={id} className="button secondary" onClick={()=>openWorkout(id)}>
    Ver entrenamiento{selected.workouts.size>1?' '+(i+1):''}</button>)}</div>
  </div>
  <ul className="asc-point-values">{lines.filter(line=>selected.values[line.key]!=null).map(line=><li key={line.key}>{line.name} · {format(selected.values[line.key],shownUnit)}</li>)}</ul>
 </div>
}
