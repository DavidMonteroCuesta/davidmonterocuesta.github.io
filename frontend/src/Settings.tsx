import {useEffect,useState} from 'react'
import {Database,Download,Lock,Settings as Gear,Upload} from 'lucide-react'
import {api,Data,Empty,Field,groups,Modal,PageTitle,useAction,useApp} from './core'

const zones=['Europe/Madrid','Atlantic/Canary','Europe/Lisbon','Europe/London','Europe/Paris','UTC','America/Mexico_City','America/Bogota','America/Argentina/Buenos_Aires','America/New_York']
const themes={dark:['Forge Original','#b9f45d','#101210'],amoled:['AMOLED','#b9f45d','#000000'],crimson:['Crimson','#ff737a','#151012'],electric:['Electric Blue','#79bafa','#101724'],titanium:['Titanium','#c8d4e5','#20242b'],cyber:['Cyber Purple','#c6a5ff','#171223'],light:['Claro','#66a320','#f4f6f1'],contrast:['Alto contraste','#caff75','#070807']}
export default function Settings(){
 const {user,prefs,store,authorize,save,reload,notify,install,refreshAccount}=useApp()
 const {run,busy}=useAction()
 const [draft,setDraft]=useState(prefs)
 const [restore,setRestore]=useState(false)
 const [password,setPassword]=useState(false)
 const [info,setInfo]=useState<Data>({})
 const [installUsed,setInstallUsed]=useState(false)
 const [rename,setRename]=useState(false)
 useEffect(()=>{if(user)api('/storage').then(setInfo).catch(()=>{})},[user])
 const edit=(key:string,value:any)=>setDraft((p:Data)=>({...p,[key]:value}))
 async function backup(){
   const response=await fetch('/api/backup',{method:'POST',headers:{'X-Forge-Request':'1'}})
   if(!response.ok)throw new Error('No se pudo crear la copia')
   const url=URL.createObjectURL(await response.blob())
   const link=document.createElement('a');link.href=url;link.download=response.headers.get('Content-Disposition')?.match(/filename="?([^";]+)/)?.[1]||'forge-backup.zip';link.click()
   setTimeout(()=>URL.revokeObjectURL(url),2000)
   setInfo(await api('/storage'))
 }
 if(!user)return <><PageTitle title="Configuración" description="Preferencias, seguridad y almacenamiento de tu cuenta."/><div className="panel"><Empty icon={Lock} title="Accede a FORGE" action={<button className="button primary" onClick={authorize}>Acceder a FORGE</button>}>Identifícate para sincronizar las preferencias entre dispositivos.</Empty></div></>
 return <>
  <PageTitle title="Configuración" description="Ajusta FORGE y administra tus datos."/>
  <section className="panel page-panel"><h2><Gear size={17}/> Preferencias</h2><form className="form" onSubmit={e=>{e.preventDefault();run(async()=>{await save('settings',draft,store.settings?.[0]||{id:'preferences',revision:0,data:{}});notify('Preferencias guardadas')})}}>
  <div className="form-grid">
   <Field label="Nombre de la aplicación"><input value={draft.appName||''} placeholder="FORGE" maxLength={24} onChange={e=>edit('appName',e.target.value)}/></Field>
   <Field label="Tema"><select value={draft.theme} onChange={e=>{const key=e.target.value;setDraft(previous=>({...previous,theme:key,accent:themes[key][1]}))}}>{Object.entries(themes).map(([key,[label]])=><option key={key} value={key}>{label}</option>)}</select></Field>
   <Field label="Color de acento"><input aria-label="Color de acento" type="color" value={draft.accent} onChange={e=>edit('accent',e.target.value)}/></Field>
   <Field label="Zona horaria"><input required list="zones" value={draft.timezone} onChange={e=>edit('timezone',e.target.value)}/><datalist id="zones">{zones.map(z=><option key={z} value={z}/>)}</datalist></Field>
   <Field label="Primer día de la semana"><select value={draft.firstDay} onChange={e=>edit('firstDay',e.target.value)}><option>Lunes</option><option>Domingo</option></select></Field>
   <Field label="Unidad de peso en el panel y progreso"><select value={draft.units} onChange={e=>edit('units',e.target.value)}><option value="kg">Kilogramos</option><option value="lb">Libras</option></select></Field>
   <Field label="Descanso predeterminado (s)"><input type="number" min="0" max="3600" required value={draft.rest} onChange={e=>edit('rest',e.target.valueAsNumber)}/></Field>
   <Field label="Objetivo de entrenos semanales"><input type="number" min="1" max="50" required value={draft.weekly} onChange={e=>edit('weekly',e.target.valueAsNumber)}/></Field>
   <Field label="Umbral de tendencia (%)"><input type="number" min="1" max="50" required value={draft.trendThreshold??5} onChange={e=>edit('trendThreshold',e.target.valueAsNumber)}/></Field>
   <Field label="Sesiones comparables para tendencias"><input type="number" min="3" max="12" required value={draft.trendSamples??3} onChange={e=>edit('trendSamples',e.target.valueAsNumber)}/></Field>
   <Field label="Fórmula de 1RM"><select value={draft.formula} onChange={e=>edit('formula',e.target.value)}><option>Epley</option><option>Brzycki</option></select></Field>
  </div>
  <div className="theme-options" aria-label="Previsualizaciones de temas">{Object.entries(themes).map(([key,[label,accent,background]])=><button type="button" className="theme-preview" aria-pressed={draft.theme===key} key={key} onClick={()=>setDraft(previous=>({...previous,theme:key,accent}))}><span style={{background,color:accent}}>Aa</span>{label}</button>)}</div>
  <div className="actions">{Object.entries({sounds:'Avisos sonoros',vibration:'Vibración',warmups:'Incluir calentamiento en estadísticas'}).map(([key,label])=><label key={key} className="check chip"><input type="checkbox" checked={Boolean(draft[key])} onChange={e=>edit(key,e.target.checked)}/>{label}</label>)}</div>
  <details className="inline-details"><summary>Objetivos semanales de series por grupo muscular</summary><div className="form-grid">{groups.filter(g=>g!=='Cardio').map(g=><Field key={g} label={g}><input type="number" min="0" value={draft.muscleGoals?.[g]??''} onChange={e=>edit('muscleGoals',{...draft.muscleGoals,[g]:e.target.value?e.target.valueAsNumber:0})}/></Field>)}</div></details>
  <div><button className="button primary" disabled={busy}>Guardar preferencias</button></div>
  </form></section>
  <section className="panel page-panel"><h2><Database size={17}/> Almacenamiento y copias</h2><p className="muted" style={{marginBottom:10}}>FORGE {info.version||'1.0.0'} · {info.bytes==null?'SQLite en el servidor':(info.bytes/1048576).toFixed(2)+' MB de datos'} · Última copia: {info.lastBackup?new Date(info.lastBackup).toLocaleString('es-ES',{timeZone:prefs.timezone}):'sin copias'}</p><div className="actions"><button className="button secondary" disabled={busy} onClick={()=>run(backup)}><Download size={15}/> Crear y descargar copia</button><button className="button secondary" onClick={()=>setRestore(true)}><Upload size={15}/> Restaurar copia</button><a className="button secondary" href="/api/export/json" download><Download size={15}/> Exportar JSON</a><a className="button secondary" href="/api/export/csv" download><Download size={15}/> Exportar CSV</a></div></section>
  <section className="panel page-panel"><h2><Lock size={17}/> Cuenta privada</h2><p className="muted" style={{marginBottom:10}}>Sesión iniciada como {user}.</p><div className="actions"><button className="button secondary" onClick={()=>setPassword(true)}>Cambiar contraseña</button><button className="button secondary" onClick={()=>setRename(true)}>Cambiar usuario</button>{install&&!installUsed&&<button className="button secondary" onClick={async()=>{await install.prompt();setInstallUsed(true)}}>Instalar FORGE</button>}</div></section>
  {rename&&<Modal title="Cambiar nombre de usuario" onClose={()=>setRename(false)}><form className="form" onSubmit={e=>{e.preventDefault();const body=Object.fromEntries(new FormData(e.currentTarget));run(async()=>{await api('/username','POST',body);await refreshAccount();setRename(false);notify('Usuario actualizado')})}}><Field label="Nombre de usuario"><input name="username" required maxLength={80} defaultValue={user}/></Field><button className="button primary" disabled={busy}>Guardar nombre</button></form></Modal>}
  {password&&<Modal title="Cambiar contraseña" onClose={()=>setPassword(false)}><form className="form" onSubmit={e=>{e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));run(async()=>{await api('/password','POST',values);setPassword(false);notify('Contraseña cambiada')})}}><Field label="Contraseña actual"><input type="password" autoComplete="current-password" name="current" required/></Field><Field label="Nueva contraseña"><input type="password" autoComplete="new-password" name="password" minLength={12} required/></Field><button className="button primary" disabled={busy}>Cambiar contraseña</button></form></Modal>}
  {restore&&<Modal title="Restaurar copia de seguridad" onClose={()=>setRestore(false)}><p>La copia reemplazará los entrenamientos, rutinas, preferencias y fotografías de esta cuenta.</p><form className="form" onSubmit={e=>{e.preventDefault();const body=new FormData(e.currentTarget);run(async()=>{await api('/restore','POST',body);await reload();setRestore(false);notify('Copia restaurada')})}}><Field label="Copia FORGE (.zip)"><input name="file" type="file" accept=".zip,application/zip" required/></Field><label className="check"><input type="checkbox" required/> Confirmo la sustitución de mis datos.</label><button className="button secondary danger" disabled={busy}>Restaurar copia</button></form></Modal>}
 </>
}
