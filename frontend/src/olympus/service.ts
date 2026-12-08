import {useEffect,useState} from 'react'
import {useApp} from '../core'
import {cloudEnabled,rpc} from '../services/supabase'
import {type RankHome,type Rule,type Score} from './model'

export const rankedUpdate='forge:ranked-workout'
type Resource<T>={data?:T;error?:string}
type Summary={scores:Score[];rules:Pick<Rule,'exercise'|'calibration'|'model'>[]}
const summaries=new Map<number,{expires:number;data:Promise<Summary>}>()

export function invalidateRanks(owner:number,workout?:string){
  summaries.delete(owner)
  window.dispatchEvent(new CustomEvent(rankedUpdate,{detail:{owner,workout}}))
}
function summary(owner:number):Promise<Summary>{
  const cached=summaries.get(owner)
  if(cached&&cached.expires>Date.now())return cached.data
  const data=rpc('forge_ranked_summary').catch(error=>{summaries.delete(owner);throw error})
  summaries.set(owner,{expires:Date.now()+60_000,data})
  return data
}
export function useRankedSummary(){
  const {userId,user}=useApp()
  const [data,setData]=useState<Awaited<ReturnType<typeof summary>>>()
  useEffect(()=>{
    let active=true
    setData(undefined)
    if(!cloudEnabled||!user||!userId)return
    const load=()=>summary(userId).then(value=>{if(active)setData(value)}).catch(()=>{})
    const onUpdate=(event:Event)=>{if((event as CustomEvent).detail?.owner===userId)load()}
    load()
    window.addEventListener(rankedUpdate,onUpdate)
    return()=>{active=false;window.removeEventListener(rankedUpdate,onUpdate)}
  },[user,userId])
  return data
}
export function useRankedResource<T>(name:string,params:Record<string,unknown>,enabled=true){
  const key=JSON.stringify(params)
  const [state,setState]=useState<Resource<T>>({})
  const [revision,setRevision]=useState(0)
  useEffect(()=>{
    let live=true
    setState({})
    if(cloudEnabled&&enabled)rpc(name,JSON.parse(key)).then(data=>{if(live)setState({data})}).catch(error=>{if(live)setState({error:error.message})})
    return()=>{live=false}
  },[name,key,enabled,revision])
  return {...state,refresh:()=>setRevision(value=>value+1)}
}
export const useRankedHome=(period:string)=>useRankedResource<RankHome>('forge_ranked_home',{p_period:period})
