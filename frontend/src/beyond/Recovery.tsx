import {useState} from 'react'
import CustomSelect from '../components/CustomSelect'
import {Chart} from '../Progress'
import {dateLabel,Field,localDate,Modal,PageTitle,type Data,type Row,useAction,useApp} from '../core'
import {DecimalInput} from './decimal'
import {FigurePicker,regionTitle,type Region} from './anatomy'

const fields={quality:'Calidad del sueño',energy:'Energía',fatigue:'Fatiga',motivation:'Motivación',stress:'Estrés'}
const levels=['Sin molestias','Leve','Moderada','Intensa']
const colors=['#5dba93','#d6ae5b','#e18d63','#de6880']
export default function Recovery(){
 const {store,prefs,authorize,save,remove}=useApp()
 const {run,busy}=useAction()
 const rows:Row[]=(store.recovery||[]).slice().sort((a,b)=>a.id.localeCompare(b.id))
 const today=localDate(new Date(),prefs.timezone)
 const [day,setDay]=useState(today)
 const [form,setForm]=useState<Data>(()=>rows.find(row=>row.id===today)?.data||{date:today,soreness:{}})
 const [selected,setSelected]=useState<Region>('quads')
 const [metric,setMetric]=useState('sleep')
 const [confirm,setConfirm]=useState(false)
 const row=rows.find(item=>item.id===day)
 const edit=(key:string,value:unknown)=>setForm(current=>({...current,[key]:value}))
 const select=(date:string)=>{if(!date)return;setDay(date);setForm(rows.find(item=>item.id===date)?.data||{date,soreness:{}})}
 const discomfort=Object.fromEntries(Object.entries(form.soreness||{}).map(([id,n])=>[id,colors[Number(n)]]))
 const metrics={sleep:'Horas de sueño',...fields,soreness:'Molestias · '+regionTitle(selected)}
 const stats=rows.map(({data})=>({...data,soreness:data.soreness?.[selected],
    workouts:(store.analytics?.sessions||[]).filter(session=>session.date===data.date).length}) as Data)
 return <>
  <PageTitle title="Diario de recuperación" description="Tus sensaciones y entrenamientos, en un diario privado."/>
  <section className="panel page-panel"><form className="form" onSubmit={event=>{event.preventDefault();if(!authorize())return;run(()=>save('recovery',{...form,date:day},row||{id:day,revision:0,data:{}}))}}>
   <div className="form-grid"><Field label="Día del registro"><input type="date" required value={day} onChange={event=>select(event.target.value)}/></Field>
    <Field label="Horas de sueño"><DecimalInput label="Horas de sueño" max={24} value={form.sleep} onValue={n=>edit('sleep',n)}/></Field>
    {Object.entries(fields).map(([key,label])=><Field label={label} key={key}><CustomSelect value={form[key]??''} onValueChange={value=>edit(key,value===''?undefined:Number(value))}
     options={[{value:'',label:'Sin información'},...[1,2,3,4,5].map(n=>({value:String(n),label:n+' de 5'}))]}/></Field>)}
    <Field label="Sensaciones"><input maxLength={400} value={form.feeling||''} onChange={event=>edit('feeling',event.target.value)}/></Field>
    <Field label="Notas privadas"><textarea maxLength={4000} value={form.notes||''} onChange={event=>edit('notes',event.target.value)}/></Field>
   </div>
   <details className="inline-details"><summary>Mapa de molestias</summary><div className="beyond-map-grid"><FigurePicker selected={selected} onPick={setSelected} colors={discomfort}/>
    <div className="stack"><h3>{regionTitle(selected)}</h3><Field label="Intensidad percibida"><CustomSelect value={form.soreness?.[selected]??''} onValueChange={value=>{
     const next={...form.soreness};if(value==='')delete next[selected];else next[selected]=Number(value);edit('soreness',next)
    }} options={[{value:'',label:'Sin información'},...levels.map((label,i)=>({value:String(i),label}))]}/></Field>
    {levels.map((level,i)=><span className="chip" key={level} style={{color:colors[i]}}>{level}</span>)}</div></div></details>
   <div className="actions"><button className="button primary" disabled={busy}>Guardar registro</button>
    {row&&<button type="button" className="button secondary danger" onClick={()=>setConfirm(true)}>Eliminar registro</button>}</div>
  </form></section>
  <section className="panel page-panel"><h2>Historial del diario</h2><p className="muted">La gráfica coloca las sensaciones junto al número de entrenamientos del día.</p>
   <Field label="Métrica del diario"><CustomSelect value={metric} onValueChange={setMetric} options={Object.entries(metrics).map(([value,label])=>({value,label}))}/></Field>
   <Chart rows={stats} fields={{[metric]:metrics[metric],workouts:'Entrenamientos'}}/>
   <div className="stack">{rows.slice().reverse().slice(0,40).map(item=><button className="list-row" key={item.id} onClick={()=>select(item.id)}>
    <span>{dateLabel(item.id)}</span><small>{item.data.feeling||'Registro personal'}</small></button>)}</div>
  </section>
  {confirm&&row&&<Modal title="Eliminar registro del diario" onClose={()=>setConfirm(false)}><button className="button secondary danger" disabled={busy} onClick={()=>run(async()=>{await remove('recovery',row);setForm({date:day,soreness:{}});setConfirm(false)})}>Confirmar eliminación</button></Modal>}
 </>
}
