import {LockKeyhole} from 'lucide-react'
import type {CSSProperties,ReactNode} from 'react'
import {rankInfo,rarities,type Score,type Title,type Athlete} from './model'
import './olympus.css'

export function RankBadge({rank,size=48}:{rank?:number|null;size?:number}){
  const info=rankInfo(rank)
  return <svg className="olympus-badge" viewBox="0 0 128 128" width={size} height={size} aria-hidden="true">
    <use href={'/olympus-badges.svg#'+info.id}/>
  </svg>
}
export function SeasonBadge({season,rank}:{season:string;rank:number}){
  const [year,quarter]=season.split('-')
  return <span className="olympus-season-badge" aria-label={'Insignia '+year+' '+quarter.toUpperCase()}>
    <RankBadge rank={rank} size={44}/><small>{year} · {quarter.toUpperCase()}</small>
  </span>
}
export function TitleBadge({title,size=42,locked=false}:{title:Title;size?:number;locked?:boolean}){
  return <svg className={'olympus-badge '+(locked?'olympus-locked':'')} viewBox="0 0 128 128" width={size} height={size} aria-hidden="true">
    <use href={(title.id.startsWith('duel-')?'/beyond-art.svg':'/olympus-badges.svg')+'#title-'+title.id}/>
  </svg>
}
export function EquippedTitle({title}:{title?:Title}){
  if(!title)return null
  return <span className="olympus-equipped" style={{'--rank-color':rarities[title.rarity]?.[1]} as CSSProperties}>
    <TitleBadge title={title} size={22}/><span>{title.title}</span>
  </span>
}
export function AthleteAvatar({person}:{person:Athlete}){
  return <span className="identity-avatar">{person.avatar?<img src={person.avatar} alt=""/>:person.display.slice(0,1).toUpperCase()}</span>
}
export function RankProgress({score}:{score:Score}){
  const info=rankInfo(score.rank)
  const ceiling=info.next??1000
  return <div className="olympus-meter" style={{'--rank-color':info.color} as CSSProperties}>
    <progress aria-label="Progreso hacia el siguiente rango" max={ceiling-info.floor} value={Math.max(0,score.points-info.floor)}/>
    <small>{info.next===null?'Rango máximo':(info.next-score.points)+' pts para '+rankInfo(score.rank+1).label}</small>
  </div>
}
export function RankCard({label,score,helper,action}:{label:string;score?:Score;helper?:string;action?:()=>void}){
  const info=rankInfo(score?.rank)
  const inner=<><RankBadge rank={score?.rank}/><div className="olympus-rank-copy">
    <strong>{label}</strong>
    <span style={{color:info.color}}>{info.label}{score&&!score.official?' · Provisional':''}</span>
    {score&&<><b>{score.points} pts</b><RankProgress score={score}/></>}
    {helper&&<small>{helper}</small>}
  </div></>
  return action?<button className="panel olympus-rank-card" onClick={action}>{inner}</button>:<div className="panel olympus-rank-card">{inner}</div>
}
export function RankTag({score,provisional=false}:{score?:Score;provisional?:boolean}){
  if(!score)return <span className="olympus-tag">{provisional?'Referencia provisional':'Sin clasificar'}</span>
  const info=rankInfo(score.rank)
  return <span className="olympus-tag" style={{'--rank-color':info.color} as CSSProperties}>
    <RankBadge rank={score.rank} size={28}/>{info.label} · {score.points} pts{!score.official?' · Provisional':''}
  </span>
}
export function LockedTitle({children}:{children:ReactNode}){
  return <span className="olympus-locked-label"><LockKeyhole size={13}/>{children}</span>
}
