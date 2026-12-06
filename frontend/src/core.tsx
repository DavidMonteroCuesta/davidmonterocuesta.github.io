import {createContext,useContext,useEffect,useRef,useState, type ReactNode} from 'react'
import {X, Dumbbell} from 'lucide-react'
import {sportIcons} from './sports'

export type Data = Record<string,any>
export type Row = {id:string, revision:number, data:Data}
export type Store = Record<string,any>
export const groups=['Pecho','Espalda','Pierna','Hombros','Bíceps','Tríceps','Antebrazos','Trapecios','Abdominales','Cardio']
export const modes:Record<string,string>={total:'Peso total',dumbbell:'Peso por mancuerna',unilateral:'Peso unilateral',smith:'Carga Smith',body:'Peso corporal',weighted:'Peso corporal + lastre',assisted:'Asistencia',duration:'Duración',loaded_duration:'Duración y carga',cardio:'Distancia y duración'}
export const fallback={sessions:[], records:[], exercises:{}}
export const defaults={theme:'dark',accent:'#b9f45d',rest:90,timezone:'Europe/Madrid',formula:'Epley',firstDay:'Lunes',weekly:4,units:'kg',heightUnit:'cm'}
export const uuid=()=>crypto.randomUUID()
export const fold=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
export const localDate=(value:Date=new Date(), timeZone='Europe/Madrid')=>new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(value)
export const dateLabel=(date:string)=>date?.slice(0,10).split('-').reverse().join('/')
export const shift=(day:string,n:number)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
export const num=(n:number,digits=0)=>new Intl.NumberFormat('es-ES',{maximumFractionDigits:digits}).format(n)
export const fmtTime=(s:number)=>[Math.floor(s/60),Math.floor(s%60)].map(n=>String(n).padStart(2,'0')).join(':')
export const quantity=(value:any)=>value===''||value==null?undefined:Number(value)
export class ApiError extends Error {constructor(public status:number,message:string){super(message)}}
export async function api(url:string,method='GET',body?:unknown){
  const res=await fetch('/api'+url,{method,headers:{'X-Forge-Request':'1',...(body instanceof FormData?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:body instanceof FormData?body:JSON.stringify(body)})
  if(!res.ok){
    const value=await res.json().catch(()=>({}))
    const detail=typeof value.detail==='string'?value.detail:Array.isArray(value.detail)?value.detail.map((e:any)=>e.loc?.slice(-2).join('.')+' '+e.msg).join(' · '):'No se pudo completar la operación'
    throw new ApiError(res.status,detail)
  }
  return res.json()
}
export type Context={store:Store,exercises:Data[],prefs:Data,user:string,userId:number,go:(page:string)=>void,save:(kind:string,data:Data,row?:Row,refresh?:boolean,operation?:string)=>Promise<Row>,remove:(kind:string,row:Row)=>Promise<void>,reload:()=>Promise<void>,notify:(text:string)=>void,authorize:()=>boolean,openWorkout:(id:string)=>void, install:any, refreshAccount:()=>Promise<void>}
export const AppContext=createContext<Context>(null)
export const useApp=()=>useContext(AppContext)
export function Empty({icon:Icon=Dumbbell,title,children,action}:{icon?:any,title:string,children?:ReactNode,action?:ReactNode}){
 return <div className="empty"><div className="empty-icon"><Icon size={20}/></div><strong>{title}</strong>{children&&<p>{children}</p>}{action}</div>
}
export function Modal({title,onClose,children,wide=false}:{title:string,onClose:()=>void,children:ReactNode,wide?:boolean}){
 const dialog=useRef<HTMLElement>(null)
 useEffect(()=>{
   const prior=document.activeElement as HTMLElement
   const frame=requestAnimationFrame(()=>dialog.current?.querySelector<HTMLElement>('button')?.focus())
   return()=>{cancelAnimationFrame(frame);prior?.focus()}
 },[])
 return <div className="scrim" onMouseDown={e=>e.target===e.currentTarget&&onClose()}><section ref={dialog} role="dialog" aria-modal="true" aria-label={title} className={'modal '+(wide?'wide':'')} onKeyDown={e=>{
   if(e.target instanceof HTMLElement&&e.target.closest('[role="dialog"]')!==dialog.current)return
   if(e.key==='Escape'){e.stopPropagation();onClose()}
   if(e.key==='Tab'){
     const items=[...dialog.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]')].filter(el=>el.offsetParent!==null)
     if(!items.length)return
     if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1)?.focus()}
     else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0].focus()}
   }
 }}><header><h2>{title}</h2><button type="button" className="icon-button" aria-label="Cerrar" onClick={onClose}><X size={20}/></button></header>{children}</section></div>
}
export function Field({label,children}:{label:string,children:ReactNode}){return <label className="field"><span>{label}</span>{children}</label>}
export function PageTitle({title,description,action}:{title:string,description:string,action?:ReactNode}){
 return <div className="page-title"><div><h1>{title}</h1><p>{description}</p></div>{action}</div>
}
export function useAction(){
 const {notify}=useApp()
 const [busy,setBusy]=useState(false)
 const run=async (action:()=>Promise<unknown>)=>{setBusy(true);try{await action()}catch(error){notify(error instanceof Error?error.message:'Operación no disponible')}finally{setBusy(false)}}
 return {run,busy}
}
export const exerciseIcon=(exercise:Data)=>{
 if(exercise.icon_key in sportIcons)return exercise.icon_key
 const key=fold(exercise.icon||exercise.family||'')
 const name=fold(exercise.name||'')
 const matches=(word:string)=>name.includes(word)
 const equipment=exercise.equipment
 if(exercise.group==='Cardio'){
   return Object.entries({remo:'erg',bicicleta:'bike',eliptica:'elliptical',escaladora:'stairs',caminata:'walk'}).find(([word])=>matches(word))?.[1]||'run'
 }
 if(exercise.group==='Pecho'&&key==='press'&&equipment==='Máquina')return 'machinepress'
 if(key.includes('remo'))return matches('en t')?'trow':equipment==='Mancuernas'?'dumbbellrow':equipment==='Polea'?'cablerow':equipment==='Máquina'?'machinerow':'row'
 if(matches('apertura'))return matches('posterior')?'reversefly':equipment==='Polea'?'cablefly':'fly'
 if(matches('curl')&&exercise.group==='Bíceps')return Object.entries({predicador:'preacher',martillo:'hammer',inclinado:'inclinecurl',bayesiano:'bayesian',concentrado:'concentration',spider:'spider',polea:'cablecurl',mancuerna:'dumbbellcurl'}).find(([word])=>matches(word))?.[1]||'curl'
 if(matches('sentadilla'))return matches('bulgara')?'split':matches('hack')?'hack':matches('pendular')?'pendulum':'squat'
 if(matches('curl femoral'))return matches('tumbado')?'lyinglegcurl':'seatedlegcurl'
 if(exercise.group==='Tríceps'&&matches('extension'))return matches('katana')?'katana':matches('trasnuca')||matches('cabeza')?'extension':equipment==='Máquina'?'tricepsmachine':'pushdown'
 return Object.entries({'press militar':'lift','press frances':'skull','pec deck':'pecdeck','peso muerto':'deadlift','hip thrust':'hipthrust','face pull':'facepull','extension de cuadriceps':'legextension','patada de gluteo':'glutekick','patada de triceps':'kick','elevacion de piernas':'legraise','elevacion frontal':'frontraise','elevacion en y':'ys','curl de muneca':'wrist','curl inverso':'reversecurl','paseo del granjero':'farmer','suspension':'hang','encogimiento':'shrug','pronacion':'rotatewrist','supinacion':'rotatewrist','gemelo':'calves','aduccion':'adduction','abduccion':'abduction','rueda':'roller','rotacion':'twist','pallof':'pallof','pullover':'pullover','inclinado':'incline','declinado':'decline','press':'bench','jalon':'pulldown','dominada':'pullup','prensa':'legpress','zancada':'lunge','curl':'curl','elevacion':'raise','extension':'extension','flexion':'pushup','plancha':'plank','fondos':'dip','crunch':'crunch'}).find(([match])=>key.includes(match)||matches(match))?.[1]||'lift'
}
export function Sport({exercise}:{exercise:Data}){
 if(exercise.image)return <img loading="lazy" className="sport sport-image" src={exercise.image} alt=""/>
 return <svg className="sport" viewBox="0 0 48 48" aria-hidden="true"><use href={'/forge-sports.svg#'+exerciseIcon(exercise)}/></svg>
}
