import {useEffect,useState} from 'react'
import {Award,Flag,Swords,Target} from 'lucide-react'
import CustomSelect from '../components/CustomSelect'
import {dateLabel,Empty,Field,localDate,Modal,num,PageTitle,type Data,useAction,useApp} from '../core'
import {rpc} from '../services/supabase'
import {CommunityGate,QueryState,useQuery,useRewardCue} from './shared'

const tabs={all:'Todas',active:'Activas',pending:'Pendientes',complete:'Completadas',expired:'Caducadas',week:'Semanales',month:'Mensuales',season:'Temporada',personal:'Personales',community:'De grupo'}
const kindNames={week:'Semanal',month:'Mensual',season:'Temporada',personal:'Personal',community:'Grupo privado'}
export default function Missions(){return <CommunityGate title="Misiones"><MissionsPage/></CommunityGate>}
function MissionsPage(){
 const {prefs}=useApp()
 const {run,busy}=useAction()
 const result=useQuery<Data>('forge_missions',{p_action:'claim'})
 const [filter,setFilter]=useState('all')
 const [challenge,setChallenge]=useState(false)
 const [closed,setClosed]=useState(false)
 const [cosmetics,setCosmetics]=useState<Data[]>([])
 const today=localDate(new Date(),prefs.timezone)
 const expired=(mission:Data)=>!mission.earned&&Boolean(mission.end&&mission.end<=today)
 const data=result.data
 const hasReward=Boolean(data?.awards?.length||data?.newTitles)
 useEffect(()=>{
  let active=true
  if(hasReward)void rpc('forge_cosmetics',{p_action:'claim'}).then(response=>{if(active)setCosmetics(response.awards)}).catch(()=>{})
  return()=>{active=false}
 },[data,hasReward])
 useRewardCue(hasReward&&!closed?String(data.xp)+':'+data.newTitles:undefined)
 const missions=(data?.missions||[]).filter(item=>filter==='all'||(filter==='complete'?Boolean(item.earned):filter==='active'?!item.earned&&!expired(item):filter==='pending'?!item.earned&&!expired(item)&&!item.progress:filter==='expired'?expired(item):item.cadence===filter))
 return <>
  <PageTitle title="Misiones" description="Objetivos opcionales, experiencia de cuenta y recompensas cosméticas." action={<button className="button secondary" onClick={()=>setChallenge(true)}><Flag size={17}/> Nuevo desafío de grupo</button>}/>
  <QueryState query={result}/>
  {data&&<div className="panel page-panel beyond-xp"><span>Nivel {data.level}</span><strong>{num(data.xp)} XP</strong>
   <small>Experiencia de cuenta</small><progress aria-label="Progreso de experiencia" max={150*(2*data.level-1)} value={data.xp-150*((data.level-1)**2)}/></div>}
  {!closed&&(data?.awards?.length>0||data?.newTitles>0)&&<div className={'panel page-panel beyond-result '+(prefs.olympusAnimation===false||prefs.olympusReduceMotion?'':'has-motion')}>
   <Award size={28}/><h2>{data.level>data.priorLevel?'Nuevo nivel · '+data.level:'Recompensas confirmadas'}</h2>
   {data.awards.map((award,i)=><p key={i}>{award.name} · +{award.xp} XP</p>)}
   {!!data.newTitles&&<p>{data.newTitles} títulos nuevos de duelo</p>}
   {!!cosmetics.length&&<p>{cosmetics.map(award=>award.name).join(' · ')}</p>}<button className="button secondary" onClick={()=>setClosed(true)}>Continuar</button>
  </div>}
  <Field label="Filtrar misiones"><CustomSelect value={filter} onValueChange={setFilter} options={Object.entries(tabs).map(([value,label])=>({value,label}))}/></Field>
  <div className="beyond-tiles">{missions.map(mission=><article className="panel beyond-mission" key={mission.id}>
   <svg viewBox="0 0 64 64" width="46" height="46" aria-hidden="true"><use href={'/beyond-art.svg#mission-'+mission.rarity}/></svg>
   <small>{kindNames[mission.cadence]} · {mission.earned?'Completada':expired(mission)?'Caducada':mission.end?'Hasta '+dateLabel(shiftEnd(mission.end)):'Disponible'}</small>
   <h2>{mission.name}</h2><p>{mission.description}</p>
   <progress aria-label={'Progreso de '+mission.name} max={mission.target} value={mission.progress}/><b>{mission.progress}/{mission.target} · {mission.xp} XP</b>
  </article>)}</div>
  {data&&!missions.length&&<Empty icon={Target} title="Sin misiones para este filtro"/>}
  {challenge&&<Challenge close={()=>setChallenge(false)} submit={values=>run(async()=>{await rpc('forge_missions',{p_action:'challenge',p_args:values});setChallenge(false);result.refresh()})} busy={busy}/>}
 </>
}
function shiftEnd(value:string){return new Date(Date.parse(value)-86400000).toISOString().slice(0,10)}
function Challenge({close,submit,busy}:{close:()=>void;submit:(value:Data)=>void;busy:boolean}){
 const {userId}=useApp()
 const response=useQuery<Data[]>('forge_social',{p_action:'groups'})
 const groups=(response.data||[]).filter(group=>group.owner===userId&&group.accepted)
 return <Modal title="Desafío privado" onClose={close}>
  <QueryState query={response}/>
  {response.data&&!groups.length&&<Empty icon={Swords} title="Necesitas un grupo privado que administres"/>}
  {!!groups.length&&<form className="form" onSubmit={e=>{e.preventDefault();submit(Object.fromEntries(new FormData(e.currentTarget)))}}>
   <Field label="Grupo"><CustomSelect name="club" defaultValue={String(groups[0].id)} options={groups.map(group=>({value:String(group.id),label:group.name}))}/></Field>
   <Field label="Nombre del desafío"><input name="name" required maxLength={90}/></Field>
   <Field label="Días de entrenamiento distintos esta semana"><input type="number" name="target" min="1" max="4" defaultValue="2" required/></Field>
   <button className="button primary" disabled={busy}>Crear desafío</button>
  </form>}
 </Modal>
}
