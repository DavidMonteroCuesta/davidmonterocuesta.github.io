import {useEffect,useRef,useState,type CSSProperties} from 'react'
import {ImagePlus,RotateCcw,Sparkles} from 'lucide-react'
import CustomSelect from '../components/CustomSelect'
import {dateLabel,Empty,Field,PageTitle,type Data,useAction,useApp} from '../core'
import {AthleteAvatar,EquippedTitle,RankBadge,RankTag,TitleBadge} from '../olympus/RankArt'
import {rankInfo,rarities} from '../olympus/model'
import {checked,rpc,session,supabase} from '../services/supabase'
import {CommunityGate,QueryState,useQuery,useRewardCue} from './shared'
const tabs={banner:'Banners',background:'Fondos',frame:'Marcos',titles:'Títulos',badges:'Insignias destacadas'}
const initial={banner:null,background:null,frame:null,badges:[],stats:[],motion:true,position_x:50,position_y:50}
const statLabels={workouts:'Entrenamientos',records:'Récords',wins:'Victorias válidas'}
const badgeShape=(badge:Data)=>{
 if(badge.kind==='title')return <TitleBadge title={{id:badge.asset,title:badge.label,rarity:badge.rarity}} size={44}/>
 if(badge.kind==='season')return <RankBadge rank={Number(badge.asset)} size={44}/>
 return <svg viewBox="0 0 64 64" width="38" height="38" aria-hidden="true"><use href={'/beyond-art.svg#mission-'+(badge.rarity==='mythic'?'legendary':badge.rarity)}/></svg>
}
function Banner({id,custom,x=50,y=50}:{id?:string;custom?:string;x?:number;y?:number}){
 if(custom)return <img className="beyond-banner" loading="lazy" src={custom} alt="" style={{objectPosition:x+'% '+y+'%'}}/>
 if(!id||id==='custom')return null
 return <svg className="beyond-banner" viewBox="0 0 960 280" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><use href={'/beyond-art.svg#banner-'+id}/></svg>
}
function useSignedBanner(path?:string){
 const [url,setUrl]=useState<string>()
 useEffect(()=>{
  let active=true;setUrl(undefined)
  if(path)supabase.storage.from('forge-banners').createSignedUrl(path,180).then(result=>{
   if(active&&!result.error)setUrl(result.data.signedUrl)
  })
  return()=>{active=false}
 },[path])
 return url
}
function PlayerArtwork({athlete,config,items,badges=[],level,rank,stats={},custom}:{athlete:Data;config:Data;items:Data[];badges?:Data[];level?:number;rank?:Data;stats?:Data;custom?:string}){
 const ref=useRef<HTMLElement>(null)
 const [visible,setVisible]=useState(false)
 useEffect(()=>{
  const observer=new IntersectionObserver(entries=>setVisible(entries[0].isIntersecting&&!document.hidden),{threshold:.15})
  observer.observe(ref.current)
  const hidden=()=>{if(document.hidden)setVisible(false);else if(ref.current?.getBoundingClientRect().top<innerHeight)setVisible(true)}
  document.addEventListener('visibilitychange',hidden)
  return()=>{observer.disconnect();document.removeEventListener('visibilitychange',hidden)}
 },[])
 const banner=items.find(item=>item.id===config.banner)
 const frame=items.find(item=>item.id===config.frame)
 const background=items.find(item=>item.id===config.background)
 const moving=config.motion!==false&&visible&&['epic','legendary','mythic'].includes(banner?.rarity)
 const style={'--player-frame':frame?.accent||'var(--line)','--player-bg':background?.accent||'var(--panel)','--player-glow':banner?.accent||'var(--lime)'} as CSSProperties
 const name=athlete.display||'FORGE'
 return <article ref={ref} className={'profile-hero beyond-player '+(moving?'has-motion':'')} data-frame={frame?.id} style={style}>
  <Banner id={config.banner} custom={custom||(!config.banner?athlete.banner:undefined)} x={config.position_x} y={config.position_y}/>
  <div className="beyond-player-main"><div className="profile-identity"><span className="beyond-avatar"><AthleteAvatar person={{...athlete,id:athlete.id||0,display:name}}/></span>
   <div><h1>{name}</h1>{athlete.username&&<p>@{athlete.username}{athlete.joined?' · Desde '+dateLabel(athlete.joined):''}</p>}<EquippedTitle title={athlete.olympusTitle}/></div>
  </div>
   {rank&&<RankTag score={rank as any}/>}
   {level!=null&&<span className="chip">Nivel {level}</span>}
   {athlete.bio&&<p className="muted">{athlete.bio}</p>}
   <div className="actions">{Object.entries(stats).map(([label,value])=><span className="chip" key={label}>{label} · {String(value)}</span>)}</div>
   {!!badges.length&&<div className="beyond-vitrine" aria-label="Insignias destacadas">{badges.map(badge=><span key={badge.id} title={badge.label}>{badgeShape(badge)}<small>{badge.label}</small></span>)}</div>}
  </div>
 </article>
}
export function PlayerCard({athlete}:{athlete:Data}){
 const profile=useQuery<Data>('forge_cosmetics',{p_action:'profile',p_args:{user:athlete.id}},Boolean(athlete.id))
 const data=profile.data||{}
 const custom=useSignedBanner(data.bannerPath)
 const stats={...data.stats}
 if(athlete.workouts!=null&&stats.Entrenamientos==null&&!data.card)stats.Entrenamientos=athlete.workouts
 if(athlete.records!=null&&stats.Récords==null&&!data.card)stats.Récords=athlete.records
 return <PlayerArtwork athlete={athlete} config={data.card||initial} items={data.cosmetics||[]} badges={data.badges} level={data.level??athlete.level} rank={data.rank} stats={stats} custom={custom}/>
}
async function cropBanner(file:File,x:number,y:number){
 if(file.size>10_000_000||!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Selecciona JPG, PNG o WebP de hasta 10 MB.')
 const bitmap=await createImageBitmap(file)
 try{
  if(bitmap.width*bitmap.height>30_000_000||bitmap.width<160||bitmap.height<80)throw new Error('La imagen debe medir al menos 160 × 80 px y tener menos de 30 MP.')
  const canvas=document.createElement('canvas');canvas.width=960;canvas.height=280
  const factor=Math.max(canvas.width/bitmap.width,canvas.height/bitmap.height)
  const w=bitmap.width*factor,h=bitmap.height*factor
  const ctx=canvas.getContext('2d');ctx.fillStyle='#19222b';ctx.fillRect(0,0,960,280)
  ctx.drawImage(bitmap,(960-w)*x/100,(280-h)*y/100,w,h)
  return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>{
   if(blob&&blob.size<=750000)resolve(blob);else reject(new Error('La imagen comprimida excede el límite.'))
  },'image/jpeg',.84))
 }finally{bitmap.close()}
}
export default function Cosmetics(){return <CommunityGate title="Personalización"><Editor/></CommunityGate>}
function Editor(){
 const query=useQuery<Data>('forge_cosmetics',{p_action:'claim'})
 return <><PageTitle title="Personalización" description="Crea tu tarjeta de atleta con recompensas ganadas en FORGE."/><QueryState query={query}/>
  {query.data&&<Customize data={query.data}/>}</>
}
function Customize({data}:{data:Data}){
 const {user,go,notify,prefs}=useApp()
 const {run,busy}=useAction()
 const identity=useQuery<Data>('forge_social',{p_action:'me'})
 const [catalog,setCatalog]=useState<Data[]>(data.catalog)
 const [draft,setDraft]=useState<Data>({...initial,...data.card,stats:data.card?.visible_stats||[]})
 const [tab,setTab]=useState('banner')
 const [rarity,setRarity]=useState('all')
 const [filter,setFilter]=useState('all')
 const [file,setFile]=useState<File>()
 const [preview,setPreview]=useState<string>()
 const [path,setPath]=useState<string>()
 const [hideReward,setHideReward]=useState(false)
 const current=useSignedBanner(path)
 useRewardCue(!hideReward&&data.awards?.length?data.awards.map(award=>award.id).join(','):undefined)
 useEffect(()=>{session().then(value=>{if(value)setPath(value.user.id+'/banner.jpg')}).catch(()=>{})},[])
 useEffect(()=>{
  if(!file){setPreview(undefined);return}
  const link=URL.createObjectURL(file)
  setPreview(link)
  return()=>URL.revokeObjectURL(link)
 },[file])
 const change=(key:string,value:unknown)=>setDraft(previous=>({...previous,[key]:value}))
 const selectFile=(next?:File)=>{
  if(!next)return
  if(next.size>10_000_000||!['image/jpeg','image/png','image/webp'].includes(next.type)){notify('Elige JPG, PNG o WebP de hasta 10 MB.');return}
  setFile(next);change('banner','custom')
 }
 const save=()=>run(async()=>{
  if(draft.banner==='custom'&&file){
   if(!path)throw new Error('Vuelve a iniciar sesión para subir un banner.')
   const blob=await cropBanner(file,draft.position_x,draft.position_y)
   checked(await supabase.storage.from('forge-banners').upload(path,blob,{contentType:'image/jpeg',upsert:true}))
  }
  const result=await rpc('forge_cosmetics',{p_action:'equip',p_args:{banner:draft.banner,background:draft.background,frame:draft.frame,
    badges:draft.badges,stats:draft.stats,motion:draft.motion,position_x:draft.position_x,position_y:draft.position_y}})
  setCatalog(result.catalog)
  if(file)setFile(undefined)
  notify('Personalización guardada')
 })
 const removeCustom=()=>run(async()=>{
  if(!path)return
  await rpc('forge_cosmetics',{p_action:'equip',p_args:{...draft,banner:null}})
  checked(await supabase.storage.from('forge-banners').remove([path]))
  setFile(undefined);change('banner',null);notify('Banner personal eliminado')
 })
 const visible=catalog.filter(item=>item.kind===tab&&(rarity==='all'||item.rarity===rarity)&&(filter==='all'||(filter==='earned'?Boolean(item.earned):!item.earned)))
 const badges=(draft.badges||[]).map(id=>data.badges.find(badge=>badge.id===id)).filter(Boolean)
 const requirement=(item:Data)=>item.metric==='rank'?rankInfo(item.target).label:item.metric==='level'?'Nivel '+item.target:item.metric==='wins'?item.target+' victorias válidas':item.target+' títulos'
 const move=(index:number,delta:number)=>{
  const choices=draft.badges.slice();[choices[index],choices[index+delta]]=[choices[index+delta],choices[index]];change('badges',choices)
 }
 return <div className="stack">
  <PlayerArtwork athlete={identity.data?.identity||{display:user}} items={catalog} config={{...draft,motion:draft.motion&&!prefs.olympusReduceMotion}}
   badges={badges} level={data.level} custom={draft.banner==='custom'?(preview||current):undefined}/>
  {!hideReward&&data.awards?.length>0&&<div className={'panel page-panel beyond-result '+(prefs.olympusAnimation!==false&&!prefs.olympusReduceMotion?'has-motion':'')}><Sparkles size={24}/><h2>Nuevos elementos</h2>
   <p>{data.awards.map(award=>award.name).join(' · ')}</p><button className="button secondary" onClick={()=>setHideReward(true)}>Continuar</button></div>}
  <nav className="segment-tabs" aria-label="Personalización">{Object.entries(tabs).map(([key,label])=><button key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}>{label}</button>)}</nav>
  {tab==='titles'&&<button className="button secondary" onClick={()=>go('perfil/titulos')}>Abrir colección de títulos</button>}
  {tab==='badges'&&<section className="panel page-panel"><h2>Vitrina · {badges.length}/5</h2>
   {badges.map((badge,i)=><div className="list-row" key={badge.id}>{badgeShape(badge)}<span>{badge.label}</span>
    <button className="icon-button" aria-label={'Adelantar '+badge.label} disabled={!i} onClick={()=>move(i,-1)}>↑</button>
    <button className="icon-button" aria-label={'Retrasar '+badge.label} disabled={i===badges.length-1} onClick={()=>move(i,1)}>↓</button>
    <button className="button secondary" onClick={()=>change('badges',draft.badges.filter(id=>id!==badge.id))}>Quitar</button></div>)}
   <div className="actions">{data.badges.filter(badge=>!draft.badges.includes(badge.id)).map(badge=><button className="button secondary" disabled={badges.length===5} key={badge.id}
    onClick={()=>change('badges',[...draft.badges,badge.id])}>{badgeShape(badge)}{badge.label}</button>)}</div>
  </section>}
  {['banner','background','frame'].includes(tab)&&<>
   <div className="form-grid"><Field label="Rareza"><CustomSelect value={rarity} onValueChange={setRarity} options={[{value:'all',label:'Todas las rarezas'},...Object.entries(rarities).map(([value,[label]])=>({value,label}))]}/></Field>
    <Field label="Estado"><CustomSelect value={filter} onValueChange={setFilter} options={[{value:'all',label:'Todos'},{value:'earned',label:'Obtenidos'},{value:'locked',label:'Bloqueados'}]}/></Field></div>
   {tab==='banner'&&<details className="panel page-panel inline-details"><summary><ImagePlus size={16}/> Banner propio</summary>
    <Field label="Imagen propia"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>selectFile(event.target.files?.[0])}/></Field>
    {['position_x','position_y'].map((key,i)=><Field key={key} label={i?'Posición vertical':'Posición horizontal'}><input type="range" min="0" max="100" value={draft[key]} onChange={event=>change(key,event.target.valueAsNumber)}/></Field>)}
    <div className="actions"><button className="button secondary" onClick={()=>{change('position_x',50);change('position_y',50)}}>Centrar recorte</button>
     <button className="button secondary danger" disabled={!current||busy} onClick={removeCustom}>Eliminar mi banner</button></div>
   </details>}
   <div className="beyond-tiles">{visible.map(item=><article className="panel beyond-mission" key={item.id}>
    {tab==='banner'?<Banner id={item.id}/>:<div className={'beyond-cosmetic-sample '+tab} style={{'--sample':item.accent} as CSSProperties}/>}
    <small style={{color:item.accent}}>{rarities[item.rarity]?.[0]}</small><h2>{item.name}</h2><p>{item.description}</p>
    <small>{item.earned?'Obtenido el '+dateLabel(item.earned):requirement(item)}</small>
    {!item.earned&&<progress aria-label={'Progreso de '+item.name} value={item.progress||0} max={item.target}/>}
    <button className="button secondary" disabled={!item.earned} aria-pressed={draft[tab]===item.id} onClick={()=>change(tab,item.id)}>{draft[tab]===item.id?'Seleccionado':item.earned?'Equipar':'Bloqueado'}</button>
   </article>)}</div>
   {!visible.length&&<Empty title="Sin elementos para este filtro"/>}
  </>}
  <div className="panel page-panel stack"><h2>Preferencias de la tarjeta</h2>
    <label className="check"><input type="checkbox" checked={draft.motion} onChange={event=>change('motion',event.target.checked)}/> Animar banners</label>
    <div className="actions">{Object.entries(statLabels).map(([key,label])=><label key={key} className="check chip"><input type="checkbox" checked={draft.stats.includes(key)} onChange={event=>change('stats',event.target.checked?[...draft.stats,key]:draft.stats.filter(item=>item!==key))}/>{label}</label>)}</div>
    <div className="actions"><button className="button primary" disabled={busy} onClick={save}>Guardar personalización</button>
     <button className="button secondary" onClick={()=>{setFile(undefined);setDraft(initial)}}><RotateCcw size={16}/> Restaurar predeterminados</button></div>
  </div>
 </div>
}
