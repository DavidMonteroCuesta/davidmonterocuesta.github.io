import {useEffect,useRef,useState,type CSSProperties} from 'react'
import {Award,ChevronRight,Sparkles} from 'lucide-react'
import {Modal,useAction,useApp} from '../core'
import {rpc} from '../services/supabase'
import {RankBadge,TitleBadge} from './RankArt'
import {markLabel,rankInfo,rarities,type Promotion,type Title} from './model'
import {rankedUpdate} from './service'

type Inbox={events:Promotion[];titles:Title[]}
const particles=Array.from({length:12},(_,index)=>({angle:index*30,radius:index%2===0?102:73}))

function sound(rank:number){
  try{
    const audio=new AudioContext()
    if(audio.state!=='running'){void audio.close();return}
    const oscillator=audio.createOscillator()
    const gain=audio.createGain()
    oscillator.type=rank>=31?'triangle':'sine'
    oscillator.frequency.setValueAtTime(264+12*rank,audio.currentTime)
    oscillator.frequency.exponentialRampToValueAtTime(550+18*rank,audio.currentTime+.28)
    gain.gain.setValueAtTime(.06,audio.currentTime)
    gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.34)
    oscillator.connect(gain);gain.connect(audio.destination)
    oscillator.onended=()=>void audio.close()
    oscillator.start();oscillator.stop(audio.currentTime+.36)
  }catch{/* Unsupported audio must not block a celebration. */}
}

export default function Celebration({recording}:{recording:boolean}){
  const {userId,prefs,exercises,store,go}=useApp()
  const [notice,setNotice]=useState<Inbox>()
  const [visible,setVisible]=useState(!document.hidden)
  const recordingRef=useRef(recording)
  const check=useRef<()=>void>(undefined)
  useEffect(()=>{
    recordingRef.current=recording
    if(!recording)check.current?.()
  },[recording])
  const pending=useRef(false)
  const {run,busy}=useAction()
  useEffect(()=>{
    if(!userId)return
    let live=true
    const reveal=async()=>{
      if(pending.current||document.hidden||recordingRef.current||!navigator.onLine)return
      pending.current=true
      try{
        const result:Inbox=await rpc('forge_ranked_inbox')
        if(live&&(result.events.length||result.titles.length)){
          setNotice(previous=>previous?{events:[...previous.events,...result.events],titles:[...previous.titles,...result.titles]}:result)
          if(prefs.olympusSound&&!recordingRef.current&&!document.hidden)sound(result.events[0]?.after_rank||1)
          if(prefs.olympusVibration&&!recordingRef.current&&!document.hidden)navigator.vibrate?.(55)
        }
      }catch{/* An older database or an offline connection leaves the workout usable. */}
      finally{pending.current=false}
    }
    const updated=(event:Event)=>{if((event as CustomEvent).detail?.owner===userId&&((event as CustomEvent).detail?.workout))void reveal()}
    const visibility=()=>{setVisible(!document.hidden);void reveal()}
    check.current=reveal
    void reveal()
    window.addEventListener(rankedUpdate,updated)
    document.addEventListener('visibilitychange',visibility)
    window.addEventListener('online',reveal)
    return()=>{
      live=false
      check.current=undefined
      window.removeEventListener(rankedUpdate,updated)
      document.removeEventListener('visibilitychange',visibility)
      window.removeEventListener('online',reveal)
    }
  },[userId,prefs.olympusSound,prefs.olympusVibration])
  if(!notice||recording)return null
  const getName=(event:Promotion)=>event.scope==='global'?'Rango global':event.scope==='muscle'?event.subject:
    exercises.find(ex=>ex.id===event.subject)?.name||event.subject
  const meaningful=[...notice.events].sort((a,b)=>(b.after_rank-(b.before_rank||0))-(a.after_rank-(a.before_rank||0))||b.after_rank-a.after_rank)
  const primary=meaningful[0]
  const title=notice.titles[0]
  const info=rankInfo(primary?.after_rank)
  const tierChange=rankInfo(primary?.before_rank).tier!==info.tier
  const duration=(prefs.olympusDuration||2)*(tierChange||!primary?1:.55)
  const motion=prefs.olympusAnimation!==false&&prefs.olympusReduceMotion!==true
  const responsible=new Set(meaningful.map(event=>event.workout))
  const records=store.analytics?.records?.filter(record=>responsible.has(record.workout))||[]
  return <Modal title={primary?'Ascenso competitivo':'Título desbloqueado'} onClose={()=>setNotice(undefined)}>
    <section className={'olympus-celebration '+(motion?'has-motion':'')} data-tier={info.tier}
      data-rarity={!primary?title.rarity:undefined} data-paused={!visible}
      style={{'--rank-color':primary?info.color:rarities[title.rarity][1],'--rank-duration':duration+'s'} as CSSProperties}>
      <div className="olympus-celebration-art">
        {prefs.olympusParticles!==false&&motion&&particles.map((particle,index)=><i key={index} aria-hidden="true"
          style={{'--particle-angle':particle.angle+'deg','--particle-radius':particle.radius+'px'} as CSSProperties}/>)}
        {primary?<><span className="olympus-before" aria-hidden="true"><RankBadge rank={primary.before_rank} size={112}/></span>
          <span className="olympus-reveal"><RankBadge rank={primary.after_rank} size={112}/></span></>:
          <span className="olympus-reveal"><TitleBadge title={title} size={112}/></span>}
      </div>
      {primary?<><b>{getName(primary)}</b><span>{rankInfo(primary.before_rank).label} → <strong>{info.label}</strong></span>
        <p>+{primary.after_points-(primary.before_points||0)} pts · {primary.after_points} pts totales</p>
        {primary.data.best&&<small>{markLabel(primary.data.best)}</small>}</>:
        <><b>{title.title}</b><span>{rarities[title.rarity][0]}</span><small>{title.condition}</small></>}
    </section>
    {meaningful.length>1&&<details className="olympus-details"><summary>{meaningful.length} ascensos confirmados</summary>
      {meaningful.map(event=><div className="olympus-history" key={event.id}><RankBadge rank={event.after_rank} size={31}/><span><b>{getName(event)}</b><small>{rankInfo(event.after_rank).label} · +{event.after_points-(event.before_points||0)} pts</small></span></div>)}</details>}
    {records.length>0&&<p className="olympus-note"><Sparkles size={14}/> {records.length} récords en los entrenamientos confirmados</p>}
    {!!notice.titles.length&&<div className="stack">{notice.titles.map(title=><div className="olympus-history" key={title.id}>
      <TitleBadge title={title} size={37}/><span><b>{title.title}</b><small>{rarities[title.rarity][0]} · {title.condition}</small></span>
      <button className="button secondary" disabled={busy} onClick={()=>run(async()=>{await rpc('forge_ranked_equip',{p_title:title.id});setNotice(undefined);go('perfil')})}>Equipar</button>
    </div>)}</div>}
    <div className="actions"><button type="button" className="button primary" onClick={()=>setNotice(undefined)}>Continuar <ChevronRight size={16}/></button>
      {primary&&<button type="button" className="button secondary" onClick={()=>{setNotice(undefined);go('ranking/rangos?vista=history')}}><Award size={15}/> Ver historial</button>}</div>
  </Modal>
}
