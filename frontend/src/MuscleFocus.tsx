import {useLayoutEffect,useRef,useState} from 'react'
import type {ReactNode} from 'react'
import {Data,dateLabel,useApp} from './core'
import {rankInfo} from './olympus/model'
import {RankTag} from './olympus/RankArt'
import {useRankedSummary} from './olympus/service'
import {bodyOutline,foci,frame,lines,muscles,neck,smooth,type View} from './muscleGeometry'
import './polish/muscle-focus.css'

const FULL=[0,0,150,290]
const viewTitle:Record<View,string>={front:'Frente',back:'Espalda'}
const MIRROR='translate(150 0) scale(-1 1)'

// Enfoque animado: el viewBox viaja desde el cuerpo entero (o desde el enfoque anterior) hasta el grupo elegido.
function ZoomSvg({box,label,children}:{box:number[],label:string,children:ReactNode}){
  const ref=useRef<SVGSVGElement>(null)
  const current=useRef<number[]>(FULL)
  useLayoutEffect(()=>{
    const svg=ref.current
    if(!svg)return
    const from=[...current.current]
    const apply=(value:number[])=>{current.current=value;svg.setAttribute('viewBox',value.map(n=>n.toFixed(2)).join(' '))}
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){apply(box);return}
    const start=performance.now()
    let frame=0
    const step=(now:number)=>{
      const t=Math.min(1,(now-start)/560)
      const ease=t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2
      apply(from.map((v,i)=>v+(box[i]-v)*ease))
      if(t<1)frame=requestAnimationFrame(step)
    }
    frame=requestAnimationFrame(step)
    return()=>cancelAnimationFrame(frame)
  },[box.join()])
  return <svg ref={ref} className="mf-svg" viewBox={FULL.join(' ')} role="group" aria-label={label} style={{'--ar':box[2]/box[3]} as React.CSSProperties}>{children}</svg>
}

