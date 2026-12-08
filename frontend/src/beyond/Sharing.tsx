import {useState} from 'react'
import {Inbox,Share2} from 'lucide-react'
import CustomSelect from '../components/CustomSelect'
import {dateLabel,Empty,Field,Modal,PageTitle,type Data,type Row,useAction,useApp} from '../core'
import {rpc} from '../services/supabase'
import {CommunityGate,QueryState,useQuery} from './shared'

const statuses={pending:'Pendiente',accepted:'Aceptado',rejected:'Rechazado',imported:'Importado',revoked:'Retirado'}
export function SendPlan({kind,row,close}:{kind:'routine'|'program';row:Row;close:()=>void}){
 const {notify,go}=useApp()
 const {run,busy}=useAction()
 const friends=useQuery<Data[]>('forge_social',{p_action:'friends'})
 const [friend,setFriend]=useState('')
 const [loads,setLoads]=useState(false)
 const available=friends.data?.filter(person=>person.relation==='friend')||[]
 return <Modal title={'Compartir '+row.data.name} onClose={close}>
  <p>Se envía una copia independiente con la estructura del plan. Las cargas objetivo se comparten solo si las seleccionas.</p>
  <QueryState query={friends}/>
  {friends.data&&!available.length&&<button className="button secondary" onClick={()=>{close();go('ranking/amigos')}}>Ver amistades</button>}
  {!!available.length&&<form className="form" onSubmit={event=>{event.preventDefault();run(async()=>{
   await rpc('forge_sharing',{p_action:'send',p_args:{kind,source:row.id,friend:Number(friend),loads}});notify('Plan enviado');close()
  })}}>
   <Field label="Destinatario"><CustomSelect required value={friend} onValueChange={setFriend}
    options={[{value:'',label:'Elige una amistad',disabled:true},...available.map(person=>({value:String(person.id),label:person.display}))]}/></Field>
   <label className="check"><input type="checkbox" checked={loads} onChange={event=>setLoads(event.target.checked)}/> Incluir las cargas objetivo</label>
   <button className="button primary" disabled={!friend||busy}><Share2 size={16}/> Enviar copia</button>
  </form>}
 </Modal>
}
export default function Sharing(){return <CommunityGate title="Planes compartidos"><InboxView/></CommunityGate>}
function InboxView(){
 const {go}=useApp()
 const [selected,setSelected]=useState('')
 const feed=useQuery<Data[]>('forge_sharing',{p_action:'list'})
 return <>
  <PageTitle title="Planes compartidos" description="Intercambia copias privadas de rutinas y programas con tus amistades." action={<button className="button secondary" onClick={()=>go('rutinas')}>Ir a mis rutinas</button>}/>
  <div className="panel page-panel"><QueryState query={feed}/>
   {feed.data?.length===0&&<Empty icon={Inbox} title="Aún no tienes envíos"/>}
   {feed.data?.map(item=><button className="list-row" key={item.id} onClick={()=>setSelected(item.id)}
     disabled={item.incoming&&['rejected','revoked'].includes(item.status)}><Inbox size={18}/><span><b>{item.name}</b>
      <small>{item.incoming?'De ':'Para '}{item.person.display} · {dateLabel(item.created)}</small></span><small>{statuses[item.status]}</small></button>)}
  </div>
  {selected&&<PlanDetails id={selected} close={()=>{setSelected('');feed.refresh()}}/>}
 </>
}
function PlanDetails({id,close}:{id:string;close:()=>void}){
 const {exercises,go,reload,notify}=useApp()
 const {run,busy}=useAction()
 const result=useQuery<Data>('forge_sharing',{p_action:'detail',p_args:{id}})
 const item=result.data
 const [start,setStart]=useState('')
 const [choice,setChoice]=useState<Record<string,string>>({})
 const payload=item?.payload
 const packets=payload?(item.kind==='routine'?[payload]:Object.values(payload.routines) as Data[]):[]
 const custom=[...new Map<string,Data>(packets.flatMap(packet=>packet.exercises||[]).filter(entry=>entry.exerciseId.startsWith('private-')).map(entry=>[entry.exerciseId,entry])).values()]
 const mutate=(action:string)=>run(async()=>{
  await rpc('forge_sharing',{p_action:action,p_args:{id,start,choices:choice}})
  if(action==='import'){await reload();notify('Copia importada');close();go(item.kind==='program'?'programas':'rutinas')}
  else result.refresh()
 })
 return <Modal title={payload?.name||'Plan compartido'} onClose={close} wide>
  <QueryState query={result}/>
  {payload&&<>
   <p>{item.incoming?'De ':'Para '}{item.person.display} · {statuses[item.status]} · {dateLabel(item.created)}</p>
   {payload.description&&<p>{payload.description}</p>}{payload.objective&&<p>Objetivo · {payload.objective}</p>}
   {payload.weeks&&<div className="stack">{payload.weeks.map((week,i)=><div className="beyond-inset" key={i}><b>Semana {i+1}{week.deload?' · Descarga':''}</b>
    <p>{week.slots.map(slot=>'Día '+(slot.day+1)+' · '+(payload.routines[slot.routine]?.name||'Descanso')).join(' / ')}</p>
    <small>{[week.kg!=null?'Ajuste '+week.kg+' kg':'',week.scale!=null?'Carga '+week.scale+' %':'',week.reps?'Objetivo '+week.reps+' reps':''].filter(Boolean).join(' · ')}</small></div>)}</div>}
   {packets.map((packet,i)=><details className="inline-details" key={i} open={packets.length===1}><summary>{packet.name}</summary>
    {packet.exercises.map((entry,j)=><div className="list-row" key={j}><span><b>{entry.name}</b><small>
      {entry.sets} series · {entry.reps??'—'} reps · {entry.rest??'—'} s{entry.weight!=null?' · '+entry.weight+' kg':''}</small></span></div>)}</details>)}
   {item.incoming&&['pending','accepted'].includes(item.status)&&<>
    {item.kind==='program'&&<Field label="Fecha de inicio de mi copia"><input type="date" value={start} onChange={e=>setStart(e.target.value)}/></Field>}
    {custom.map(entry=><Field label={'Ejercicio personalizado · '+entry.name} key={entry.exerciseId}><CustomSelect value={choice[entry.exerciseId]||'copy'}
     onValueChange={value=>setChoice(previous=>({...previous,[entry.exerciseId]:value}))}
     options={[{value:'copy',label:'Usar equivalente o crear copia privada'},{value:'skip',label:'Omitir ejercicio'},
      ...exercises.filter(ex=>!ex.archived).map(ex=>({value:String(ex.id),label:'Sustituir por '+ex.name}))]}/></Field>)}
    <div className="actions"><button className="button primary" disabled={busy} onClick={()=>mutate('import')}>Importar copia</button>
      {item.status==='pending'&&<><button className="button secondary" disabled={busy} onClick={()=>mutate('accept')}>Aceptar</button>
      <button className="button secondary" disabled={busy} onClick={()=>mutate('reject')}>Rechazar</button></>}</div>
   </>}
   {!item.incoming&&['pending','accepted'].includes(item.status)&&<button className="button secondary" disabled={busy} onClick={()=>mutate('revoke')}>Retirar envío</button>}
  </>}
 </Modal>
}
