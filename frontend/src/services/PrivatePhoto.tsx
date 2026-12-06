import {useEffect,useRef,useState} from 'react'
import {cloudEnabled,signedPhoto} from './supabase'

export function PrivatePhoto({id,thumb=false,alt,className,style}:{
  id:string,thumb?:boolean,alt:string,className?:string,style?:React.CSSProperties
}){
  const [source,setSource]=useState('')
  const [visible,setVisible]=useState(!thumb)
  const marker=useRef<HTMLSpanElement>(null)
  useEffect(()=>{
    if(!cloudEnabled||visible||!marker.current)return
    if(!('IntersectionObserver' in window)){setVisible(true);return}
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){setVisible(true);observer.disconnect()}
    },{rootMargin:'160px'})
    observer.observe(marker.current)
    return()=>observer.disconnect()
  },[visible])
  useEffect(()=>{
    let active=true
    setSource('')
    if(cloudEnabled&&visible)signedPhoto(id,thumb).then(url=>{if(active)setSource(url)}).catch(()=>{})
    return()=>{active=false}
  },[id,thumb,visible])
  if(cloudEnabled&&!source)return <span className="private-photo-placeholder" ref={marker} aria-label={alt} role="img"/>
  return <img loading={thumb?'lazy':undefined} src={cloudEnabled?source:'/api/photos/'+id+(thumb?'?thumb=true':'')}
    alt={alt} className={className} style={style} referrerPolicy="no-referrer"/>
}
