import CustomSelect, {selectOptions} from './components/CustomSelect'
import {lazy,Suspense,useEffect,useState} from 'react'
import {Award,Bell,ChartNoAxesCombined,Check,ChevronRight,Copy,Dumbbell,Flame,LockKeyhole,Medal,Plus,Search,Shield,Target,ThumbsUp,Trophy,UserRound,Users,Zap} from 'lucide-react'
import {CartesianGrid,Line,LineChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {api,Data,dateLabel,Empty,Field,groups as muscles,localDate,Modal,num,PageTitle,shift,useAction,useApp} from './core'

import {cloudEnabled} from './services/supabase'
import {EquippedTitle,RankTag} from './olympus/RankArt'
import {useRankedSummary} from './olympus/service'
import {accountExperienceProgress,useQuery} from './beyond/shared'

const RankedPage=lazy(()=>import('./olympus/RankedPage'))
const path='/community'
const areaLabels={workouts:'Entrenamientos',statistics:'Estadísticas y comparador',records:'Récords',routines:'Rutinas',activity:'Actividad social',achievements:'Logros',rankings:'Participación en rankings'}
const scopes={private:'Solo yo',friends:'Amigos',groups:'Grupos seleccionados',selected:'Usuarios autorizados'}
const alerts={friend:'Amistades',group:'Grupos',achievement:'Logros',cheer:'Felicitaciones',record:'Récords'}
const groupIcons={dumbbell:Dumbbell,bolt:Zap,trophy:Trophy,target:Target}
const accountTabs={clasificacion:'Clasificación',comparar:'Comparar',amigos:'Amigos',grupos:'Grupos',actividad:'Actividad'}
const scoreLabels={sessions:'Entrenamientos',days:'Días activos',weeks:'Semanas con objetivo cumplido',sets:'Series de trabajo',duration:'Duración de entrenamiento',records:'Récords personales',
 load:'Carga máxima',rm:'1RM estimado',atReps:'Carga a las mismas repeticiones',relative:'Fuerza relativa',delta:'Mejora en kg',percent:'Mejora porcentual',
 reps:'Repeticiones',frequency:'Frecuencia por ejercicio',volume:'Volumen por ejercicio',distance:'Distancia',cardio:'Duración de cardio',pace:'Velocidad media'}
const needsExercise=new Set(['load','rm','atReps','relative','delta','percent','reps','frequency','volume','distance','cardio','pace'])
const hues=['#b9f45d','#79bafa','#f49e78','#bf9cff','#76d3b3','#fae081']

function useResource<T>(link:string){
 const [state,setState]=useState<{data?:T,error?:string}>({})
 const [version,setVersion]=useState(0)
 useEffect(()=>{
   let active=true
   setState({})
   if(link)api(link).then(data=>{if(active)setState({data})}).catch(error=>{if(active)setState({error:error.message})})
   return()=>{active=false}
 },[link,version])
 return {...state,refresh:()=>setVersion(x=>x+1)}
}

function Avatar({person}:{person:Data}){
 return <span className="identity-avatar" aria-hidden="true">{person.avatar?<img src={person.avatar} alt=""/>:(person.display||person.username||'F').slice(0,1).toUpperCase()}</span>
}
function Person({person,action}:{person:Data,action?:React.ReactNode}){
 const {go}=useApp()
 return <div className="rank-row"><Avatar person={person}/><button className="text-button rank-label" style={{whiteSpace:'normal',textAlign:'left'}} onClick={()=>go('perfil/'+person.id)}>{person.display}<EquippedTitle title={person.olympusTitle}/></button>{action}</div>
}
function Feedback({error,loading,children}:{error?:string,loading?:boolean,children:React.ReactNode}){
 return error?<div className="error" role="alert">{error}</div>:loading?<div className="loading" role="status">Cargando…</div>:<>{children}</>
}

export default function Community({page,id}:{page:string,id?:string}){
 const {user,authorize,go}=useApp()
 if(!user)return <><PageTitle title={page==='ranking'?'Ranking':page==='notificaciones'?'Notificaciones':'Perfil'} description="Tu espacio deportivo privado."/><section className="panel"><Empty title="Accede a FORGE" icon={LockKeyhole} action={<button className="button primary" onClick={authorize}>Entrar o crear cuenta</button>}>Identifícate para acceder a tu perfil y tu comunidad.</Empty></section></>
 if(cloudEnabled&&page==='perfil'&&id==='titulos')return <><PageTitle title="Mis títulos" description="Colección personal de Road to Olympus." action={<button className="button secondary" onClick={()=>go('perfil')}>Volver al perfil</button>}/><Suspense fallback={<div className="loading">Cargando títulos…</div>}><RankedPage initial="titles" compact/></Suspense></>
 if(page==='perfil')return <Athlete key={id||'self'} id={id}/>
 if(page==='notificaciones')return <Notifications/>
 const tabs=cloudEnabled?{rangos:'Rangos',...accountTabs}:accountTabs
 const tab=id&&Object.hasOwn(tabs,id)?id:cloudEnabled?'rangos':'clasificacion'
 return <>
  <PageTitle title="Ranking" description="Comparte tus marcas y sigue la evolución de tu grupo."/>
  <nav aria-label="Comunidad" className="segment-tabs">{Object.entries(tabs).map(([key,label])=><button key={key} aria-pressed={tab===key} onClick={()=>go('ranking/'+key)}>{label}</button>)}</nav>
  {tab==='rangos'?<Suspense fallback={<div className="loading">Cargando rangos…</div>}><RankedPage key={location.search}/></Suspense>:tab==='amigos'?<Friends/>:tab==='grupos'?<Clubs/>:tab==='actividad'?<ActivityFeed/>:<Competition key={tab} compare={tab==='comparar'}/>}
 </>
}

function Athlete({id}:{id?:string}){
 const {go,userId}=useApp()
 const self=!id||Number(id)===userId
 const resource=useResource<Data>(path+'/profile/'+(id||userId))
 const settings=useResource<Data>(self?path+'/me':'')
 const [edit,setEdit]=useState(false)
 const [invite,setInvite]=useState(false)
 const athlete=resource.data
 const exercises=useApp().exercises
 return <Feedback error={resource.error} loading={!athlete}>
 {athlete&&<>
  <article className="profile-hero">
   <div className="profile-identity"><Avatar person={athlete}/><div><h1>{athlete.display}</h1><EquippedTitle title={athlete.olympusTitle}/><p>@{athlete.username} · Desde {dateLabel(athlete.joined)}</p></div></div>
   {athlete.bio&&<p className="muted" style={{marginTop:9}}>{athlete.bio}</p>}
   {cloudEnabled&&self?<OwnProfileProgress athlete={athlete}/>:<OriginalProfileProgress athlete={athlete}/>}
   <div className="profile-values">{athlete.workouts!=null&&<span>{athlete.workouts} entrenos</span>}{athlete.records!=null&&<span>{athlete.records} récords</span>}</div>
  </article>
  <div className="toolbar">{self?<>{cloudEnabled&&<button className="button secondary" onClick={()=>go('perfil/titulos')}><Award size={16}/> Mis títulos</button>}<button className="button primary" disabled={!settings.data} onClick={()=>setEdit(true)}><Shield size={16}/> Editar perfil y privacidad</button>{settings.data?.admin&&<button className="button secondary" onClick={()=>setInvite(true)}><Plus size={16}/> Invitaciones de acceso</button>}<button className="button secondary" onClick={()=>go('configuracion')}>Ajustes e instalación</button></>:<button className="button primary" onClick={()=>go('ranking/comparar?atleta='+id)}><ChartNoAxesCombined size={17}/> Comparar progreso</button>}</div>
  <div className="community-grid">
   {athlete.badges&&<section className="panel community-card"><h2>Logros</h2>{athlete.badges.length?<div className="stack">{athlete.badges.map(badge=><div className="rank-row" key={badge.id}><span className="stat-icon green"><Medal size={18}/></span><b>{badge.label}</b></div>)}</div>:<Empty icon={Award} title="Tu primer logro está por llegar">Completa un entrenamiento para desbloquearlo.</Empty>}</section>}
   {athlete.favorites&&<section className="panel community-card"><h2>Ejercicios favoritos</h2>{athlete.favorites.length?<div className="stack">{athlete.favorites.map(key=><div className="rank-row" key={key}><Dumbbell size={17}/>{exercises.find(ex=>ex.id===key)?.name||key}</div>)}</div>:<Empty icon={Dumbbell} title="Sin favoritos compartidos"/>}</section>}
   {!!athlete.routines?.length&&<section className="panel community-card"><h2>Rutinas compartidas</h2>{athlete.routines.map((routine,index)=><div className="rank-row" key={index}><span className="rank-label">{routine.name}</span><small>{routine.exercises} ejercicios</small></div>)}</section>}
   {self&&<section className="panel community-card"><h2>Mi comunidad</h2><div className="stack">{[['amigos','Amigos'],['grupos','Grupos privados'],['actividad','Actividad compartida']].map(([key,label])=><button className="rank-row" key={key} onClick={()=>go('ranking/'+key)}><Users size={17}/><span className="rank-label">{label}</span><ChevronRight size={16}/></button>)}</div></section>}
  </div>
  {edit&&settings.data&&<ProfileEditor data={settings.data.settings} close={()=>setEdit(false)} onSaved={()=>{setEdit(false);resource.refresh();settings.refresh()}}/>}
  {invite&&<Invitations close={()=>setInvite(false)}/>}
 </>}
 </Feedback>
}
function OriginalProfileProgress({athlete}:{athlete:Data}){
 if(athlete.level==null)return null
 return <div className="profile-rank"><Award size={17}/> {athlete.rank} · Nivel {athlete.level}
  <progress aria-label="Progreso de experiencia" value={athlete.xp%200} max={200}/><small>{num(athlete.xp)} XP</small></div>
}
function OwnProfileProgress({athlete}:{athlete:Data}){
 const experience=useQuery<{xp:number;level:number}>('forge_missions',{p_action:'overview'}).data
 const global=useRankedSummary()?.scores.find(score=>score.scope==='global')
 return <>
  {global&&<div className="profile-rank"><RankTag score={global}/></div>}
  {experience?<div className="profile-rank"><Award size={17}/> Nivel {experience.level}
   <progress aria-label="Progreso de experiencia" {...accountExperienceProgress(experience)}/><small>{num(experience.xp)} XP</small>
  </div>:<OriginalProfileProgress athlete={athlete}/>}
 </>
}
function ProfileEditor({data,close,onSaved}:{data:Data,close:()=>void,onSaved:()=>void}){
 const [draft,setDraft]=useState(data)
 const clubs=useResource<Data[]>(path+'/groups')
 const friends=useResource<Data[]>(path+'/friends')
 const {run,busy}=useAction()
 const change=(key:string,value:any)=>setDraft(previous=>({...previous,[key]:value}))
 const select=(key:string,value:number)=>change(key,draft[key]?.includes(value)?draft[key].filter(id=>id!==value):[...(draft[key]||[]),value])
 const upload=(file?:File)=>{if(!file)return;const body=new FormData();body.set('file',file);run(async()=>{change('avatar',(await api('/exercise-image','POST',body)).image)})}
 return <Modal title="Perfil y privacidad" wide onClose={close}><form className="form" onSubmit={event=>{event.preventDefault();run(async()=>{await api(path+'/me','PUT',draft);onSaved()})}}>
  <div className="form-grid"><Field label="Nombre visible"><input maxLength={50} value={draft.display} onChange={event=>change('display',event.target.value)}/></Field><Field label="Descripción"><textarea maxLength={500} value={draft.bio} onChange={event=>change('bio',event.target.value)}/></Field>
  <div className="stack"><Field label="Foto de perfil"><input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>upload(event.target.files?.[0])}/></Field>
   {draft.avatar&&<button type="button" className="text-button" onClick={()=>change('avatar','')}>Quitar imagen</button>}</div></div>
  <label className="check"><input type="checkbox" checked={draft.discoverable} onChange={event=>change('discoverable',event.target.checked)}/> Permitir que me encuentren por nombre</label>
  <div className="form-grid">{Object.entries(areaLabels).map(([key,label])=><Field label={label} key={key}><CustomSelect value={draft.visibility[key]||'private'} onValueChange={next=>change('visibility',{...draft.visibility,[key]:next})} options={Object.entries(scopes).map(([k,v])=>({value:String(k),label:String(v)}))}/></Field>)}</div>
  {Object.values(draft.visibility).includes('groups')&&<fieldset><legend>Grupos seleccionados</legend>{(clubs.data||[]).filter(club=>club.accepted).map(club=><label className="check chip" key={club.id}><input type="checkbox" checked={draft.groups.includes(club.id)} onChange={()=>select('groups',club.id)}/>{club.name}</label>)}</fieldset>}
  {Object.values(draft.visibility).includes('selected')&&<fieldset><legend>Usuarios autorizados</legend>{(friends.data||[]).filter(person=>person.relation==='friend').map(person=><label className="check chip" key={person.id}><input type="checkbox" checked={draft.selected.includes(person.id)} onChange={()=>select('selected',person.id)}/>{person.display}</label>)}</fieldset>}
  <label className="check"><input type="checkbox" checked={draft.relative} onChange={event=>change('relative',event.target.checked)}/> Autorizar mi puntuación de fuerza relativa. El peso exacto sigue siendo privado.</label>
  <fieldset><legend>Notificaciones internas</legend>{Object.entries(alerts).map(([key,label])=><label className="check chip" key={key}><input type="checkbox" checked={(draft.alerts||Object.keys(alerts)).includes(key)} onChange={event=>{const current=draft.alerts||Object.keys(alerts);change('alerts',event.target.checked?[...current,key]:current.filter(id=>id!==key))}}/>{label}</label>)}</fieldset>
  <button className="button primary" disabled={busy}>Guardar perfil</button>
 </form></Modal>
}
function Invitations({close}:{close:()=>void}){
 const {run,busy}=useAction()
 const {notify}=useApp()
 const resource=useResource<Data[]>('/invitations')
 const [code,setCode]=useState('')
 const [confirm,setConfirm]=useState('')
 const link=code?location.origin+'/#invitacion='+encodeURIComponent(code):''
 return <Modal title="Invitaciones de acceso" onClose={close}>
  <form className="form" onSubmit={event=>{event.preventDefault();const values=new FormData(event.currentTarget);run(async()=>{const created=await api('/invitations','POST',{hours:Number(values.get('hours')),maximum:Number(values.get('maximum'))});setCode(created.code);resource.refresh()})}}>
   <div className="form-grid"><Field label="Vigencia en horas"><input name="hours" type="number" min="1" max="8760" defaultValue="72" required/></Field><Field label="Usos máximos"><input name="maximum" type="number" min="1" max="100" defaultValue="1" required/></Field></div>
   <button className="button primary" disabled={busy}><Plus size={16}/> Generar invitación</button>
  </form>
  {link&&<div className="stack"><div className="invite-code">{link}</div><button className="button secondary" onClick={()=>run(async()=>{await navigator.clipboard.writeText(link);notify('Enlace copiado')})}><Copy size={16}/> Copiar enlace</button></div>}
  <Feedback error={resource.error} loading={!resource.data}><div className="stack">{resource.data?.map(item=><div className="rank-row" key={item.token}><span className="rank-label"><b>{item.revoked?'Revocada':item.expires*1000<Date.now()?'Caducada':item.uses>=item.maximum?'Agotada':'Activa'}</b><small>{item.uses} / {item.maximum} usos · {new Date(item.expires*1000).toLocaleString('es-ES')}</small></span>{!item.revoked&&(confirm===item.token?<button className="button secondary danger" disabled={busy} onClick={()=>run(async()=>{await api('/invitations/'+item.token,'DELETE');setConfirm('');resource.refresh()})}>Confirmar</button>:<button className="button secondary" onClick={()=>setConfirm(item.token)}>Revocar</button>)}</div>)}</div></Feedback>
 </Modal>
}

