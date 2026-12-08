import {useMemo,useState} from 'react'
import {Award,ChevronRight,Medal,Search,Share2,Swords,Trophy} from 'lucide-react'
import {CartesianGrid,Line,LineChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {Data,Empty,Field,fold,useAction,useApp} from '../core'
import CustomSelect,{selectOptions} from '../components/CustomSelect'
import {cloudEnabled,rpc} from '../services/supabase'
import {AthleteAvatar,EquippedTitle,LockedTitle,RankBadge,RankCard,RankTag,SeasonBadge,TitleBadge} from './RankArt'
import {markLabel,rankedMuscles,rankInfo,rarities,type BoardEntry,type Promotion,type RankHome,type Score} from './model'
import {useRankedHome,useRankedResource} from './service'

import {RankJourney} from '../beyond/RankJourney'

const views={personal:'Mis rangos',board:'Clasificación',compare:'Comparar',history:'Historial',titles:'Títulos',badges:'Insignias'}
const periodOptions=[{value:'current',label:'Últimos 90 días'},{value:'historical',label:'Histórico'}]
const modes=[{value:'absolute',label:'Fuerza absoluta'},{value:'relative',label:'Fuerza relativa'}]
const lineColors=['#b9f45d','#79bafa','#f49e78','#bf9cff','#76d3b3','#fae081']
const date=(value:string)=>new Intl.DateTimeFormat('es-ES',{dateStyle:'medium',timeZone:'Europe/Madrid'}).format(new Date(value))
const find=(scores:Score[],scope:string,subject:string,mode:string)=>scores.find(s=>s.scope===scope&&s.subject===subject&&s.mode===mode)
const exerciseLabel=(list:Data[],id:string)=>list.find(ex=>ex.id===id)?.name||id
const rankingTitle=(exercises:Data[],scope:string,subject:string)=>scope==='global'?'Rango global':scope==='exercise'?exerciseLabel(exercises,subject):subject

export default function RankedPage({initial='personal',compact=false}:{initial?:keyof typeof views;compact?:boolean}){
  const {exercises,go}=useApp()
  const [view,setView]=useState(new URLSearchParams(location.search).get('vista')==='history'&&!compact?'history':initial)
  const [period,setPeriod]=useState('current')
  const [mode,setMode]=useState('absolute')
  const [muscle,setMuscle]=useState(new URLSearchParams(location.search).get('musculo')||'')
  const result=useRankedHome(period)
  const home=result.data
  if(!cloudEnabled)return <div className="panel"><Empty title="FORGE Ranked usa Supabase" icon={Swords}/></div>
  return <section className="olympus-page" aria-label="Road to Olympus">
    {!compact&&<nav className="olympus-tabs" aria-label="Road to Olympus">{Object.entries(views).map(([key,label])=>
      <button key={key} className="button secondary" aria-pressed={view===key} onClick={()=>setView(key as keyof typeof views)}>{label}</button>)}</nav>}
    {result.error&&<p className="error" role="alert">{result.error} <button className="button secondary" onClick={result.refresh}>Reintentar</button></p>}
    {!result.error&&!home&&<div className="loading" role="status">Cargando rangos…</div>}
    {home&&(view==='personal'||view==='board'||view==='compare')&&<div className="olympus-controls">
      <Field label="Periodo competitivo"><CustomSelect value={period} onValueChange={setPeriod}
        options={[...periodOptions,...home.seasons.map(season=>({value:season.id,label:season.name}))]}/></Field>
      <Field label="Modalidad"><CustomSelect value={mode} onValueChange={setMode} options={modes}/></Field>
    </div>}
    {home&&mode==='relative'&&!home.relative&&['personal','board','compare'].includes(view)&&
       <p className="olympus-note">Para clasificar en fuerza relativa, autoriza su uso en la privacidad de tu perfil. <button className="text-button" onClick={()=>go('perfil')}>Abrir perfil <ChevronRight size={14}/></button></p>}
    {home&&view==='personal'&&<PersonalRanks {...{home,mode,muscle,setMuscle}} onCompare={()=>setView('compare')} onHistory={()=>setView('history')}/>}
    {home&&(view==='board'||view==='compare')&&<CompetitiveBoard key={view} home={home} compare={view==='compare'} {...{period,mode,muscle}}/>}
    {home&&view==='history'&&<RankHistory events={home.events} names={exercises}/>}
    {home&&view==='titles'&&<TitleGallery home={home} refresh={result.refresh}/>}
    {view==='badges'&&<BadgeGallery/>}
  </section>
}

function PersonalRanks({home,mode,muscle,setMuscle,onCompare,onHistory}:{home:RankHome;mode:string;muscle:string;setMuscle:(v:string)=>void;onCompare:()=>void;onHistory:()=>void}){
  const {exercises}=useApp()
  const global=find(home.scores,'global','global',mode)
  const best=home.scores.filter(s=>s.mode===mode&&s.scope==='muscle'&&s.subject!=='Cardio').sort((a,b)=>Number(b.official)-Number(a.official)||b.points-a.points)[0]
  const selected=find(home.scores,'muscle',muscle,mode)
  const lastChange=(group:string)=>home.events.find(event=>event.mode===mode&&event.scope==='muscle'&&event.subject===group)
  const season=home.seasons.find(s=>s.id===home.id)
  const months=season&&date(season.starts)+' – '+date(new Date(Date.parse(season.ends)-86400000).toISOString())
  return <>
    <header className="olympus-hero">
      <div className="olympus-hero-content"><span className="olympus-overline"><Swords size={16}/> FORGE RANKED · V{home.version}</span>
        <h2>Road to<br/><em>Olympus</em></h2>
        <div className="olympus-athlete"><AthleteAvatar person={home.identity}/><span><b>{home.identity.display}</b><EquippedTitle title={home.identity.olympusTitle}/></span></div>
        {best&&<p>Mejor grupo · <b>{best.subject}</b>{best.official?'':' · Provisional'}</p>}
      </div>
      <div className="olympus-hero-medal"><RankBadge rank={global?.rank} size={154}/></div>
    </header>
    <RankJourney score={global} scope="global"/>
    {season&&<div className="panel olympus-season"><Trophy size={20}/><span><b>{season.name}</b><small>{months} · Reglas v{season.version}</small></span>
      {home.rewards.filter(item=>item.season===season.id).map(item=><span className="olympus-athlete" key={item.season}><SeasonBadge season={item.season} rank={item.rank}/> Insignia de temporada</span>)}</div>}
    <div className="olympus-section-head"><h2>Rangos musculares</h2><button className="text-button" onClick={onHistory}>Ver ascensos <ChevronRight size={15}/></button></div>
    <div className="olympus-grid">{rankedMuscles.map(group=>{
      const score=find(home.scores,'muscle',group,mode)
      const change=lastChange(group)
      return <RankCard key={group} label={group} score={score}
        helper={score?score.coverage+'/'+score.needed+' familias'+(change?' · ↑ '+date(change.captured):''):'Pendiente de marcas compatibles'}
        action={()=>setMuscle(muscle===group?'':group)}/>
    })}</div>
    {muscle&&<section className="panel olympus-panel" aria-label={'Detalle de '+muscle}>
      <div className="card-header"><div><h2>{muscle}</h2><p>{selected?rankInfo(selected.rank).label:'Sin clasificar'} · Mejores ejercicios por familia</p></div>
      <button className="button secondary" onClick={onCompare}>Comparar</button></div>
      <RankJourney score={selected} scope="muscle"/>
      <p className="olympus-note">Cuenta la mejor variante de cada familia. Para un rango definitivo hacen falta al menos dos familias y el 60 % del peso configurado.</p>
      {home.scores.some(score=>score.mode===mode&&score.scope==='subgroup'&&score.muscle===muscle)&&
       <details className="olympus-details"><summary>Subgrupos registrados</summary><div className="actions">
        {home.scores.filter(score=>score.mode===mode&&score.scope==='subgroup'&&score.muscle===muscle).map(score=>
         <span className="chip" key={score.subject}>{score.subject} · {score.points} pts orientativos</span>)}
       </div></details>}
      <div className="stack">{home.families.filter(family=>family.muscle===muscle).map(family=>{
        const score=find(home.scores,'family',family.id,mode)
        const best=home.scores.filter(item=>item.scope==='exercise'&&item.family===family.id&&item.mode===mode)
          .sort((a,b)=>Number(b.official)-Number(a.official)||b.points-a.points)[0]
        return <details className="olympus-details" key={family.id}><summary><span><strong>{family.label}</strong> · {Math.round(family.weight*100)} %</span><RankTag score={score}/></summary>
          <p>{best?'Mejor variante · '+exerciseLabel(exercises,best.subject)+' · '+best.points+' pts':'Familia pendiente de una marca válida'}</p>
          {home.rules.filter(rule=>rule.family===family.id).map(rule=>{
            const own=find(home.scores,'exercise',rule.exercise,mode)
            return <span className="olympus-exercise-row" key={rule.exercise}><span>{exerciseLabel(exercises,rule.exercise)}{rule.subgroup&&<small>{rule.subgroup}</small>}{own?.record&&<small>{markLabel(own.record)}</small>}</span><RankTag score={own} provisional={rule.calibration==='provisional'}/></span>
          })}
        </details>
      })}</div>
    </section>}
    <details className="panel olympus-panel olympus-details"><summary>Cómo se calculan los puntos</summary>
      <p>La referencia de cada ejercicio convierte la mejor marca en puntos de juego. Hace falta registrar marcas válidas en dos fechas. Las máquinas requieren una variante calibrada. Los calentamientos y sesiones abiertas quedan excluidos.</p>
      <p>Cuando se usa, Epley estima el 1RM a partir de 2–10 repeticiones. La puntuación distingue cargas por mancuerna y totales. No mide la fuerza clínica ni la calidad técnica.</p>
    </details>
  </>
}

function CompetitiveBoard({home,compare,period,mode,muscle}:{home:RankHome;compare:boolean;period:string;mode:string;muscle:string}){
  const {exercises,go}=useApp()
  const [scope,setScope]=useState(muscle?'muscle':'global')
  const [subject,setSubject]=useState(muscle||'global')
  const [club,setClub]=useState('')
  const [focus,setFocus]=useState<string[]>()
  const clubs=useRankedResource<Data[]>('forge_social',{p_action:'groups'})
  const result=useRankedResource<{entries:BoardEntry[];version:number}>('forge_ranked_board',
    {p_scope:scope,p_subject:subject,p_mode:mode,p_period:period,p_club:club?Number(club):null,p_compare:compare},Boolean(subject))
  const rows=result.data?.entries||[]
  const own=rows.find(row=>row.own)
  const following=own&&rows.filter(row=>row.position<own.position).at(-1)
  const participants=focus??rows.slice(0,6).map(row=>String(row.id))
  const plotted=rows.filter(row=>participants.includes(String(row.id)))
  const series=new Map<string,Record<string,number|string>>()
  for(const row of plotted)for(const point of row.history){
    const value=series.get(point.date)||{date:point.date}
    value[String(row.id)]=point.points
    series.set(point.date,value)
  }
  const points=[...series.values()].sort((a,b)=>String(a.date).localeCompare(String(b.date)))
  const options=scope==='muscle'?selectOptions(rankedMuscles):home.rules.map(rule=>({value:rule.exercise,label:exerciseLabel(exercises,rule.exercise)}))
  return <section className="panel olympus-panel">
    <div className="card-header"><div><h2>{compare?'Comparación competitiva':'Clasificación competitiva'}</h2><p>Solo rangos definitivos con autorización</p></div><Trophy size={20}/></div>
    <div className="olympus-controls">
      <Field label="Ámbito"><CustomSelect value={scope} onValueChange={next=>{setScope(next);setSubject(next==='global'?'global':next==='muscle'?'Pecho':'');setFocus(undefined)}}
        options={[{value:'global',label:'Rango global'},{value:'muscle',label:'Músculo'},{value:'exercise',label:'Ejercicio'}]}/></Field>
      {scope!=='global'&&<Field label={scope==='muscle'?'Músculo competitivo':'Ejercicio competitivo'}><CustomSelect value={subject} onValueChange={value=>{setSubject(value);setFocus(undefined)}} options={scope==='exercise'?[{value:'',label:'Elige un ejercicio'},...options]:options}/></Field>}
      <Field label="Participantes"><CustomSelect value={club} onValueChange={value=>{setClub(value);setFocus(undefined)}}
        options={[{value:'',label:'Amigos'},...(clubs.data||[]).filter(g=>g.accepted).map(g=>({value:String(g.id),label:g.name}))]}/></Field>
    </div>
    {result.error&&<p className="error">{result.error}</p>}
    {!result.error&&subject&&!result.data&&<p className="loading" role="status">Consultando clasificación…</p>}
    {(!subject||result.data&&!rows.length)&&<Empty icon={Trophy} title={subject?'Aún no hay rangos compartidos':'Elige un ejercicio'}/>}
    {own&&<div className="olympus-own"><span><strong>Mi posición · {own.position}.</strong><small>{rankingTitle(exercises,scope,subject)} · {own.points} pts{following?' · A '+(following.points-own.points)+' pts de la posición anterior':''}</small></span><RankBadge rank={own.rank} size={45}/></div>}
    {!compare&&rows.length>0&&<div className="olympus-podium">{rows.slice(0,3).map(row=><button type="button" className="olympus-standing" key={row.id} onClick={()=>go('perfil/'+row.id)}>
      <span>{row.position}.º</span><AthleteAvatar person={row}/><RankBadge rank={row.rank} size={64}/><b>{row.display}</b><EquippedTitle title={row.olympusTitle}/><small>{row.points} pts</small>
    </button>)}</div>}
    {compare&&rows.length>0&&<><fieldset className="olympus-athlete-filters"><legend>Atletas en la gráfica</legend>{rows.map(row=>
      <label className="check chip" key={row.id}><input type="checkbox" checked={participants.includes(String(row.id))}
        onChange={event=>setFocus(event.target.checked?[...participants,String(row.id)]:participants.filter(id=>id!==String(row.id)))} disabled={participants.length>=6&&!participants.includes(String(row.id))}/>{row.display}</label>)}</fieldset>
      {points.length?<div className="olympus-chart"><ResponsiveContainer width="100%" height={220}><LineChart data={points} margin={{left:0,right:10,top:8}}>
        <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 4"/>
        <XAxis dataKey="date" tickFormatter={d=>String(d).slice(5)} tick={{fill:'var(--muted)',fontSize:11}}/>
        <YAxis domain={[0,1000]} width={43} tick={{fill:'var(--muted)',fontSize:11}}/>
        <Tooltip labelFormatter={value=>date(String(value))} contentStyle={{background:'var(--raised)',borderColor:'var(--line)'}}/>
        {plotted.map((row,index)=><Line key={row.id} dataKey={String(row.id)} name={row.display} stroke={lineColors[index]} connectNulls
          strokeWidth={2} dot={{r:3}} isAnimationActive={false}/>)}
      </LineChart></ResponsiveContainer></div>:<Empty icon={Swords} title="Sin trayectoria semanal comparable"/>}</>}
    <div className="stack">{rows.map(row=><div className={'olympus-leader '+(row.own?'is-own':'')} key={row.id}>
      <button type="button" className="olympus-leader-main" onClick={()=>go('perfil/'+row.id)}>
        <span>{row.position}.</span><AthleteAvatar person={row}/><span className="olympus-rank-copy"><b>{row.display}</b><EquippedTitle title={row.olympusTitle}/>
          <small>{rankInfo(row.rank).label}{row.positionChange?' · '+(row.positionChange>0?'↑ ':'↓ ')+Math.abs(row.positionChange):''}</small></span>
        <RankBadge rank={row.rank} size={34}/><b>{row.points} pts</b></button>
      {compare&&<div className="olympus-leader-detail"><small>{markLabel(row.record)||'Puntuación agregada'}{own&&!row.own?' · '+(row.points-own.points)+' pts respecto a ti':''}
        {row.strongest&&' · '+row.strongest.muscle+' destaca con '+row.strongest.points+' pts'}</small>
        {!!row.ascents?.length&&<details><summary>Ascensos recientes</summary>{row.ascents.map((event,index)=><span key={index}>{date(event.day)} · {rankInfo(event.before).label} → {rankInfo(event.after).label}</span>)}</details>}</div>}
    </div>)}</div>
  </section>
}

export async function exportPromotion(event:Promotion,name:string){
  const info=rankInfo(event.after_rank)
  const escape=(value:string)=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[char])
  const documentSvg=await fetch('/olympus-badges.svg').then(response=>response.text())
  const symbol=new DOMParser().parseFromString(documentSvg,'image/svg+xml').getElementById(info.id)
  if(!symbol)throw new Error('Insignia no disponible')
  const image='<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">'+
    '<rect width="640" height="360" rx="26" fill="#121619"/><g transform="translate(238 11) scale(1.28)">'+symbol.innerHTML+'</g>'+
    '<g fill="#f3f5f2" text-anchor="middle" font-family="system-ui,sans-serif">'+
    '<text x="320" y="195" font-size="17">FORGE · ROAD TO OLYMPUS</text>'+
    '<text x="320" y="235" font-size="25">'+escape(name.slice(0,48))+'</text>'+
    '<text x="320" y="281" font-size="33" fill="'+info.color+'">'+escape(info.label)+'</text>'+
    '<text x="320" y="317" font-size="19">'+event.after_points+' puntos</text></g></svg>'
  const file=new File([image],'forge-ascenso.svg',{type:'image/svg+xml'})
  if(navigator.canShare?.({files:[file]})){
    try{await navigator.share({files:[file],title:'Mi ascenso en FORGE'});return}catch(error){if(error.name==='AbortError')return}
  }
  const url=URL.createObjectURL(file)
  const link=document.createElement('a')
  link.href=url
  link.download=file.name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function RankHistory({events,names}:{events:Promotion[];names:Data[]}){
  const {run,busy}=useAction()
  const {openWorkout,store}=useApp()
  return <section className="panel olympus-panel"><h2>Historial de ascensos</h2>
    {!events.length?<Empty icon={Award} title="Todavía no hay ascensos nuevos">Tu clasificación inicial se calcula con tus entrenamientos existentes.</Empty>:
      <div className="stack">{events.map(event=>{
        const label=rankingTitle(names,event.scope,event.subject)
        return <article className="olympus-history" key={event.id}><RankBadge rank={event.after_rank} size={43}/>
          <span><b>{label}</b><small>{rankInfo(event.before_rank).label} → {rankInfo(event.after_rank).label} · {event.after_points} pts</small>
          <small>{date(event.captured)} · {event.season||'Sin temporada'} · v{event.version} · {event.mode==='absolute'?'Absoluta':'Relativa'}</small>
          {event.data.best&&<small>{markLabel(event.data.best)}</small>}
          {event.data.titles?.length>0&&<small>{event.data.titles.map(title=>title.title).join(' · ')}</small>}
          {(store.workout||[]).some(workout=>workout.id===event.workout)&&<button type="button" className="text-button" onClick={()=>openWorkout(event.workout)}>Ver entrenamiento</button>}</span>
          <button type="button" className="icon-button" disabled={busy} aria-label={'Compartir ascenso de '+label} onClick={()=>run(()=>exportPromotion(event,label))}><Share2 size={16}/></button></article>
      })}</div>}
  </section>
}

function TitleGallery({home,refresh}:{home:RankHome;refresh:()=>void}){
  const {run,busy}=useAction()
  const [query,setQuery]=useState('')
  const [filter,setFilter]=useState('all')
  const [sort,setSort]=useState('rarity')
  const [rarity,setRarity]=useState('all')
  const unlocked=home.titles.filter(title=>title.earned).length
  const rarityOrder=Object.keys(rarities)
  const visible=useMemo(()=>home.titles.filter(title=>(filter==='all'||(filter==='unlocked'?Boolean(title.earned):!title.earned))&&(rarity==='all'||title.rarity===rarity)&&fold(title.title).includes(fold(query)))
    .sort((a,b)=>(sort==='date'?(b.earned||'').localeCompare(a.earned||''):rarityOrder.indexOf(b.rarity)-rarityOrder.indexOf(a.rarity))||a.title.localeCompare(b.title,'es')),[home.titles,filter,sort,query,rarity])
  return <section className="panel olympus-panel olympus-collection"><div className="card-header"><div><h2>Colección de títulos</h2><p>{unlocked} de {home.titles.length} títulos · {Math.round(100*unlocked/Math.max(1,home.titles.length))} %</p></div><Medal size={22}/></div>
    {home.rewards.length>0&&<div className="actions" aria-label="Insignias de temporadas cerradas">
      {home.rewards.map(reward=><SeasonBadge key={reward.season} season={reward.season} rank={reward.rank}/>)}
    </div>}
    <progress aria-label="Progreso de la colección" max={home.titles.length} value={unlocked}/>
    <div className="olympus-controls"><Field label="Buscar título"><input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></Field>
      <Field label="Estado del título"><CustomSelect value={filter} onValueChange={setFilter} options={[{value:'all',label:'Todos'},{value:'unlocked',label:'Obtenidos'},{value:'locked',label:'Bloqueados'}]}/></Field>
      <Field label="Rareza"><CustomSelect value={rarity} onValueChange={setRarity} options={[{value:'all',label:'Todas las rarezas'},...Object.entries(rarities).map(([value,[label]])=>({value,label}))]}/></Field>
      <Field label="Orden de títulos"><CustomSelect value={sort} onValueChange={setSort} options={[{value:'rarity',label:'Rareza'},{value:'date',label:'Fecha de obtención'}]}/></Field></div>
    <div className="olympus-tiles">{visible.map(title=><article className="olympus-title-card" key={title.id} data-rarity={title.rarity}>
      <TitleBadge title={title} size={72} locked={!title.earned}/><small style={{color:rarities[title.rarity][1]}}>{rarities[title.rarity][0]}</small>
      <h3>{title.title}</h3><p>{title.condition}</p>
      {title.target!=null&&<progress aria-label={'Progreso de '+title.title} max={title.target} value={title.progress||0}/>}
      {title.earned?<><small>{date(title.earned)}</small><button type="button" className="button secondary" disabled={busy} onClick={()=>run(async()=>{await rpc('forge_ranked_equip',{p_title:title.equipped?null:title.id});refresh()})}>{title.equipped?'Desequipar':'Equipar'}</button></>:<LockedTitle>Bloqueado</LockedTitle>}
    </article>)}</div>
    {!visible.length&&<Empty icon={Search} title="Sin títulos que coincidan"/>}
  </section>
}

function BadgeGallery(){
  return <section className="panel olympus-panel"><h2>Insignias competitivas</h2><div className="olympus-tiles">
    {Array.from({length:34},(_,index)=>{
      const info=rankInfo(index+1)
      return <article key={info.id} className="olympus-title-card"><RankBadge rank={index+1} size={72}/><strong style={{color:info.color}}>{info.label}</strong><small>{info.hint}</small><small>{info.floor}–{info.next===null?1000:info.next-1} pts</small></article>
    })}</div>
  </section>
}
