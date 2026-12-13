import {useState} from 'react'
import {Plus,Trash2} from 'lucide-react'
import CustomSelect from '../components/CustomSelect'
import {type Data,Field,Modal,uuid} from '../core'
import {DecimalInput} from '../beyond/decimal'
import {acceptsDrops,acceptsRir,atFailure,discardsDrops,dropsOf,isDrop,maxDrops,patchSeries,seriesTypes} from './series'

export function SeriesRir({value,mode,label,onChange}:{value:Data;mode:string;label:string;onChange:(patch:Data)=>void}){
 if(!acceptsRir(mode,value.type))return null
 if(atFailure(value))return <span className="chip" aria-label={label+' fijo en 0'}>Al fallo · RIR 0</span>
 return <DecimalInput label={label} value={value.rir} onValue={rir=>onChange({rir})} integer max={100}/>
}

export function SeriesTypeFields({value,mode,onChange,rirLabel}:{value:Data;mode:string;onChange:(patch:Data)=>void;rirLabel:string}){
 const [pending,setPending]=useState<string>()
 const current=value.type==='Descendente'?'Drop set':value.type||'Normal'
 const available=seriesTypes.filter(type=>type!=='Descendente'&&(type===current||
  ((!isDrop(type)||acceptsDrops(mode))&&(type!=='Al fallo'||acceptsRir(mode,type)))))
 if(!available.includes(current))available.push(current)
 const select=(type:string)=>{
  if(discardsDrops(value,type))setPending(type)
  else onChange({type})
 }
 return <>
  <Field label="Tipo"><CustomSelect value={current} onValueChange={select} options={available.map(type=>({value:type,label:type==='Drop set'?'Drop set / descendente':type}))}/></Field>
  {acceptsRir(mode,value.type)&&<>
   <Field label="RIR opcional"><SeriesRir {...{value,mode,onChange}} label={rirLabel}/></Field>
   {value.type!=='Al fallo'&&<label className="check"><input type="checkbox" checked={value.toFailure===true}
     onChange={event=>onChange({toFailure:event.target.checked})}/> Realizada al fallo</label>}
  </>}
  {pending&&<Modal title="Quitar descensos registrados" onClose={()=>setPending(undefined)}>
   <p>Al elegir {pending.toLowerCase()} se eliminarán los descensos de esta serie.</p>
   <div className="actions"><button type="button" className="button secondary" onClick={()=>setPending(undefined)}>Cancelar</button>
    <button type="button" className="button primary" onClick={()=>{onChange({type:pending});setPending(undefined)}}>Cambiar tipo y quitar descensos</button></div>
  </Modal>}
 </>
}

export function DropFields({value,mode,index,onChange,template=false}:{value:Data;mode:string;index:number;onChange:(patch:Data)=>void;template?:boolean}){
 if(!isDrop(value.type)||!acceptsDrops(mode))return null
 const stages=dropsOf(value)
 const right=mode==='unilateral'&&(value.side||'Ambos')==='Ambos'
 const fields=right?[['weight','Peso (kg)'],['reps','Reps'],['rightWeight','Peso derecho (kg)'],['rightReps','Reps derechas']]:
  [['weight','Peso (kg)'],['reps','Reps']]
 const update=(i:number,patch:Data)=>onChange({drops:stages.map((stage,j)=>i===j?patchSeries(stage,patch,mode):stage)})
 return <div className="asc-drops stack">
  <small>Carga inicial arriba. Cada descenso tiene sus propias repeticiones e intensidad.</small>
  {stages.map((stage,i)=>{
   const label='descenso '+(i+1)+' de serie '+index
   return <fieldset className="asc-drop" key={stage.id||i}><legend>Descenso {i+1}</legend>
    <div className="form-grid">{fields.map(([key,text])=><Field key={key} label={text}>
     <DecimalInput label={text+' '+label} value={stage[key]} max={key.toLowerCase().includes('reps')?100000:undefined}
      integer={key.toLowerCase().includes('reps')} onValue={n=>update(i,{[key]:n})}/>
    </Field>)}
    <Field label="RIR opcional"><SeriesRir value={stage} mode={mode} label={'RIR '+label} onChange={patch=>update(i,patch)}/></Field></div>
    <div className="actions">
     <label className="check"><input type="checkbox" checked={atFailure(stage)} onChange={event=>update(i,{toFailure:event.target.checked})}/> Al fallo</label>
     {!template&&<label className="check"><input type="checkbox" checked={stage.done===true} aria-label={'Completar '+label}
       onChange={event=>update(i,{done:event.target.checked})}/> Completado</label>}
     <button type="button" className="icon-button danger" aria-label={'Quitar '+label} onClick={()=>onChange({drops:stages.filter((_,j)=>i!==j)})}><Trash2 size={16}/></button>
    </div>
   </fieldset>
  })}
  <button type="button" className="button secondary" disabled={stages.length>=maxDrops}
   onClick={()=>onChange({drops:[...stages,{id:uuid(),done:false}]})}><Plus size={16}/> Añadir descenso</button>
 </div>
}