export default function MuscleFocus({sessions}:{sessions:Data[]}){
  const {exercises,go,store}=useApp()
  const summary=useRankedSummary()
  const [focusId,setFocusId]=useState('pecho')
  const [picked,setPicked]=useState('')
  const focus=foci.find(item=>item.id===focusId)||foci[0]
  const inFocus=muscles.filter(m=>m.focus===focus.id)
  const names=[...new Set(inFocus.map(m=>m.name))]
  const selectedName=names.includes(picked)?picked:names[0]
  const selected=inFocus.find(m=>m.name===selectedName)||inFocus[0]
  const views=(['front','back'] as View[]).filter(view=>focus.views.includes(view))

  // Rango competitivo real del grupo (mismo dato que la sección Competir).
  const scoreOf=(group:string)=>summary?.scores.find(item=>item.scope==='muscle'&&item.subject===group)
  const paint=(group:string)=>{
    const score=scoreOf(group)
    return score&&score.rank>0?'color-mix(in srgb,'+rankInfo(score.rank).color+' 82%,var(--panel))':'color-mix(in srgb,var(--text) 14%,var(--raised))'
  }
  const score=scoreOf(selected.group)
  const info=score&&score.rank>0?rankInfo(score.rank):null

  // Series del periodo: por grupo (analytics) y por subgrupo del catálogo (solo cuando el ejercicio lo declara).
  const direct:Record<string,number>={}
  const indirect:Record<string,number>={}
  for(const session of sessions){
    for(const [group,value] of Object.entries(session.muscles||{}))direct[group]=(direct[group]||0)+Number(value||0)
    for(const [group,value] of Object.entries(session.indirect||{}))indirect[group]=(indirect[group]||0)+Number(value||0)
  }
  const ids=new Set(sessions.map(session=>session.id))
  const subSets:Record<string,number>={}
  for(const row of store.workout||[]){
    if(!ids.has(row.id))continue
    for(const entry of row.data.exercises||[]){
      const sub=entry.exercise?.subgroup
      if(!sub)continue
      subSets[sub]=(subSets[sub]||0)+(entry.sets||[]).filter((set:Data)=>set.done===true&&!['Calentamiento','Aproximación'].includes(set.type)).length
    }
  }
  const latest=sessions.filter(session=>session.muscles?.[selected.group]).at(-1)
  const related=exercises.filter(ex=>ex.group===selected.group&&(!selected.sub||ex.subgroup===selected.sub))
  const shown=(related.length?related:exercises.filter(ex=>ex.group===selected.group))
    .slice().sort((a,b)=>(store.analytics?.exercises[b.id]?.length||0)-(store.analytics?.exercises[a.id]?.length||0)).slice(0,5)
  const present=[...new Set(inFocus.map(m=>m.group))]

  const render=(view:View)=>{
    const ordered=muscles.filter(m=>m.view===view).sort((a,b)=>Number(a.focus===focus.id)-Number(b.focus===focus.id))
    return <ZoomSvg key={view} box={frame(focus,view)} label={viewTitle[view]+' · '+focus.label}>
      <defs>
        <linearGradient id={'mf-shine-'+view} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".3"/><stop offset=".55" stopColor="#fff" stopOpacity="0"/><stop offset="1" stopColor="#000" stopOpacity=".28"/></linearGradient>
        <linearGradient id={'mf-body-'+view} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#000" stopOpacity=".3"/><stop offset=".3" stopColor="#000" stopOpacity="0"/><stop offset=".7" stopColor="#000" stopOpacity="0"/><stop offset="1" stopColor="#000" stopOpacity=".3"/></linearGradient>
      </defs>
      <path d={neck} fill="var(--raised)" stroke="var(--line)" strokeWidth="1.2"/>
      <ellipse cx="75" cy="21" rx="13" ry="17" fill="var(--raised)" stroke="var(--line)" strokeWidth="1.2"/>
      <path d={smooth(bodyOutline,1/9)} fill="var(--raised)" stroke="var(--line)" strokeWidth="1.4"/>
      <path d={smooth(bodyOutline,1/9)} fill={'url(#mf-body-'+view+')'} stroke="none" pointerEvents="none"/>
      {ordered.map(m=>{
        const active=m.focus===focus.id
        const chosen=active&&m.name===selectedName
        const interactive=active?{
          role:'button',tabIndex:0,'aria-label':m.name+' · '+m.group,'aria-pressed':chosen,
          onClick:()=>setPicked(m.name),
          onKeyDown:(event:React.KeyboardEvent)=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setPicked(m.name)}}
        }:{'aria-hidden':true}
        return <g key={m.id} className={'mf-muscle '+(active?'focus':'ctx')+(chosen?' selected':'')} style={active?{fill:paint(m.group)}:undefined} {...interactive}>
          {active&&<title>{m.name}</title>}
          {m.paths.map((d,i)=><path key={'a'+i} className="mf-shape" d={smooth(d)}/>)}
          {m.paths.map((d,i)=><path key={'b'+i} className="mf-shape" transform={MIRROR} d={smooth(d)}/>)}
          {m.paths.map((d,i)=><path key={'c'+i} className="mf-shine" fill={'url(#mf-shine-'+view+')'} d={smooth(d)}/>)}
          {m.paths.map((d,i)=><path key={'d'+i} className="mf-shine" fill={'url(#mf-shine-'+view+')'} transform={MIRROR} d={smooth(d)}/>)}
        </g>
      })}
      <g className="mf-line" aria-hidden="true"><path d={lines[view].center}/><path d={lines[view].half}/><path transform={MIRROR} d={lines[view].half}/></g>
    </ZoomSvg>
  }

  return <section className="panel page-panel mf">
    <h2>Mapa muscular</h2>
    <p className="muted">Elige un grupo para enfocarlo. El color es el rango competitivo de cada grupo, el mismo de la sección Competir.</p>
    <div className="mf-groups" role="group" aria-label="Grupo muscular">
      {foci.map(item=><button key={item.id} type="button" className="mf-chip" aria-pressed={item.id===focus.id} onClick={()=>{setFocusId(item.id);setPicked('')}}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><use href={'/forge-sports.svg#'+item.icon}/></svg>{item.label}
      </button>)}
    </div>
    <p className="mf-intro" key={focus.id}>{focus.description}</p>
    <div className="mf-views" style={{'--n':views.length} as React.CSSProperties}>
      {views.map(view=><figure className="mf-view" key={view}>{render(view)}<figcaption>{viewTitle[view]}</figcaption></figure>)}
    </div>
    <div className="mf-ranks" role="list" aria-label="Rangos del grupo">
      {present.map(group=>{
        const item=scoreOf(group)
        const rank=item&&item.rank>0?rankInfo(item.rank):null
        return <span role="listitem" className="muscle-chip" key={group} style={{'--rank-color':rank?.color||'#8a948b'} as React.CSSProperties}>{group} · {rank?.label||'Sin rango'}</span>
      })}
    </div>
    <div className="mf-list" role="group" aria-label="Músculos del grupo">
      {names.map(name=>{
        const group=inFocus.find(m=>m.name===name).group
        return <button key={name} type="button" className="mf-item" aria-pressed={name===selectedName} onClick={()=>setPicked(name)} style={{'--tone':paint(group)} as React.CSSProperties}><i aria-hidden="true"/>{name}</button>
      })}
    </div>
    <div className="mf-detail" key={selectedName} aria-live="polite" style={{'--rank-color':info?.color||'var(--line)'} as React.CSSProperties}>
      <h3>{selected.name}</h3>
      <p className="muted">{selected.note}</p>
      <div className="mf-rank-line">{info?<RankTag score={score}/>:<span className="muted">Sin rango competitivo en {selected.group}</span>}</div>
      {info&&score&&<>
        <progress aria-label={'Progreso hacia la siguiente división de '+selected.group} value={Math.max(0,score.points-info.floor)} max={Math.max(1,(info.next||score.points+1)-info.floor)}/>
        <span className="muted">{info.next?Math.max(0,Math.ceil(info.next-score.points))+' pts para la siguiente división':'Rango máximo alcanzado'}</span>
      </>}
      <div className="mf-stats">
        <div><b>{selected.sub&&subSets[selected.sub]!=null?subSets[selected.sub]:direct[selected.group]||0}</b><span>{selected.sub&&subSets[selected.sub]!=null?'series de '+selected.sub.toLowerCase():'series directas de '+selected.group.toLowerCase()}</span></div>
        <div><b>{indirect[selected.group]||0}</b><span>series indirectas</span></div>
      </div>
      <span className="muted">Última sesión del grupo en el periodo: {latest?dateLabel(latest.date):'—'}</span>
      {!!shown.length&&<div className="stack">{shown.map(ex=><button className="list-row" key={ex.id} onClick={()=>go('progreso/'+ex.id)}><span>{ex.name}</span><small>{store.analytics?.exercises[ex.id]?.length||0} sesiones</small></button>)}</div>}
    </div>
  </section>
}
