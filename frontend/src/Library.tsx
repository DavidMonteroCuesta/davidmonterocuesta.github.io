import CustomSelect, {selectOptions} from './components/CustomSelect'
import {useDeferredValue,useMemo,useState} from 'react'
import {Archive,ArrowRight,Copy,Dumbbell,Grid2X2,List,Plus,Search,Star} from 'lucide-react'
import {api,Data,Empty,Field,fold,groups,Modal,modes,PageTitle,quantity,Row,Sport,useAction,useApp,uuid} from './core'
import {sportIcons} from './sports'
import {RankTag} from './olympus/RankArt'
import {markLabel,rankInfo} from './olympus/model'
import {useRankedSummary} from './olympus/service'

export function PickExercise({onPick,onClose}:{onPick:(exercise:Data)=>void,onClose:()=>void}){
 const {exercises}=useApp()
 const [query,setQuery]=useState('')
 const filtered=exercises.filter(ex=>!ex.archived&&fold([ex.name,...(ex.aliases||[]),ex.group].join(' ')).includes(fold(query)))
 return <Modal title="Añadir ejercicio" onClose={onClose}><input type="search" aria-label="Buscar ejercicio" placeholder="Buscar por nombre o grupo muscular" value={query} onChange={e=>setQuery(e.target.value)}/><div className="stack" style={{maxHeight:'52dvh',overflow:'auto'}}>{filtered.slice(0,40).map(ex=><button className="list-row" key={ex.id} onClick={()=>onPick(ex)}><Sport exercise={ex}/><span><b>{ex.name}</b><small>{ex.group} · {ex.equipment}</small></span><Plus size={16}/></button>)}{!filtered.length&&<Empty icon={Search} title="Sin resultados"/>}</div></Modal>
}
export default function Library(){
 const {exercises,store,authorize,save,remove,go,notify}=useApp()
 const ranked=useRankedSummary()
 const rankScores=new Map(ranked?.scores.filter(score=>score.scope==='exercise').map(score=>[score.subject,score] as const))
 const rules=new Map(ranked?.rules.map(rule=>[rule.exercise,rule] as const))
 const scoreFor=(exercise:Data)=>rankScores.get(exercise.sharedExercise||exercise.id)
 const ruleFor=(exercise:Data)=>rules.get(exercise.sharedExercise||exercise.id)
 const rankOrder=(exercise:Data)=>{
   const score=scoreFor(exercise)
   if(!score)return -1001
   if(order==='rank')return (score.official?100:0)+score.rank
   if(order==='score')return score.points
   if(order==='gain')return score.gain??-1001
   const next=rankInfo(score.rank).next
   return next==null||!score.official?-1001:score.points-next
 }
 const {run,busy}=useAction()
 const [query,setQuery]=useState('')
 const deferred=useDeferredValue(query)
 const [filter,setFilter]=useState<Data>(()=>({group:new URLSearchParams(location.search).get('musculo')||''}))
 const [scope,setScope]=useState('all')
 const [compact,setCompact]=useState(false)
 const [limit,setLimit]=useState(24)
 const [order,setOrder]=useState('name')
 const [editing,setEditing]=useState<Data>(null)
 const favorites=new Map((store.favorite||[]).map((r:Row)=>[r.id,r]))
 const history=store.analytics?.exercises||{}
 const frequencies=(id:string)=>history[id]?.length||0
 const displayed=useMemo(()=>exercises.filter(ex=>{
   if(scope==='archive'? !ex.archived:ex.archived)return false
   if(scope==='favorites'&&!favorites.has(ex.id))return false
   if(scope==='recent'&&!frequencies(ex.id))return false
   const words=fold([ex.name,...(ex.aliases||[]),ex.group,ex.equipment].join(' '))
   return fold(deferred.trim()).split(/\s+/).every(word=>words.includes(word))&&Object.entries(filter).every(([key,v])=>!v||ex[key]===v)
 }).sort((a,b)=>['rank','score','gain','next'].includes(order)?rankOrder(b)-rankOrder(a)||a.name.localeCompare(b.name,'es'):order==='frequency'?frequencies(b.id)-frequencies(a.id)||a.name.localeCompare(b.name,'es'):scope==='recent'?(history[b.id]?.at(-1)?.date||'').localeCompare(history[a.id]?.at(-1)?.date||''):a.name.localeCompare(b.name,'es')),[exercises,deferred,filter,scope,order,store,ranked])
 const edit=(ex:Data)=>{if(authorize())setEditing(ex)}
 const toggleFavorite=(ex:Data)=>{if(!authorize())return;run(async()=>{const row=favorites.get(ex.id) as Row;if(row)await remove('favorite',row);else await save('favorite',{}, {id:ex.id,revision:0,data:{}})})}
 const records=store.analytics?.records||[]
 const loadHistory=(id:string)=>history[id]?.filter((point:Data)=>point.load>0).at(-1)?.load
 const loadRecord=(id:string)=>records.find((record:Data)=>record.exercise===id&&record.type==='Carga')?.value
 const weightLabel=(weight:number)=>new Intl.NumberFormat('es-ES',{maximumFractionDigits:2}).format(weight)+' kg'
 const meta=[['group','Grupo muscular'],['subgroup','Subgrupo'],['equipment','Equipamiento'],['family','Movimiento'],['side','Lateralidad'],['type','Tipo']]
 return <>
  <PageTitle title="Biblioteca de ejercicios" description={exercises.length+' ejercicios disponibles para tus entrenamientos.'} action={<button className="button primary" onClick={()=>edit({name:'',group:'Pecho',mode:'total',type:'Fuerza',side:'Bilateral'})}><Plus size={17}/> Crear ejercicio</button>}/>
  <div className="page-panel panel">
   <div className="toolbar"><input type="search" aria-label="Buscar ejercicios" placeholder="Buscar ejercicio, músculo o equipamiento…" value={query} onChange={e=>{setQuery(e.target.value);setLimit(24)}}/><CustomSelect aria-label="Orden" value={order} onValueChange={setOrder} options={[{value:"name",label:"Orden alfabético"}, {value:"frequency",label:"Más utilizados"}, ...(ranked?[{value:"rank",label:"Rango competitivo"},{value:"score",label:"Puntuación competitiva"},{value:"gain",label:"Mayor progresión"},{value:"next",label:"Más cerca de ascender"}]:[])]}/><button title="Tarjetas" aria-pressed={!compact} className="icon-button" onClick={()=>setCompact(false)}><Grid2X2 size={17}/></button><button title="Lista" aria-pressed={compact} className="icon-button" onClick={()=>setCompact(true)}><List size={17}/></button></div>
   <div className="toolbar">{meta.map(([key,label])=><CustomSelect aria-label={label} key={key} value={filter[key]||''} onValueChange={next=>{setFilter({...filter,[key]:next});setLimit(24)}} options={[{value:"",label:label}, ...selectOptions([...new Set(exercises.map(x=>x[key]).filter(Boolean))].sort())]}/>)}</div>
   <div className="actions">{Object.entries({all:'Todos',favorites:'Favoritos',recent:'Recientes',archive:'Archivados'}).map(([k,v])=><button aria-pressed={scope===k} key={k} className={'button '+(scope===k?'primary':'secondary')} onClick={()=>{setScope(k);setLimit(24)}}>{v}</button>)}<span className="muted">{displayed.length} resultados</span></div>
  </div>
  {!displayed.length&&<div className="panel"><Empty icon={Search} title="No se encontraron ejercicios">Prueba con otros filtros o cambia el término de búsqueda.</Empty></div>}
  <div className={compact?'stack':'tiles'}>{displayed.slice(0,limit).map(ex=><article className={compact?'list-row':'panel tile'} key={ex.id}><div className="tile-title"><Sport exercise={ex}/><div><h3>{ex.name}</h3><small>{ex.group} · {ex.equipment||'Sin equipamiento'}</small>{loadHistory(ex.id)!=null&&<small>Último {weightLabel(loadHistory(ex.id))}{loadRecord(ex.id)!=null?' · Mejor '+weightLabel(loadRecord(ex.id)):''}</small>}
  {ruleFor(ex)&&<RankTag score={scoreFor(ex)} provisional={ruleFor(ex)?.calibration==='provisional'}/>}
  {scoreFor(ex)?.record&&<small>Mejor serie competitiva · {markLabel(scoreFor(ex)?.record)}</small>}</div></div><div className="actions"><button aria-label={'Historial de '+ex.name} className="button secondary" onClick={()=>go('progreso/'+ex.id)}>Historial <ArrowRight size={13}/></button><button className="button secondary" onClick={()=>edit(ex)}>Editar</button><button aria-label={(favorites.has(ex.id)?'Quitar favorito ':'Marcar favorito ')+ex.name} className="icon-button" onClick={()=>toggleFavorite(ex)}><Star size={16} color={favorites.has(ex.id)?'var(--lime)':undefined} fill={favorites.has(ex.id)?'var(--lime)':'none'}/></button></div></article>)}</div>
  {displayed.length>limit&&<button className="button secondary" style={{marginTop:12}} onClick={()=>setLimit(limit+24)}>Ver más ejercicios</button>}
  {editing&&<ExerciseEditor key={editing.id||'new'} base={editing} busy={busy} onClose={()=>setEditing(null)} onSave={(data,duplicate=false)=>run(async()=>{
    const id=duplicate?uuid():editing.id||uuid()
    const prior=(store.exercise||[]).find((row:Row)=>row.id===id)||{id,revision:0,data:{}}
    await save('exercise',{...data,id},prior);setEditing(null);notify(data.archived?'Ejercicio archivado':'Ejercicio guardado')
  })}/>}
 </>
}
function ExerciseEditor({base,onClose,onSave,busy}:any){
 const {exercises}=useApp()
 const [value,setValue]=useState<Data>({...base,aliases:base.aliases?.join(', ')||'',secondary:base.secondary?.join(', ')||''})
 const edit=(key:string,v:any)=>setValue(prev=>({...prev,[key]:v}))
 const serialize=()=>({...value,aliases:value.aliases.split(',').map((x:string)=>x.trim()).filter(Boolean),secondary:value.secondary.split(',').map((x:string)=>x.trim()).filter(Boolean)})
 return <Modal wide title={base.id?'Editar ejercicio':'Crear ejercicio'} onClose={onClose}><form className="form" onSubmit={e=>{e.preventDefault();onSave(serialize())}}>
  <div className="form-grid">
   <Field label="Nombre"><input value={value.name} onChange={e=>edit('name',e.target.value)} required maxLength={160}/></Field>
   <Field label="Nombres alternativos"><input value={value.aliases} placeholder="Separados por comas" onChange={e=>edit('aliases',e.target.value)}/></Field>
   <Field label="Grupo principal"><CustomSelect editable value={value.group} required onValueChange={next=>edit('group',next)} options={selectOptions(groups)}/></Field>
   <Field label="Músculos secundarios"><input value={value.secondary} placeholder="Separados por comas" onChange={e=>edit('secondary',e.target.value)}/></Field>
   {Object.entries({subgroup:'Subgrupo muscular',equipment:'Equipamiento',family:'Familia de movimiento',type:'Tipo de ejercicio'}).map(([key,label])=><Field key={key} label={label}><input value={value[key]||''} onChange={e=>edit(key,e.target.value)}/></Field>)}
   <Field label="Referencia de máquina compartida"><input value={value.sharedEquipment||''} maxLength={80} onChange={e=>edit('sharedEquipment',e.target.value)} placeholder="Identificador acordado en el gimnasio"/></Field>
   {!String(value.id||'').startsWith('ex-')&&<Field label="Equivalencia competitiva"><CustomSelect value={value.sharedExercise||''} onValueChange={next=>edit('sharedExercise',next)} options={[{value:"",label:"Ejercicio privado sin equivalencia"}, ...exercises.filter(ex=>ex.id.startsWith('ex-')&&ex.mode===value.mode).map(ex=>({value:String(ex.id),label:String(ex.name)}))]}/></Field>}
   <Field label="Lateralidad"><CustomSelect value={value.side||'Bilateral'} onValueChange={next=>edit('side',next)} options={[{value:"Bilateral",label:"Bilateral"}, {value:"Unilateral",label:"Unilateral"}]}/></Field>
   <Field label="Tipo de medición"><CustomSelect value={value.mode} onValueChange={next=>edit('mode',next)} options={Object.entries(modes).map(([k,v])=>({value:String(k),label:String(v)}))}/></Field>
   {value.mode==='smith'&&<><Field label="Convención Smith"><CustomSelect value={value.smith||'total'} onValueChange={next=>edit('smith',next)} options={[{value:"total",label:"Peso total"}, {value:"effective",label:"Carga efectiva"}, {value:"discs",label:"Solo discos"}]}/></Field><Field label="Carga base conocida (kg)"><input type="number" step=".1" min="0" value={value.barWeight??''} onChange={e=>edit('barWeight',quantity(e.target.value))}/></Field></>}
   <Field label="Icono deportivo"><CustomSelect value={value.icon_key||''} onValueChange={next=>edit('icon_key',next)} options={[{value:"",label:"Automático"}, ...Object.entries(sportIcons).map(([icon,label])=>({value:String(icon),label:String(label)}))]}/></Field>
   <div className="tile-title"><Sport exercise={value}/><span className="muted">Vista previa</span></div>
   <ExerciseImage value={value.image} update={(v:string)=>edit('image',v)}/>
   <details className="inline-details"><summary>Explorar iconos</summary><IconPicker value={value.icon_key} update={(v:string)=>edit('icon_key',v)}/></details>
   {Object.entries({description:'Descripción',instructions:'Instrucciones',notes:'Notas personales'}).map(([key,label])=><Field key={key} label={label}><textarea value={value[key]||''} onChange={e=>edit(key,e.target.value)}/></Field>)}
  </div>
  <div className="actions"><button disabled={busy} className="button primary">Guardar ejercicio</button>{base.id&&<><button type="button" className="button secondary" disabled={busy} onClick={()=>value.name.trim()&&onSave({...serialize(),name:value.name+' · Variante',archived:false},true)}><Copy size={15}/> Duplicar</button><button type="button" className="button secondary" disabled={busy} onClick={()=>onSave({...serialize(),archived:!base.archived})}><Archive size={15}/>{base.archived?'Restaurar':'Archivar'}</button></>}</div>
 </form></Modal>
}


function ExerciseImage({value,update}:{value?:string,update:(value:string)=>void}){
 const {run,busy}=useAction()
 return <div className="stack"><Field label="Imagen personalizada (opcional)"><input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{
   const file=e.target.files?.[0]
   if(!file)return
   const payload=new FormData()
   payload.set('file',file)
   run(async()=>update((await api('/exercise-image','POST',payload)).image))
 }}/></Field>{value&&<button type="button" className="button secondary" onClick={()=>update(undefined)}>Quitar imagen</button>}</div>
}
function IconPicker({value,update}:{value:string,update:(value:string)=>void}){
 const [query,setQuery]=useState('')
 return <div className="stack"><input type="search" aria-label="Buscar icono" placeholder="Buscar icono deportivo" value={query} onChange={e=>setQuery(e.target.value)}/><div className="stack" style={{maxHeight:180,overflow:'auto'}}>{Object.entries(sportIcons).filter(([,label])=>fold(label).includes(fold(query))).map(([icon,label])=><button type="button" key={icon} className="list-row" aria-pressed={icon===value} onClick={()=>update(icon)}><Sport exercise={{icon_key:icon}}/><span>{label}</span></button>)}</div></div>
}
