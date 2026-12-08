import {lazy,Suspense,useEffect,useMemo,useState} from 'react'
import {ArrowDown,ArrowUp,CalendarDays,Flag,Swords,Target,Trophy} from 'lucide-react'
import {dateLabel,localDate,type Data,useApp} from '../core'
import {RankTag} from '../olympus/RankArt'
import {useRankedSummary} from '../olympus/service'
import {rankInfo} from '../olympus/model'
import {programLink,programSchedule} from './programModel'
import {useQuery} from './shared'
const MuscleMap=lazy(()=>import('./MuscleMap'))
const blocks=['program','rank','missions','duels','map'] as const
const labels={program:'Próximo entrenamiento',rank:'Camino al siguiente rango',missions:'Misiones',duels:'Duelos activos',map:'Mapa muscular'}
function preferences(owner:number){
 try{
   const stored=JSON.parse(localStorage.getItem('forge-beyond-home:'+owner)||'null')
   if(!Array.isArray(stored?.order)||!Array.isArray(stored?.hidden))return null
   const order=stored.order.filter(key=>blocks.includes(key))
   return {order:[...new Set([...order,...blocks])],hidden:stored.hidden.filter(key=>blocks.includes(key))}
 }catch{return null}
}
export default function DashboardModules(){
 const {userId,store,go,user,prefs}=useApp()
 const today=localDate(new Date(),prefs.timezone)
 const ranks=useRankedSummary()
 const info=useQuery<Data>('forge_missions',{p_action:'overview'},Boolean(user))
 const [map,setMap]=useState(false)
 const [layout,setLayout]=useState(()=>preferences(userId)||{order:[...blocks],hidden:[]})
 useEffect(()=>setLayout(preferences(userId)||{order:[...blocks],hidden:[]}),[userId])
 const change=(next:typeof layout)=>{setLayout(next);localStorage.setItem('forge-beyond-home:'+userId,JSON.stringify(next))}
 const planned=useMemo(()=>programSchedule((store.program||[]).filter(row=>row.data.status==='active'),store.workout),[store.program,store.workout])
 const next=planned.find(item=>item.routine&&item.date>=today&&!item.session)
 const score=ranks?.scores.find(item=>item.scope==='global')
 if(!user)return null
 const text={
  program:next?<><p>{next.program.data.name} · Semana {next.index+1} · {dateLabel(next.date)}</p><button className="button secondary" onClick={()=>go(programLink(next))}>Abrir próxima sesión</button></>:<button className="button secondary" onClick={()=>go('programas')}>Ver programas</button>,
  rank:<><RankTag score={score}/>{score&&rankInfo(score.rank).next!=null&&<p>{rankInfo(score.rank).next-score.points} pts para la siguiente división</p>}<button className="button secondary" onClick={()=>go('ranking/rangos')}>Ver rangos</button></>,
  missions:<><p>{info.data?(info.data.weeklyProgress||0)+'/2 días · Ritmo constante · '+info.data.xp+' XP':'Consulta tus objetivos opcionales.'}</p><button className="button secondary" onClick={()=>go('misiones')}>Abrir misiones</button></>,
  duels:<><p>{info.data?info.data.activeDuels+' duelos en curso':'Retos privados con amistades.'}</p><button className="button secondary" onClick={()=>go('duelos')}>Ver duelos</button></>,
  map:<button className="button secondary" onClick={()=>setMap(!map)} aria-expanded={map}>{map?'Ocultar mapa':'Ver mapa compacto'}</button>,
 }
 const icons={program:CalendarDays,rank:Trophy,missions:Flag,duels:Swords,map:Target}
 return <section className="beyond-dashboard">
  <div className="beyond-tiles">{layout.order.filter(key=>!layout.hidden.includes(key)).map(key=>{const Icon=icons[key]
   return <article className="panel beyond-mission" key={key}><span className="stat-icon green"><Icon size={17}/></span><h2>{labels[key]}</h2>{text[key]}</article>
  })}</div>
  {map&&!layout.hidden.includes('map')&&<Suspense><MuscleMap compact/></Suspense>}
  <details className="panel page-panel inline-details"><summary>Organizar tarjetas de Beyond Olympus</summary>{layout.order.map((key,i)=><div className="list-row" key={key}>
   <label className="check"><input type="checkbox" checked={!layout.hidden.includes(key)} onChange={event=>change({...layout,hidden:event.target.checked?layout.hidden.filter(item=>item!==key):[...layout.hidden,key]})}/>{labels[key]}</label>
   {[-1,1].map(delta=><button className="icon-button" key={delta} aria-label={(delta<0?'Subir ':'Bajar ')+labels[key]} disabled={i+delta<0||i+delta>=layout.order.length} onClick={()=>{
    const order=layout.order.slice();[order[i],order[i+delta]]=[order[i+delta],order[i]];change({...layout,order})
   }}>{delta<0?<ArrowUp size={15}/>:<ArrowDown size={15}/>}</button>)}
  </div>)}</details>
 </section>
}
