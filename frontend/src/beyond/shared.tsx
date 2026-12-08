import {useEffect,useState} from 'react'
import {sound} from '../olympus/effects'
import {Empty,PageTitle,useApp} from '../core'
import {rpc} from '../services/supabase'

export function useQuery<T>(service:string,args:Record<string,unknown>,enabled=true){
 const key=JSON.stringify(args)
 const [state,setState]=useState<{data?:T;error?:string}>({})
 const [tick,setTick]=useState(0)
 useEffect(()=>{
  let active=true
  setState({})
  if(enabled)rpc(service,JSON.parse(key)).then(data=>{if(active)setState({data})}).catch(error=>{if(active)setState({error:error.message})})
  return()=>{active=false}
 },[service,key,enabled,tick])
 return {...state,refresh:()=>setTick(value=>value+1)}
}
export function CommunityGate({title,children}:{title:string;children:React.ReactNode}){
 const {user,authorize}=useApp()
 return user?<>{children}</>:<><PageTitle title={title} description="Funciones privadas de FORGE"/><div className="panel page-panel"><Empty title="Accede a FORGE" action={<button className="button primary" onClick={authorize}>Entrar o crear cuenta</button>}/></div></>
}
export function QueryState({query}:{query:{data?:unknown;error?:string}}){
 if(query.error)return <p className="error" role="alert">{query.error}</p>
 return query.data===undefined?<p className="loading" role="status">Cargando…</p>:null
}

export function accountExperienceProgress({xp,level}:{xp:number;level:number}){
 return {max:150*(2*level-1),value:xp-150*(level-1)**2}
}

export function useRewardCue(key:string|undefined){
 const {prefs}=useApp()
 useEffect(()=>{
  if(!key||document.hidden)return
  if(prefs.olympusSound)sound(30)
  if(prefs.olympusVibration)navigator.vibrate?.(55)
 },[key,prefs.olympusSound,prefs.olympusVibration])
}
