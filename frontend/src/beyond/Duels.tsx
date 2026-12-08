import {useState} from 'react'
import {Plus,Swords,Trophy} from 'lucide-react'
import CustomSelect from '../components/CustomSelect'
import {dateLabel,Empty,Field,localDate,Modal,num,PageTitle,shift,type Data,useAction,useApp} from '../core'
import {Chart} from '../Progress'
import {AthleteAvatar,EquippedTitle,RankBadge} from '../olympus/RankArt'
import {rankedMuscles} from '../olympus/model'
import {useRankedHome} from '../olympus/service'
import {rpc} from '../services/supabase'
import {CommunityGate,QueryState,useQuery,useRewardCue} from './shared'

const modes={absolute:'Fuerza absoluta',relative:'Fuerza relativa',improve:'Mejora personal',goals:'Cumplimiento de objetivos'}
const scopes={global:'Rango global',muscle:'Grupo muscular',exercise:'Ejercicio'}
const states={pending:'Pendiente',accepted:'Aceptado',scheduled:'Programado',active:'En curso',finished:'Finalizado',tie:'Empate',invalid:'Sin resultado válido',cancelled:'Cancelado',rejected:'Rechazado'}
const options=(value:Record<string,string>)=>Object.entries(value).map(([value,label])=>({value,label}))
const units=(mode:string)=>['goals','improve'].includes(mode)?'%':'pts'
const score=(value:number|null,mode:string)=>value==null?'—':num(value,2)+' '+units(mode)
export default function Duels({id}:{id?:string}){return <CommunityGate title="FORGE Duels"><DuelList id={id}/></CommunityGate>}
function DuelList({id}:{id?:string}){
 const {go}=useApp()
 const result=useQuery<Data[]>('forge_duels',{p_action:'list'},!id)
 const [add,setAdd]=useState(false)
 if(id)return <DuelDetail id={id}/>
 const duels=result.data||[]
 const totals={win:duels.filter(item=>item.outcome==='win').length,loss:duels.filter(item=>item.outcome==='loss').length,tie:duels.filter(item=>item.outcome==='tie').length}
 return <>
  <PageTitle title="FORGE Duels" description="Enfrentamientos privados con tus amistades." action={<button className="button primary" onClick={()=>setAdd(true)}><Plus size={18}/> Crear duelo</button>}/>
  <QueryState query={result}/>
  <div className="beyond-scoreboard"><span><strong>{totals.win}</strong> Victorias</span><span><strong>{totals.loss}</strong> Derrotas</span><span><strong>{totals.tie}</strong> Empates</span></div>
  {result.data?.length===0&&<div className="panel page-panel"><Empty icon={Swords} title="Aún no tienes duelos"/></div>}
  {Object.entries({pending:'Invitaciones',scheduled:'Próximos duelos',active:'En curso',history:'Historial'}).map(([state,label])=>{
   const list=duels.filter(duel=>state==='history'?!['pending','scheduled','active'].includes(duel.state):duel.state===state)
   return list.length?<section className="panel page-panel" key={state}><h2>{label}</h2>{list.map(duel=><button className="list-row" key={duel.id} onClick={()=>go('duelos/'+duel.id)}>
     <Swords size={19}/><span><b>{duel.name}</b><small>{duel.a.display} vs {duel.b.display} · {modes[duel.mode]}</small></span><small>{states[duel.state]}</small></button>)}</section>:null
  })}
  {add&&<CreateDuel close={()=>setAdd(false)}/>}
 </>
}
function CreateDuel({close}:{close:()=>void}){
 const {go,exercises,prefs}=useApp()
 const {run,busy}=useAction()
 const friends=useQuery<Data[]>('forge_social',{p_action:'friends'})
 const ranked=useRankedHome('current')
 const tomorrow=shift(localDate(new Date(),prefs.timezone),1)
 const [form,setForm]=useState<Data>({name:'',description:'',friend:'',start:tomorrow,mode:'absolute',scope:'global',subject:'global',days:14,target:3})
 const [duration,setDuration]=useState('14')
 const edit=(key:string,value:unknown)=>setForm(previous=>({...previous,[key]:value}))
 const available=friends.data?.filter(friend=>friend.relation==='friend')||[]
 const exerciseOptions=exercises.filter(exercise=>ranked.data?.rules.some(rule=>rule.exercise===exercise.id&&rule.calibration==='game'&&
  (form.mode!=='relative'||rule.relative_reference!=null)))
 const targetOptions=form.scope==='muscle'?rankedMuscles.filter(group=>form.mode!=='relative'||group!=='Cardio').map(group=>({value:group,label:group})):
   exerciseOptions.map(exercise=>({value:String(exercise.id),label:exercise.name}))
 return <Modal title="Crear duelo privado" onClose={close} wide>
  <QueryState query={friends}/>
  {friends.data&&!available.length&&<p>Añade una amistad aceptada desde Competir → Amigos para invitarla a un duelo.</p>}
  {!!available.length&&<form className="form" onSubmit={event=>{event.preventDefault();run(async()=>{
   const result=await rpc('forge_duels',{p_action:'create',p_args:{...form,friend:Number(form.friend)}})
   close();go('duelos/'+result.id)
  })}}>
   <div className="form-grid">
    <Field label="Nombre del duelo"><input required maxLength={90} value={form.name} onChange={event=>edit('name',event.target.value)}/></Field>
    <Field label="Rival"><CustomSelect required value={form.friend} onValueChange={value=>edit('friend',value)} options={[{value:'',label:'Selecciona una amistad',disabled:true},...available.map(friend=>({value:String(friend.id),label:friend.display}))]}/></Field>
    <Field label="Modalidad"><CustomSelect value={form.mode} onValueChange={value=>setForm(previous=>({...previous,mode:value,scope:'global',subject:'global'}))} options={options(modes)}/></Field>
    {form.mode==='goals'?<Field label="Días objetivo por semana"><input type="number" min="1" max="5" required value={form.target} onChange={event=>edit('target',event.target.valueAsNumber)}/></Field>:
     <Field label="Ámbito"><CustomSelect value={form.scope} onValueChange={scope=>setForm(previous=>({...previous,scope,subject:scope==='global'?'global':''}))} options={options(scopes)}/></Field>}
    {form.mode!=='goals'&&form.scope!=='global'&&<Field label="Ejercicio o grupo"><CustomSelect required value={form.subject} onValueChange={value=>edit('subject',value)}
      options={[{value:'',label:'Selecciona ámbito',disabled:true},...targetOptions]}/></Field>}
    <Field label="Inicio"><input type="date" required min={tomorrow} max={shift(tomorrow,29)} value={form.start} onChange={event=>edit('start',event.target.value)}/></Field>
    <Field label="Duración"><CustomSelect value={duration} onValueChange={value=>{setDuration(value);if(value!=='custom')edit('days',Number(value))}}
     options={[7,14,30,60,90].map(days=>({value:String(days),label:days+' días'})).concat({value:'custom',label:'Personalizar'})}/></Field>
    {duration==='custom'&&<Field label="Días del duelo"><input type="number" required min="3" max="90" value={form.days} onChange={event=>edit('days',event.target.valueAsNumber)}/></Field>}
    <Field label="Descripción opcional"><textarea maxLength={500} value={form.description} onChange={event=>edit('description',event.target.value)}/></Field>
   </div>
   <p className="muted">{form.mode==='improve'?'Ambos atletas necesitan 50 puntos definitivos de partida. Gana quien más mejora en porcentaje.':
    form.mode==='goals'?'Cuenta como máximo una sesión válida al día. El marcador se detiene al alcanzar el objetivo acordado.':
    'Solo cuentan marcas definitivas compatibles registradas durante el duelo.'}</p>
   <button className="button primary" disabled={busy||!form.friend||!form.subject}>Enviar invitación</button>
  </form>}
 </Modal>
}
function DuelDetail({id}:{id:string}){
 const {go,exercises,prefs}=useApp()
 const {run,busy}=useAction()
 const result=useQuery<Data>('forge_duels',{p_action:'detail',p_args:{id}})
 const item=result.data
 const [dismissed,setDismissed]=useState(false)
 const perform=(p_action:string)=>run(async()=>{
  await rpc('forge_duels',{p_action,p_args:{id}})
  if(p_action==='seen')setDismissed(true);else result.refresh()
 })
 useRewardCue(item?.unseen&&!dismissed&&['finished','tie','invalid'].includes(item.state)?item.id:undefined)
 const difference=item?.a.score!=null&&item?.b.score!=null?Math.abs(item.a.score-item.b.score):null
 return <>
  <PageTitle title={item?.name||'Duelo privado'} description="Marcador y condiciones del enfrentamiento." action={<button className="button secondary" onClick={()=>go('duelos')}>Todos los duelos</button>}/>
  <QueryState query={result}/>
  {item&&<>
   <section className="panel page-panel beyond-versus"><div className="beyond-versus-grid">{[item.a,item.b].map((person,i)=><article key={person.id} className={'beyond-contestant participant-'+i}>
     <AthleteAvatar person={person}/><h2>{person.display}</h2><EquippedTitle title={person.olympusTitle}/>
     {item.mode==='absolute'&&person.score!=null&&<RankBadge rank={person.score>=880?34:Math.floor(person.score/80)*3+Math.min(2,Math.floor(person.score%80/27))+1}/>}
     <strong>{score(person.score,item.mode)}</strong><small>Inicial · {score(person.initial,item.mode==='improve'?'absolute':item.mode)}</small>
   </article>)}<span className="beyond-vs">VS</span></div>
   <div className="actions"><span className="chip">{states[item.state]}</span><span className="chip">{dateLabel(item.starts)} – {dateLabel(shift(item.ends,-1))}</span>
    {difference!=null&&<span className="chip">Diferencia · {num(difference,2)} {units(item.mode)}</span>}
    {item.state==='active'&&<span className="chip">{Math.ceil((Date.parse(item.ends)-Date.parse(item.today))/86400000)} días restantes</span>}</div>
   <h3>{modes[item.mode]} · {item.scope==='exercise'?exercises.find(exercise=>exercise.id===item.subject)?.name||item.subject:item.scope==='muscle'?item.subject:scopes.global}</h3>
   <p>{item.description}</p><small>Reglas v{item.version} · {item.duration} días{item.mode==='goals'?' · '+item.target+' días válidos por semana':''}</small>
   <div className="actions">
    {item.state==='pending'&&item.b.own&&<><button className="button primary" disabled={busy} onClick={()=>perform('accept')}>Aceptar duelo</button><button className="button secondary" disabled={busy} onClick={()=>perform('reject')}>Rechazar</button></>}
    {((item.state==='pending'&&item.a.own)||['scheduled','active'].includes(item.state))&&<button className="button secondary" disabled={busy} onClick={()=>perform('cancel')}>Cancelar duelo</button>}
   </div></section>
   {!!item.history?.some(point=>point.a!=null||point.b!=null)&&<section className="panel page-panel"><h2>Evolución del duelo</h2><Chart rows={item.history} fields={{a:item.a.display,b:item.b.display}}/></section>}
   {['finished','tie','invalid'].includes(item.state)&&<section className={'panel page-panel beyond-result '+(!dismissed&&item.unseen&&prefs.olympusAnimation!==false&&prefs.olympusReduceMotion!==true?'has-motion':'')} data-outcome={item.outcome}>
     <Trophy size={30}/><h2>{item.outcome==='win'?'Victoria':item.outcome==='tie'?'Empate':states[item.state]}</h2>
     {item.outcome==='win'&&item.mode!=='goals'&&(item.a.own?item.b.initial-item.a.initial:item.a.initial-item.b.initial)>=60&&<span className="chip">Remontada</span>}
     <p>Consulta los títulos obtenidos y el progreso de tus misiones en la colección.</p>
     <div className="actions"><button className="button secondary" onClick={()=>go('misiones')}>Ver misiones</button>
      {!dismissed&&item.unseen&&<button className="button secondary" disabled={busy} onClick={()=>perform('seen')}>Continuar</button>}</div>
   </section>}
  </>}
 </>
}
