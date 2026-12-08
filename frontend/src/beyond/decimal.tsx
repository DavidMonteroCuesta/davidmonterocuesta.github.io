import {useEffect,useState} from 'react'

export function parseMetric(raw:string){
  const value=raw.trim().replace(',','.')
  return /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)&&Number.isFinite(Number(value))?Number(value):undefined
}

export function DecimalInput({value,onValue,min=0,max=1000000,integer=false,label}:{value?:number;onValue:(n?:number)=>void;min?:number;max?:number;integer?:boolean;label:string}){
  const format=(number?:number)=>number==null?'':String(number).replace('.',',')
  const [text,setText]=useState(format(value))
  const [focused,setFocused]=useState(false)
  useEffect(()=>{if(!focused)setText(format(value))},[value,focused])
  return <input aria-label={label} type="text" inputMode={integer?'numeric':'decimal'} value={text}
    onFocus={()=>setFocused(true)} onBlur={()=>{setFocused(false);setText(format(value))}}
    onChange={event=>{
      const raw=event.target.value
      if(!/^-?\d*(?:[,.]\d*)?$/.test(raw))return
      const next=parseMetric(raw)
      setText(raw)
      if(!raw)onValue(undefined)
      else if(next!=null&&next>=min&&next<=max&&(!integer||Number.isInteger(next)))onValue(next)
    }}/>
}
