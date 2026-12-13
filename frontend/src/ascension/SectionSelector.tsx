import {useEffect,useId,useRef,useState} from 'react'
import {Check,ChevronDown,X} from 'lucide-react'
import {type SectionLink} from './sections'

export default function SectionSelector({section,active,links,onNavigate}:{section:string;active:string;links:SectionLink[];onNavigate:(path:string)=>void}){
 const trigger=useRef<HTMLButtonElement>(null)
 const dialog=useRef<HTMLDialogElement>(null)
 const overflow=useRef<string|null>(null)
 const swipe=useRef<number>(undefined)
 const name=useId()
 const [open,setOpen]=useState(false)
 const current=links.find(link=>link.path===active)||links[0]
 function unlock(){
  if(overflow.current!==null){document.body.style.overflow=overflow.current;overflow.current=null}
 }
 function position(){
  const anchor=trigger.current?.getBoundingClientRect()
  if(!anchor||!dialog.current)return
  const height=Math.min(440,innerHeight-24)
  dialog.current.style.setProperty('--asc-sheet-left',Math.min(anchor.left,innerWidth-302)+'px')
  const top=innerHeight-anchor.bottom>height?anchor.bottom+6:Math.max(12,Math.min(innerHeight-height-12,anchor.bottom+6))
  dialog.current.style.setProperty('--asc-sheet-top',top+'px')
 }
 function show(){
  const panel=dialog.current
  if(!panel||panel.open)return
  position()
  overflow.current=document.body.style.overflow
  document.body.style.overflow='hidden'
  panel.showModal()
  setOpen(true)
  panel.querySelector<HTMLElement>('[aria-current="page"]')?.focus()
 }
 function close(restore=true){
  if(dialog.current?.open)dialog.current.close()
  unlock()
  setOpen(false)
  if(restore)trigger.current?.focus({preventScroll:true})
 }
 useEffect(()=>{
  if(!open)return
  window.addEventListener('resize',position)
  const onBack=()=>close(false)
  window.addEventListener('popstate',onBack)
  return()=>{unlock();window.removeEventListener('resize',position);window.removeEventListener('popstate',onBack)}
 },[open])
 if(!current)return null
 const Icon=current.icon
 return <nav className="asc-sections" aria-label={'Secciones de '+section}>
  <button ref={trigger} type="button" className="button secondary asc-section-trigger" aria-haspopup="dialog"
   aria-expanded={open} aria-controls={name} onClick={show}><Icon size={17}/><span>{current.label}</span><ChevronDown size={16}/></button>
  <dialog ref={dialog} id={name} className="asc-sections-dialog" aria-label={'Secciones de '+section}
   onCancel={event=>{event.preventDefault();close()}} onClick={event=>{if(event.target===event.currentTarget)close()}}>
   <div className="asc-sections-frame">
    <div className="asc-sections-header" onPointerDown={event=>{
     if(event.pointerType!=='touch'||(event.target as HTMLElement).closest('button'))return
     swipe.current=event.clientY
     event.currentTarget.setPointerCapture(event.pointerId)
    }} onPointerUp={event=>{
     if(swipe.current!=null&&event.clientY-swipe.current>50)close()
     swipe.current=undefined
    }} onPointerCancel={()=>{swipe.current=undefined}}>
     <span className="asc-section-grip" aria-hidden="true"/><b>{section}</b>
     <button type="button" className="icon-button" aria-label="Cerrar secciones" onClick={()=>close()}><X size={19}/></button>
    </div>
    <div className="asc-section-options">
     {links.map(({path,label,icon:LinkIcon,description,group},index)=><div key={path}>
      {group&&group!==links[index-1]?.group&&<p className="asc-section-group">{group}</p>}
      <a href={'/'+path} className="asc-section-option" aria-current={path===current.path?'page':undefined} onClick={event=>{
       if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return
       event.preventDefault()
       close()
       onNavigate(path)
      }}><LinkIcon size={18}/><span>{label}{description&&<small>{description}</small>}</span>
      {path===current.path&&<Check size={17} aria-hidden="true"/>}</a>
     </div>)}
    </div>
   </div>
  </dialog>
 </nav>
}
