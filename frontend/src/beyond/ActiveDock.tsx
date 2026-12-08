import {useEffect,useState} from 'react'
import {Clock3,Play} from 'lucide-react'
import {fmtTime,type Row,useApp} from '../core'
import {readOperation} from '../workoutQueue'
export default function ActiveDock({row,open}:{row:Row;open:()=>void}){
 const {draftOwner}=useApp()
 const [draft,setDraft]=useState(row.data)
 useEffect(()=>{
  let active=true
  setDraft(row.data)
  const load=()=>void readOperation(draftOwner,row.id).then(entry=>{if(active)setDraft(entry?.data||row.data)}).catch(()=>{})
  load()
  window.addEventListener('forge:local-workout',load)
  return()=>{active=false;window.removeEventListener('forge:local-workout',load)}
 },[draftOwner,row])
 const until=draft.restUntil
 const [now,setNow]=useState(Date.now())
 useEffect(()=>{
  setNow(Date.now())
  if(!until)return
  const timer=window.setInterval(()=>setNow(Date.now()),1000)
  return()=>clearInterval(timer)
 },[until])
 const left=draft.restPaused??(until?Math.max(0,Math.ceil((Date.parse(until)-now)/1000)):0)
 return <div className="beyond-active"><button className="button primary" onClick={open}><Play size={16}/> <span>Continuar {draft.name}</span>
  {left>0&&<small><Clock3 size={14}/> {fmtTime(left)}{draft.restPaused?' · Pausa':''}</small>}</button></div>
}