function Friends(){
 const [query,setQuery]=useState('')
 const [search,setSearch]=useState('')
 const friends=useResource<Data[]>(path+'/friends')
 const discovery=useResource<Data[]>(search?path+'/people?q='+encodeURIComponent(search):'')
 const {run,busy}=useAction()
 const update=(target:number,action:string)=>run(async()=>{await api(path+'/friends/'+target,'POST',{action});friends.refresh();discovery.refresh()})
 return <div className="community-grid">
  <section className="panel community-card"><h2>Buscar personas</h2><form className="toolbar" onSubmit={event=>{event.preventDefault();setSearch(query.trim())}}><input type="search" aria-label="Nombre de la persona" placeholder="Buscar por nombre" value={query} onChange={event=>setQuery(event.target.value)} maxLength={80}/><button className="button primary"><Search size={16}/> Buscar</button></form>
  {search&&<Feedback error={discovery.error} loading={!discovery.data}><div className="stack">{discovery.data?.filter(person=>!friends.data?.some(item=>item.id===person.id)).map(person=><Person key={person.id} person={person} action={<button className="button secondary" disabled={busy} onClick={()=>update(person.id,'request')}>Enviar solicitud</button>}/>)}{!discovery.data?.some(person=>!friends.data?.some(item=>item.id===person.id))&&<Empty icon={Search} title="Sin usuarios disponibles"/>}</div></Feedback>}</section>
  <section className="panel community-card"><h2>Amistades</h2><Feedback error={friends.error} loading={!friends.data}><div className="stack">{friends.data?.map(person=><div className="stack" key={person.id}><Person person={person} action={<span className="chip">{({friend:'Amigo',received:'Recibida',sent:'Enviada',blocked:'Bloqueado'})[person.relation]}</span>}/><div className="actions">
   {person.relation==='received'&&<button className="button primary" disabled={busy} onClick={()=>update(person.id,'accept')}>Aceptar</button>}
   <button className="button secondary" disabled={busy} onClick={()=>update(person.id,person.relation==='blocked'?'unblock':person.relation==='received'?'reject':'remove')}>{({friend:'Eliminar amistad',received:'Rechazar',sent:'Cancelar solicitud',blocked:'Desbloquear'})[person.relation]}</button>
   {person.relation!=='blocked'&&<button className="button secondary" disabled={busy} onClick={()=>update(person.id,'block')}>Bloquear</button>}
  </div></div>)}{!friends.data?.length&&<Empty icon={Users} title="Todavía no tienes amigos"/>}</div></Feedback></section>
 </div>
}
function Clubs(){
 const {userId,go}=useApp()
 const resource=useResource<Data[]>(path+'/groups')
 const friends=useResource<Data[]>(path+'/friends')
 const [editing,setEditing]=useState<Data>(null)
 const {run,busy}=useAction()
 const call=(url:string,method='POST',data?:Data)=>run(async()=>{await api(path+'/groups'+url,method,data);resource.refresh();setEditing(null)})
 return <>
  <div className="toolbar"><button className="button primary" onClick={()=>setEditing({name:'',description:'',icon:'dumbbell'})}><Plus size={16}/> Crear grupo</button></div>
  <Feedback error={resource.error} loading={!resource.data}><div className="community-grid">{resource.data?.map(group=>{
   const Icon=groupIcons[group.icon]||Users
   return <section className="panel community-card" key={group.id}><div className="card-header"><div><h2>{group.name}</h2><p>{group.description}</p></div><div className="stat-icon green"><Icon size={18}/></div></div>
    {group.accepted?<><div className="toolbar"><button className="button secondary" onClick={()=>go('ranking/clasificacion?grupo='+group.id)}>Ver ranking</button><button className="button secondary" onClick={()=>go('ranking/actividad?grupo='+group.id)}>Actividad</button>{group.owner===userId&&<button className="button secondary" onClick={()=>setEditing(group)}>Editar</button>}</div><div className="stack">
    {group.members.map(person=><Person key={person.id} person={person} action={group.owner===userId&&person.id!==userId?<button className="button secondary" disabled={busy} onClick={()=>call('/'+group.id+'/members/'+person.id,'DELETE')}>{person.accepted?'Retirar':'Cancelar invitación'}</button>:undefined}/>)}</div>
    {group.owner===userId?<form className="toolbar" style={{marginTop:10}} onSubmit={event=>{event.preventDefault();const other=new FormData(event.currentTarget).get('friend');if(other)call('/'+group.id+'/members/'+other)}}><CustomSelect name="friend" aria-label="Amigo para invitar" required defaultValue="" options={[{value:"",label:"Elige un amigo",disabled:true}, ...(friends.data?.filter(person=>person.relation==='friend'&&!group.members.some(m=>m.id===person.id)).map(person=>({value:String(person.id),label:String(person.display)})) ?? [])]}/><button className="button primary" disabled={busy}>Invitar</button></form>:<button className="button secondary" style={{marginTop:9}} disabled={busy} onClick={()=>call('/'+group.id+'/members/'+userId,'DELETE')}>Salir del grupo</button>}</>:<div className="actions"><button className="button primary" disabled={busy} onClick={()=>call('/'+group.id+'/accept')}>Aceptar invitación</button><button className="button secondary" disabled={busy} onClick={()=>call('/'+group.id+'/members/'+userId,'DELETE')}>Rechazar</button></div>}
   </section>
  })}</div>{!resource.data?.length&&<section className="panel"><Empty title="Sin grupos todavía" icon={Users}>Crea un grupo para tener una clasificación privada.</Empty></section>}</Feedback>
  {editing&&<Modal title={editing.id?'Editar grupo':'Crear grupo'} onClose={()=>setEditing(null)}><form className="form" onSubmit={event=>{event.preventDefault();const values=Object.fromEntries(new FormData(event.currentTarget));call(editing.id?'/'+editing.id:'',editing.id?'PUT':'POST',values)}}><Field label="Nombre del grupo"><input name="name" required maxLength={70} defaultValue={editing.name}/></Field><Field label="Descripción"><textarea name="description" maxLength={300} defaultValue={editing.description}/></Field><Field label="Icono"><CustomSelect name="icon" defaultValue={editing.icon} options={[{value:"dumbbell",label:"Mancuerna"}, {value:"bolt",label:"Rayo"}, {value:"trophy",label:"Trofeo"}, {value:"target",label:"Diana"}]}/></Field><button className="button primary" disabled={busy}>Guardar grupo</button></form>{editing.id&&<details><summary>Eliminar grupo</summary><button className="button secondary danger" disabled={busy} onClick={()=>call('/'+editing.id,'DELETE')}>Confirmar eliminación</button></details>}</Modal>}
 </>
}
function ActivityFeed(){
 const {run,busy}=useAction()
 const {go,userId}=useApp()
 const groups=useResource<Data[]>(path+'/groups')
 const [club,setClub]=useState(new URLSearchParams(location.search).get('grupo')||'')
 const feed=useResource<Data[]>(path+'/feed'+(club?'?club='+encodeURIComponent(club):''))
 return <section className="panel community-card"><div className="card-header"><div><h2>Actividad compartida</h2><p>Entrenamientos, récords y logros visibles para ti</p></div><CustomSelect aria-label="Grupo de actividad" value={club} onValueChange={setClub} options={[{value:"",label:"Amigos"}, ...(groups.data?.filter(group=>group.accepted).map(group=>({value:String(group.id),label:String(group.name)})) ?? [])]}/></div>
  <Feedback error={feed.error} loading={!feed.data}><div className="stack">{feed.data?.map((item,i)=><div className="rank-row" key={i}><Avatar person={item}/><span className="rank-label"><button className="text-button" onClick={()=>go('perfil/'+item.id)}>{item.display}</button><EquippedTitle title={item.olympusTitle}/><small>{item.text} · {item.detail}</small><small>{dateLabel(item.date)}</small></span>{item.kind==='workout'&&item.id!==userId&&<button className="icon-button" disabled={busy} aria-pressed={item.cheered} aria-label="Felicitar" onClick={()=>run(async()=>{await api(path+'/feed/'+item.id+'/'+item.workout+'/cheer','POST');feed.refresh()})}><ThumbsUp size={17}/></button>}</div>)}</div>{!feed.data?.length&&<Empty icon={Flame} title="Sin actividad compartida"/>}</Feedback>
 </section>
}
function Notifications(){
 const {run,busy}=useAction()
 const result=useResource<Data[]>(path+'/notifications')
 return <><PageTitle title="Notificaciones" description="Solicitudes, invitaciones y novedades de tu comunidad." action={<button className="button secondary" disabled={busy||!result.data?.some(n=>!n.seen)} onClick={()=>run(async()=>{await api(path+'/notifications/read','POST');result.refresh()})}><Check size={16}/> Marcar leídas</button>}/>
 <section className="panel community-card"><Feedback error={result.error} loading={!result.data}><div className="stack">{result.data?.map(n=><div className={'rank-row '+(!n.seen?'own':'')} key={n.id}><Bell size={16}/><span className="rank-label">{n.message}<small>{[n.actor,dateLabel(n.created)].filter(Boolean).join(' · ')}</small></span></div>)}</div>{!result.data?.length&&<Empty icon={Bell} title="Estás al día"/>}</Feedback></section></>
}

