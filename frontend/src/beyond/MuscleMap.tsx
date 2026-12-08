import {useMemo,useState} from 'react'
import {dateLabel,Field,localDate,num,PageTitle,shift,useApp} from '../core'
import CustomSelect from '../components/CustomSelect'
import {RankTag} from '../olympus/RankArt'
import {rankInfo} from '../olympus/model'
import {useRankedSummary} from '../olympus/service'
import {anatomyRegions,FigurePicker,muscleStats,regionTitle,type Region} from './anatomy'
import {programSchedule} from './programModel'

const modes={rank:'Rango competitivo',volume:'Volumen directo',frequency:'Frecuencia',progress:'Progreso de series',last:'Último entrenamiento',
 plan:'Planificación',coverage:'Cobertura competitiva'}
const periods={week:'Esta semana','7':'Últimos 7 días','30':'Últimos 30 días','90':'Últimos 90 días',custom:'Personalizado'}
const options=(items:Record<string,string>)=>Object.entries(items).map(([value,label])=>({value,label}))
const days=(start:string,end:string)=>Math.floor((Date.parse(end)-Date.parse(start))/86400000)
export default function MuscleMap({compact=false}:{compact?:boolean}){
 const {store,prefs,exercises,go}=useApp()
 const ranked=useRankedSummary()
 const today=localDate(new Date(),prefs.timezone)
 const [mode,setMode]=useState(compact?'rank':'volume')
 const [period,setPeriod]=useState('30')
 const [custom,setCustom]=useState({from:shift(today,-29),to:today})
 const [selected,setSelected]=useState<Region>('mid-chest')
 const end=period==='custom'?custom.to||today:today
 const offset=(new Date(today+'T12:00Z').getUTCDay()+6)%7
 const raw=period==='custom'?custom.from||end:shift(end,period==='week'?-offset:1-Number(period))
 const start=raw>end?end:raw
 const stats=useMemo(()=>muscleStats(store.analytics?.sessions||[],start,end,shift(start,-days(start,end)-1),shift(start,-1)),[store.analytics,start,end])
 const planned=useMemo(()=>{
  const byGroup=new Map<string,number>()
  for(const slot of programSchedule((store.program||[]).filter(row=>row.data.status==='active'),store.workout).filter(item=>!item.session&&item.date>=today&&item.date<=shift(today,13))){
   const routine=(store.routine||[]).find(row=>row.id===slot.routine)
   for(const group of new Set<string>((routine?.data.exercises||[]).map(entry=>exercises.find(exercise=>exercise.id===entry.exerciseId)?.group).filter(Boolean)))
    byGroup.set(group,(byGroup.get(group)||0)+1)
  }
  return byGroup
 },[store.program,store.routine,store.workout,exercises,today])
 const colors=Object.fromEntries(Object.entries(anatomyRegions).map(([id,[,group]])=>{
   const score=ranked?.scores.find(item=>item.scope==='muscle'&&item.subject===group)
   const stat=stats[group]
   const heat=(amount:number)=>amount?('color-mix(in srgb,var(--lime) '+Math.max(20,Math.min(96,amount))+'%,var(--raised))'):'var(--line)'
   const tint=mode==='rank'?score?rankInfo(score.rank).color:'var(--line)':
      mode==='coverage'?score?.official?'var(--lime)':score?'#ca9852':'var(--line)':
      mode==='volume'?heat(stat.series*3):mode==='frequency'?heat(stat.frequency*10):
      mode==='plan'?heat((planned.get(group)||0)*18):mode==='last'?stat.last?heat(Math.max(5,100-7*days(stat.last,end))):'var(--line)':
      stat.change==null?'var(--line)':stat.change<0?'#ab7889':heat(20+stat.change)
   return [id,tint]
 }))
 const [name,group]=anatomyRegions[selected]
 const score=ranked?.scores.find(item=>item.scope==='muscle'&&item.subject===group)
 const statsFor=stats[group]
 const associated=exercises.filter(exercise=>exercise.group===group&&!exercise.archived)
 const records=(store.analytics?.records||[]).filter(row=>associated.some(exercise=>exercise.id===row.exercise)&&row.date>=start&&row.date<=end).slice(0,4)
 const legend={rank:'Color de la división del grupo',coverage:'Verde definitivo · ámbar provisional · gris sin marcas',
   volume:'Más intensidad · más series directas',frequency:'Más intensidad · más sesiones',progress:'Acento · aumento o estabilidad · rosa · descenso',
   last:'Más intensidad · sesión más reciente',plan:'Más intensidad · más sesiones previstas en 14 días'}[mode]
 return <>{!compact&&<PageTitle title="Mapa muscular" description="Consulta lo que has entrenado y lo que tienes previsto."/>}
  <section className="panel page-panel"><h2>{compact?'Mapa muscular':'Distribución anatómica'}</h2>
   <div className="form-grid"><Field label="Modalidad del mapa"><CustomSelect value={mode} onValueChange={setMode} options={options(modes)}/></Field>
    <Field label="Periodo del mapa"><CustomSelect value={period} onValueChange={setPeriod} options={options(periods)}/></Field>
    {period==='custom'&&<><Field label="Desde"><input type="date" value={custom.from} onChange={event=>setCustom({...custom,from:event.target.value})}/></Field>
     <Field label="Hasta"><input type="date" value={custom.to} onChange={event=>setCustom({...custom,to:event.target.value})}/></Field></>}
   </div><p className="muted">{legend}. El color de cada región representa su grupo cuando los registros son generales.</p>
   <div className="beyond-map-grid">
    <FigurePicker selected={selected} onPick={setSelected} colors={colors}/>
    <div className="beyond-inset stack" aria-live="polite"><h3>{name}</h3><small>{group} · datos agrupados</small>
     <RankTag score={score}/><p>{statsFor.series} series directas · {statsFor.frequency} sesiones · {statsFor.trend}</p>
     <p>Última sesión · {statsFor.last?dateLabel(statsFor.last):'Sin datos'} · Próximas · {planned.get(group)||0}</p>
     {!!prefs.muscleGoals?.[group]&&<p>Objetivo semanal · {num(prefs.muscleGoals[group])} series</p>}
     {score?.official&&rankInfo(score.rank).next!=null&&<p>{rankInfo(score.rank).next-score.points} pts para la próxima división</p>}
     {records.map((record,i)=><small key={i}>{record.name} · {record.type} · {num(record.value,2)}</small>)}
     {associated.slice(0,compact?2:6).map(exercise=><button className="text-button" key={exercise.id} onClick={()=>go('progreso/'+exercise.id)}>{exercise.name}</button>)}
     <button className="button secondary" onClick={()=>go('ejercicios?musculo='+encodeURIComponent(group))}>Ver ejercicios de {group}</button>
    </div>
   </div>
  </section></>
}
