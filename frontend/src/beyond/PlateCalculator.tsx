import {useMemo,useState} from 'react'
import {Field,Modal,num,useAction,useApp} from '../core'
import CustomSelect from '../components/CustomSelect'
import {DecimalInput} from './decimal'
import {choosePlates,plateWeights,type PlateLoad} from './plates'

const defaults=Object.fromEntries(plateWeights.map(kg=>[kg,2]))
function Bar({load,label}:{load:PlateLoad;label:string}){
  const discs=load.discs.slice(0,13)
  return <article className="panel page-panel"><h3>{label} · {num(load.total,2)} kg</h3>
    <svg viewBox="0 0 360 100" className="beyond-bar" role="img" aria-label="Barra con discos simétricos">
      <path d="M12 50H348" stroke="var(--muted)" strokeWidth="7" strokeLinecap="round"/>
      <path d="M101 50H259" stroke="var(--text)" strokeWidth="10"/>
      {discs.map((kg,index)=>[115-index*8,239+index*8].map(x=><rect key={x} x={x} y={39-kg} width="6" height={22+2*kg} rx="2" fill="var(--lime)" opacity={1-index*.038}/>))}
    </svg>
    <p>{load.discs.length?load.discs.reduce<string[]>((labels,kg,index,list)=>{
      if(index===list.indexOf(kg))labels.push(list.filter(item=>item===kg).length+' × '+num(kg,2)+' kg')
      return labels
    },[]).join(' · ')+' por lado':'Barra y cierres'} · {load.difference===0?'Carga exacta':num(load.difference,2)+' kg respecto al objetivo'}</p>
  </article>
}
export default function PlateCalculator({initial=60,onClose}:{initial?:number;onClose?:()=>void}){
  const {store,prefs,save,authorize,notify}=useApp()
  const {run,busy}=useAction()
  const [target,setTarget]=useState(initial)
  const [bar,setBar]=useState(prefs.plateBar??20)
  const [preset,setPreset]=useState(['5','10','15','20'].includes(String(bar))?String(bar):'custom')
  const [collars,setCollars]=useState(prefs.plateCollars??0)
  const [inventory,setInventory]=useState<Record<string,number>>({...defaults,...prefs.plateInventory})
  const sideInventory=useMemo(()=>Object.fromEntries(Object.entries(inventory).map(([weight,count])=>[weight,Math.floor(count/2)])),[inventory])
  const result=useMemo(()=>choosePlates(target||0,bar||0,collars||0,sideInventory),[target,bar,collars,sideInventory])
  const body=<div className="stack">
    <div className="form-grid">
      <Field label="Peso total deseado (kg)"><DecimalInput label="Peso total deseado" value={target} onValue={setTarget}/></Field>
      <Field label="Barra"><CustomSelect value={preset} onValueChange={value=>{setPreset(value);if(value!=='custom')setBar(Number(value))}}
       options={[5,10,15,20].map(kg=>({value:String(kg),label:kg+' kg'})).concat({value:'custom',label:'Personalizada'})}/></Field>
      {preset==='custom'&&<Field label="Peso de la barra (kg)"><DecimalInput label="Peso de la barra" value={bar} onValue={setBar}/></Field>}
      <Field label="Peso total de los cierres (kg)"><DecimalInput label="Peso de los cierres" value={collars} onValue={setCollars}/></Field>
    </div>
    <details className="inline-details"><summary>Discos disponibles</summary><div className="form-grid">
      {plateWeights.map(kg=><Field key={kg} label={num(kg,2)+' kg · cantidad total'}><input type="number" min="0" max="40" inputMode="numeric"
      value={inventory[kg]} onChange={event=>setInventory(current=>({...current,[kg]:Math.min(40,Math.max(0,Math.floor(Number(event.target.value)||0)))}))}/></Field>)}
    </div><button className="button secondary" disabled={busy} onClick={()=>authorize()&&run(async()=>{
      await save('settings',{...prefs,plateBar:bar,plateCollars:collars,plateInventory:inventory},store.settings?.find(row=>row.id==='preferences')||{id:'preferences',revision:0,data:{}})
      notify('Preferencias de discos guardadas')
    })}>Guardar inventario personal</button></details>
    {result.exact?<Bar load={result.exact} label="Combinación exacta"/>:<>
      {result.lower&&<Bar load={result.lower} label="Carga inferior más próxima"/>}
      {result.upper&&<Bar load={result.upper} label="Carga superior más próxima"/>}
      {!result.upper&&<p className="muted">Con estos discos no hay una combinación simétrica superior.</p>}
    </>}
  </div>
  return onClose?<Modal title="Calculadora de discos" onClose={onClose}>{body}</Modal>:<section className="panel page-panel"><h2>Calculadora de discos</h2>{body}</section>
}