function Competition({compare}:{compare:boolean}){
 const {exercises,prefs,userId,go}=useApp()
 const seed=exercises.filter(ex=>ex.id.startsWith('ex-'))
 const params=new URLSearchParams(location.search)
 const [metric,setMetric]=useState(compare?'load':'sessions')
 const [exercise,setExercise]=useState(params.get('ejercicio')||'')
 const [club,setClub]=useState(params.get('grupo')||'')
 const [period,setPeriod]=useState(compare?'year':'month')
 const [equipment,setEquipment]=useState('')
 const [muscle,setMuscle]=useState('')
 const [reps,setReps]=useState('5')
 const [start,setStart]=useState('')
 const [end,setEnd]=useState('')
 const [selected,setSelected]=useState<number[]>(params.has('atleta')?[userId,Number(params.get('atleta'))]:[])
 const [percent,setPercent]=useState(false)
 const groups=useResource<Data[]>(path+'/groups')
 const friends=useResource<Data[]>(compare?path+'/friends':'')
 const chosen=seed.find(ex=>ex.id===exercise)
 const required=needsExercise.has(metric)
 const dates={week:7,month:30,quarter:90,year:365,half:183}
 const query=new URLSearchParams({metric,compare:String(compare)})
 if(club)query.set('club',club)
 if(exercise&&required)query.set('exercise',exercise)
 if(equipment.trim()&&required)query.set('equipment',equipment.trim())
 if(metric==='atReps')query.set('reps',reps||'5')
 if(muscle&&!required)query.set('muscle',muscle)
 if(dates[period])query.set('start',shift(localDate(new Date(),prefs.timezone),1-dates[period]))
 if(period==='custom'){if(start)query.set('start',start);if(end)query.set('end',end)}
 if(compare)selected.forEach(id=>query.append('selected',String(id)))
 const resource=useResource<Data>(required&&!exercise?'':path+'/competition?'+query.toString())
 const entries:Data[]=resource.data?.entries||[]
 const own=entries.find(row=>row.id===userId)
 const leader=own&&entries.find(row=>row.position===own.position-1)
 const unit=({load:'kg',rm:'kg est.',atReps:'kg',relative:'× peso corporal',delta:'kg',percent:'%',volume:'kg',duration:'s',cardio:'s',distance:'km',pace:'km/h'})[metric]||''
 const format=(value:number)=>num(value,2)+(unit?' '+unit:'')
 const related=club?groups.data?.find(group=>group.id===Number(club))?.members||[]:[{id:userId,display:'Yo'},...(friends.data||[]).filter(person=>person.relation==='friend')]
 return <>
  <section className="panel filter-card">
   <div className="rank-filters">
    <Field label="Participantes"><CustomSelect value={club} onValueChange={next=>{setClub(next);setSelected([])}} options={[{value:"",label:"Amigos"}, ...(groups.data?.filter(group=>group.accepted).map(group=>({value:String(group.id),label:String(group.name)})) ?? [])]}/></Field>
    <Field label="Métrica"><CustomSelect value={metric} onValueChange={setMetric} options={Object.entries(scoreLabels).filter(([key])=>!compare||['load','rm','reps','volume','frequency','distance','cardio'].includes(key)).map(([key,label])=>({value:String(key),label:String(label)}))}/></Field>
    <Field label="Periodo"><CustomSelect value={period} onValueChange={setPeriod} options={Object.entries({week:'Últimos 7 días',month:'Últimos 30 días',quarter:'Últimos 90 días',half:'Últimos 6 meses',year:'Último año',all:'Histórico',custom:'Personalizado'}).map(([key,label])=>({value:String(key),label:String(label)}))}/></Field>
    {required?<Field label="Ejercicio"><CustomSelect value={exercise} onValueChange={setExercise} options={[{value:"",label:"Selecciona un ejercicio"}, ...seed.map(ex=>({value:String(ex.id),label:String(ex.name)}))]}/></Field>:<Field label="Grupo muscular"><CustomSelect value={muscle} onValueChange={setMuscle} options={[{value:"",label:"Todos"}, ...selectOptions(muscles)]}/></Field>}
    {required&&chosen&&(['Máquina','Polea','Smith','Prensa','Asistida'].includes(chosen.equipment)||chosen.mode==='smith')&&<Field label="Identificador de máquina"><input value={equipment} maxLength={80} onChange={event=>setEquipment(event.target.value)} placeholder="Referencia acordada"/></Field>}
    {metric==='atReps'&&<Field label="Repeticiones exactas"><input type="number" value={reps} min="1" max="100" onChange={event=>setReps(event.target.value)}/></Field>}
    {period==='custom'&&<><Field label="Desde"><input type="date" value={start} onChange={event=>setStart(event.target.value)}/></Field><Field label="Hasta"><input type="date" value={end} onChange={event=>setEnd(event.target.value)}/></Field></>}
   </div>
   {compare&&<div className="actions" style={{marginTop:10}}>{related.filter(person=>person.accepted!==false).map(person=><label className="check chip" key={person.id}><input type="checkbox" checked={selected.includes(person.id)} onChange={event=>setSelected(event.target.checked?[...selected,person.id]:selected.filter(id=>id!==person.id))}/>{person.display}</label>)}<label className="check chip"><input type="checkbox" checked={percent} onChange={event=>setPercent(event.target.checked)}/> Variación porcentual</label></div>}
  </section>
  <section className="panel community-card">
   <div className="card-header"><div><h2>{compare?'Comparador de progreso':'Clasificación'}</h2><p>{chosen?.name||scoreLabels[metric]} · Marcas autorregistradas{metric==='rm'?' · Fórmula Epley (1 a 10 reps)':''}</p></div><Trophy size={20}/></div>
   <Feedback error={resource.error} loading={(!required||Boolean(exercise))&&!resource.data}>
   {!entries.length?<Empty icon={Trophy} title={required&&!exercise?'Selecciona un ejercicio':'Sin marcas comparables'}>{resource.data?.reason||'Aparecerán resultados cuando haya sesiones completas compatibles y permiso para compartirlas.'}</Empty>:compare?<Comparison entries={entries} percent={percent} format={format} metric={metric}/>:<>
    {own&&<div className="rank-row own" style={{marginBottom:10}}><Medal size={21}/><span className="rank-label"><b>Mi posición · {own.position}.</b><small>{own.progress!=null?'Progreso '+num(own.progress,1)+' %':''}{leader?' · Diferencia '+format(leader.score-own.score):''}</small></span><b>{format(own.score)}</b></div>}
    <div className="podium">{entries.slice(0,3).map(row=><button key={row.id} onClick={()=>go('perfil/'+row.id)}><Medal className="medal" size={18}/><Avatar person={row}/><b>{row.position}. {row.display}</b><EquippedTitle title={row.olympusTitle}/><small>{format(row.score)}</small></button>)}</div>
    <div className="stack">{entries.map(row=><button className={'rank-row '+(row.id===userId?'own':'')} key={row.id} onClick={()=>go('perfil/'+row.id)}><em>{row.position}.</em><Avatar person={row}/><span className="rank-label"><b>{row.display}</b><EquippedTitle title={row.olympusTitle}/><small>{dateLabel(row.date)} · {row.sessions} sesiones</small></span><b>{format(row.score)}</b></button>)}</div>
   </>}
   </Feedback>
  </section>
 </>
}
function Comparison({entries,percent,format,metric}:{entries:Data[],percent:boolean,format:(value:number)=>string,metric:string}){
 const byDay=new Map<string,Data>()
 for(const entry of entries){
   let count=0
   for(const point of entry.points){
     count+=point.value
     const day=byDay.get(point.date)||{date:point.date}
     const value=metric==='frequency'?count:point.value
     const base=entry.points[0]?.value
     day['person'+entry.id]=percent?(base?(value/base-1)*100:null):value
     byDay.set(point.date,day)
   }
 }
 const data=[...byDay.values()].sort((a,b)=>a.date.localeCompare(b.date))
 return <><ResponsiveContainer width="100%" height={235}><LineChart data={data} margin={{top:8,right:12,bottom:3,left:0}}><CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 5"/><XAxis dataKey="date" tickFormatter={dateLabel} minTickGap={23} tick={{fill:'var(--muted)',fontSize:11}}/><YAxis width={47} tick={{fill:'var(--muted)',fontSize:11}}/><Tooltip labelFormatter={dateLabel} formatter={(value:number)=>percent?num(value,1)+' %':format(value)} contentStyle={{background:'var(--panel)',borderColor:'var(--line)'}}/>{entries.map((person,i)=><Line key={person.id} dataKey={'person'+person.id} name={person.display} stroke={hues[i%hues.length]} strokeWidth={2} dot={{r:3}} connectNulls isAnimationActive={false}/>)}</LineChart></ResponsiveContainer>
  <div className="stack">{entries.map((person,index)=><div className="rank-row" key={person.id}><span className="chip" style={{color:hues[index%hues.length]}}>●</span><span className="rank-label"><b>{person.display}</b><EquippedTitle title={person.olympusTitle}/><small>Último {format(person.latest)} · Mejor {format(person.best)}{person.bestReps?' · '+person.bestReps+' reps':''}</small><small>{person.sessions} sesiones{person.progress!=null?' · '+num(person.progress,1)+' % de cambio':''}</small></span></div>)}</div>
 </>
}
