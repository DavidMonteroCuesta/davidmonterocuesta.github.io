import {syncSystemBars} from './nativeShell'
import React,{lazy,Suspense,useCallback,useEffect,useMemo,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Activity,Bell,CalendarDays,ChartNoAxesCombined,ChevronDown,ChevronRight,ClipboardList,Dumbbell,Flame,House,LogIn,Menu,PanelLeftClose,PanelLeftOpen,Plus,Settings,Target,Trophy,UserRound,WifiOff,X,Zap} from 'lucide-react'
import {api,ApiError,AppContext,Data,defaults,Field,Modal,Row,Store,uuid} from './core'
import {invalidateRanks} from './olympus/service'
import {cloudEnabled,rpc,supabase} from './services/supabase'
import './style.css'
import './forge2.css'
import './beyond/beyond.css'
import ActiveDock from './beyond/ActiveDock'
import {pendingNewWorkouts,writeOperation} from './workoutQueue'
import SectionSelector from './ascension/SectionSelector'
import {competitionLinks,competitionView,rankPath,rankView,type SectionLink} from './ascension/sections'
import './ascension/ascension.css'
import './polish/orientation.css'
import './polish/touch.css'
import './polish/forms.css'
import './polish/type.css'

const Dashboard=lazy(()=>import('./Dashboard'))
const Library=lazy(()=>import('./Library'))
const Train=lazy(()=>import('./Train'))
const Routines=lazy(()=>import('./Routines'))
const Progress=lazy(()=>import('./Progress'))
const MuscleEvolution=lazy(()=>import('./ascension/MuscleEvolution'))
const Personal=lazy(()=>import('./Personal'))
const Community=lazy(()=>import('./Community'))
const Celebration=lazy(()=>import('./olympus/Celebration'))
const Programs=lazy(()=>import('./beyond/Programs'))
const Recovery=lazy(()=>import('./beyond/Recovery'))
const PlateCalculator=lazy(()=>import('./beyond/PlateCalculator'))
const Duels=lazy(()=>import('./beyond/Duels'))
const Missions=lazy(()=>import('./beyond/Missions'))
const Sharing=lazy(()=>import('./beyond/Sharing'))
const DashboardModules=lazy(()=>import('./beyond/DashboardModules'))
const SettingsPage=lazy(()=>import('./Settings'))

const navigation=[
 ['Inicio','',House],['Entrenar','entrenar',Dumbbell],['Rutinas','rutinas',ClipboardList],['Ejercicios','ejercicios',Activity],
 ['Progreso','progreso',ChartNoAxesCombined],['Competir','ranking',Trophy],['Perfil','perfil',UserRound],['Calendario','calendario',CalendarDays],['Evolución física','evolucion',Flame],['Récords','records',Trophy],['Objetivos','objetivos',Target],['Configuración','configuracion',Settings],
 ['Programas','programas',ClipboardList],['Calculadora','discos',Plus],
 ['Recuperación','recuperacion',Flame],['Duelos','duelos',Trophy],['Misiones','misiones',Target],
 ['Planes compartidos','compartidos',ClipboardList],['Evolución muscular','evolucion-muscular',Activity],
] as const
const mobileSections=[navigation[0],navigation[4],navigation[1],navigation[5],navigation[6]]
const progressPages=['progreso','evolucion-muscular','calendario','evolucion','records',...(cloudEnabled?['recuperacion']:[])]
const trainingPages=['entrenar','rutinas',...(cloudEnabled?['programas','compartidos']:[]),'ejercicios','discos']
const profilePages=['perfil','objetivos','configuracion']
const competitivePages=['ranking',...(cloudEnabled?['duelos','misiones']:[])]
const sideSections=[['Inicio',['']],['Entrenar',trainingPages],['Progreso',progressPages],['Competir',competitivePages],['Perfil',profilePages]] as const
const invitationCode=()=>new URLSearchParams(location.hash.slice(1)).get('invitacion')||new URLSearchParams(location.search).get('invitacion')||''
const retiredRoutes=new Map([['mapa-muscular','progreso'],['personalizacion','perfil']])
const current=()=>window.location.pathname.replace(/^\/+|\/+$/g,'').split('/')

// En móvil la app es vertical. El bloqueo real solo funciona en la PWA instalada; en el navegador se avisa al girar.
function RotateNotice(){
 useEffect(()=>{
  try{(screen.orientation as any)?.lock?.('portrait')?.catch?.(()=>{})}catch{/* no disponible fuera de la PWA */}
 },[])
 return <div className="rotate-notice" role="alert"><p><b>Gira el móvil</b><br/>FORGE se usa en vertical.</p></div>
}
function App(){
 const [route,setRoute]=useState(current)
 const [store,setStore]=useState<Store>({})
 const [catalog,setCatalog]=useState<Data[]>([])
 const [account,setAccount]=useState<Data>({})
 const [auth,setAuth]=useState(false)
 const [recovery,setRecovery]=useState(false)
 const [news,setNews]=useState(false)
 const [rankStatus,setRankStatus]=useState('')
 const [menu,setMenu]=useState(false)
 const [collapsed,setCollapsed]=useState(false)
 const [keyboard,setKeyboard]=useState(false)
 const [inviteMode,setInviteMode]=useState(Boolean(invitationCode()))
 useEffect(()=>{
   const viewport=window.visualViewport
   const resize=()=>setKeyboard(Boolean(viewport&&innerHeight-viewport.height>110))
   viewport?.addEventListener('resize',resize)
   return()=>viewport?.removeEventListener('resize',resize)
 },[])
 useEffect(()=>{if(inviteMode)setAuth(true)},[inviteMode])
 const [toast,setToast]=useState('')
 const [online,setOnline]=useState(navigator.onLine)
 const [loaded,setLoaded]=useState(false)
 const [install,setInstall]=useState<any>(null)
 const [worker,setWorker]=useState<ServiceWorker>(null)
 useEffect(()=>{
   if(!import.meta.env.PROD||!('serviceWorker' in navigator))return
   let active=true
   navigator.serviceWorker.register('/sw.js').then(registration=>{
     const check=()=>{if(active&&registration.waiting&&navigator.serviceWorker.controller)setWorker(registration.waiting)}
     check()
     registration.addEventListener('updatefound',()=>registration.installing?.addEventListener('statechange',check))
   }).catch(()=>{})
   return()=>{active=false}
 },[])
 useEffect(()=>{
   const listener=(e:Event)=>{e.preventDefault();setInstall(e)}
   window.addEventListener('beforeinstallprompt',listener)
   return()=>window.removeEventListener('beforeinstallprompt',listener)
 },[])
 const user=account.user||''
 const prefRow=store.settings?.find((r:Row)=>r.id==='preferences')
 const prefs={...defaults,...prefRow?.data}
 const name=prefs.appName||'FORGE'
 const exercises=useMemo(()=>{
   const custom=(store.exercise||[]).map((row:Row)=>({...row.data,id:row.id}))
   const changed=new Map(custom.map(exercise=>[exercise.id,exercise]))
   return [...catalog.map(exercise=>changed.get(exercise.id)||exercise),...custom.filter(exercise=>!exercise.id.startsWith('ex-'))] as Data[]
 },[catalog,store.exercise])
 const go=(page:string)=>{history.pushState({},'','/'+page);setRoute(current());setMenu(false);window.scrollTo(0,0)}
 const notify=useCallback((message:string)=>setToast(message),[])
 const reload=useCallback(async(owner?:string|number)=>{
   const next=await api('/state')
   const current=await supabase?.auth.getSession()
   const uid=owner||current?.data.session?.user.id
   if(uid){
     const queued=await pendingNewWorkouts(uid).catch(()=>[])
     next.workout=[...queued.filter(row=>!next.workout?.some((saved:Row)=>saved.id===row.id)),...(next.workout||[])]
   }
   setStore(next)
 },[])
 const identify=useCallback(async()=>{
   const value=await api('/account')
   setAccount(previous=>{if(previous.userId!==value.userId)setStore({});return value})
   if(value.user)await reload(value.uid||value.userId)
   else setStore({})
 },[reload])
 useEffect(()=>{
   if(!supabase)return
   const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{
     if(event==='PASSWORD_RECOVERY'){setRecovery(true);setAuth(true)}
     if(event==='SIGNED_OUT'){setAccount({configured:true});setStore({})}
   })
   if(location.search.includes('recovery=1'))supabase.auth.getSession().then(result=>{
     if(result.data.session){setRecovery(true);setAuth(true)}
   }).catch(()=>{})
   return()=>subscription.unsubscribe()
 },[])
 useEffect(()=>{
   Promise.allSettled([identify(),api('/catalog').then(setCatalog)]).then(results=>{
    if(results.some(r=>r.status==='rejected'))notify('No se pudo conectar con FORGE.')
    setLoaded(true)
   })
   const onPop=()=>setRoute(current())
   const onNetwork=()=>{setOnline(navigator.onLine);if(navigator.onLine)identify().catch(()=>{})}
   window.addEventListener('popstate',onPop)
   window.addEventListener('online',onNetwork)
   window.addEventListener('offline',onNetwork)
   return()=>{window.removeEventListener('popstate',onPop);window.removeEventListener('online',onNetwork);window.removeEventListener('offline',onNetwork)}
 },[identify,notify])
 useEffect(()=>{if(!toast)return;const timer=window.setTimeout(()=>setToast(''),5500);return()=>clearTimeout(timer)},[toast])
 useEffect(()=>{document.documentElement.dataset.theme=prefs.theme;document.documentElement.style.setProperty('--lime',prefs.accent);syncSystemBars(prefs.theme)},[prefs.theme,prefs.accent])
 const authorize=()=>{if(user)return true;setAuth(true);return false}
 async function save(kind:string,data:Data,row?:Row,refresh=true,operation?:string){
   if(!authorize())throw new ApiError(401,'Inicia sesión para guardar tus datos')
   const next=await api('/records/'+kind+'/'+(row?.id||uuid()),'PUT',{revision:row?.revision||0,data,operation})
   setStore(previous=>({...previous,[kind]:[next,...(previous[kind]||[]).filter((entry:Row)=>entry.id!==next.id)]}))
   if(cloudEnabled&&account.userId&&kind==='workout'&&next.data.ended){
     const owner=account.userId
     void rpc('forge_beyond_sync').then(status=>{
       if(status.ranked==='confirmed'){setRankStatus('');invalidateRanks(owner,next.id)}
       else setRankStatus('Entrenamiento guardado · puntuación pendiente')
     }).catch(()=>setRankStatus('Entrenamiento guardado · comprobación competitiva pendiente'))
   }
   if(refresh) await reload().catch(()=>notify('Guardado. La actualización de la vista se reintentará al recuperar la conexión.'))
   return next
 }
 async function stageWorkout(data:Data){
   if(!authorize())throw new ApiError(401,'Inicia sesión')
   const row={id:uuid(),data,revision:0}
   await writeOperation(account.uid||account.userId,row.id,{id:uuid(),data,revision:0})
   setStore(previous=>({...previous,workout:[row,...(previous.workout||[])]}))
   return row
 }
 async function remove(kind:string,row:Row){
   await api('/records/'+kind+'/'+row.id+'?revision='+row.revision,'DELETE')
   if(cloudEnabled&&account.userId&&kind==='workout')invalidateRanks(account.userId)
   await reload().catch(()=>notify('Eliminado. La vista se actualizará al recuperar la conexión.'))
 }
 const logout=async()=>{try{await api('/logout','POST');await identify();go('')}catch(e){notify(e.message)}}
 const [routePage,routeId]=route
 const replacement=retiredRoutes.get(routePage)
 const page=replacement||routePage
 const id=replacement?undefined:routeId
 useEffect(()=>{
   if(replacement)history.replaceState(history.state,'','/'+replacement)
 },[route,replacement])
 const active=store.workout?.find((r:Row)=>!r.data.ended)
 const today=new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'long',timeZone:prefs.timezone}).format(new Date())
 const title=navigation.find(([,key])=>key===page)?.[0]||'Inicio'
 const openWorkout=(session:string)=>go('entrenar/'+session)
 const communityPages=['ranking','perfil','notificaciones']
 const section=progressPages.includes(page)?'progreso':trainingPages.includes(page)?'entrenar':profilePages.includes(page)?'perfil':competitivePages.includes(page)?'ranking':page
 const dock=Boolean(user&&active&&(page!=='entrenar'||id!==active.id))
 useEffect(()=>{
   if(!cloudEnabled||!account.userId||!online)return
   const owner=account.userId
   const retry=()=>void rpc('forge_beyond_sync').then(result=>{
     setRankStatus(result.ranked==='pending'?'Puntuación competitiva pendiente de procesamiento':'')
     if(result.ranked==='confirmed')invalidateRanks(owner)
   }).catch(()=>{})
   if(rankStatus){const timer=window.setInterval(retry,30_000);return()=>window.clearInterval(timer)}
   retry()
 },[account.userId,online,Boolean(rankStatus)])
 const tabs=section==='progreso'?progressPages:section==='entrenar'?trainingPages:section==='perfil'&&user?profilePages:[]
 const links:SectionLink[]=section==='ranking'&&user?competitionLinks(cloudEnabled):tabs.map(path=>{
   const [label,,icon]=navigation.find(([,value])=>value===path)
   return {path,label,icon}
 })
 if(section==='perfil'&&cloudEnabled&&user)links.splice(1,0,{path:'perfil/titulos',label:'Mis títulos',icon:Trophy})
 const rankingSection=competitionView(id,cloudEnabled)
 const activeSection=page==='ranking'?(rankingSection==='rangos'?rankPath(rankView(location.search)):'ranking/'+rankingSection):
   page==='perfil'&&id==='titulos'?'perfil/titulos':page
 const sectionTitle=navigation.find(([,value])=>value===section)?.[0]||title
 const additions:Record<string,React.ReactNode>={
   programas:<Programs/>,recuperacion:<Recovery/>,discos:<PlateCalculator/>,duelos:<Duels id={id}/>,
   misiones:<Missions/>,compartidos:<Sharing/>,
 }
 const view=page==='evolucion-muscular'?<MuscleEvolution/>:cloudEnabled&&additions[page]?additions[page]:
  communityPages.includes(page)?<Community page={page} id={id}/>:page==='ejercicios'?<Library/>:page==='entrenar'?<Train id={id}/>:
  page==='rutinas'?<Routines/>:page==='progreso'||page==='records'?<Progress page={page} id={id}/>:
  ['calendario','evolucion','objetivos'].includes(page)?<Personal page={page}/>:page==='configuracion'?<SettingsPage/>:
  <><Dashboard/>{cloudEnabled&&user&&<DashboardModules key={account.userId}/>}</>
 return <AppContext.Provider value={{store,exercises,prefs,user,userId:account.userId,draftOwner:account.uid||account.userId,go,save,stageWorkout,remove,reload,notify,authorize,openWorkout,install,refreshAccount:identify}}>
  <div className={'shell forge-shell '+(collapsed?'is-collapsed ':'')+(keyboard?'has-keyboard ':'')+(dock?'has-active-dock':'')}>
    {menu&&<button aria-label="Cerrar navegación" className="mobile-backdrop" onClick={()=>setMenu(false)}/>}
    <aside className={'sidebar '+(menu?'expanded':'')}>
      <a className="wordmark" href="/" onClick={e=>{e.preventDefault();go('')}}><span className="brand-icon"><Zap size={24} fill="currentColor" strokeWidth={1.5}/></span><span>{name}<small>REGISTRO DE ENTRENAMIENTO</small></span></a>
      <div className="side-nav">
        {sideSections.map(([label,keys])=><React.Fragment key={label}>
          {label!=='Inicio'&&<p>{label.toUpperCase()}</p>}
          {keys.map(key=>{const [text,,Icon]=navigation.find(([,value])=>value===key);return <Nav key={key} label={text} section={key} Icon={Icon} page={page} go={go}/>})}
        </React.Fragment>)}
      </div>
      <div className="sidebar-bottom">
       <div className="connection"><i className={online?'':'offline'}/>{online?'Conexión activa':'Sin conexión'}</div>
       <button className="account" onClick={()=>user?go('configuracion'):setAuth(true)}><span className="avatar">{(user||name).slice(0,1).toUpperCase()}</span><span><b>{user||'Cuenta privada'}</b><small>{user?'Mi espacio':'Acceder a FORGE'}</small></span><ChevronRight size={15}/></button>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar">
       <div className="breadcrumb">
        <button className="icon-button desktop-collapse" aria-label={collapsed?'Expandir navegación':'Contraer navegación'} onClick={()=>setCollapsed(!collapsed)}>{collapsed?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}</button>
        <a className="mobile-brand" href="/" onClick={e=>{e.preventDefault();go('')}}><Zap size={18} fill="currentColor"/><span>{name}</span></a>
        <span className="breadcrumb-brand">Mi espacio</span><ChevronRight size={13}/>
        {links.length>0?<SectionSelector section={sectionTitle} active={activeSection} links={links} onNavigate={go}/>:
         <strong>{page==='notificaciones'?'Notificaciones':title}</strong>}
       </div>
       <div className="top-actions">
        <span className="top-date"><CalendarDays size={15}/>{today}</span>
        <button className="icon-button top-bell" aria-label="Notificaciones" onClick={()=>user?go('notificaciones'):setAuth(true)}><Bell size={19}/></button>
        <button className="avatar top-avatar" aria-label={user?'Mi perfil':'Acceder a FORGE'} onClick={()=>user?go('perfil'):setAuth(true)}>{(user||name).slice(0,1).toUpperCase()}</button>
       </div>
      </header>
      <main className="content">
       {rankStatus&&<div className="beyond-rank-status" role="status">{rankStatus}</div>}
       {page==='configuracion'&&cloudEnabled&&<button className="button secondary beyond-news" onClick={()=>setNews(true)}>Novedades de FORGE 4.0</button>}
       <Suspense fallback={<div className="loading">Cargando…</div>}>{view}
        {page===''&&cloudEnabled&&!localStorage.getItem('forge-news-4')&&<button className="button secondary beyond-news beyond-news-end" onClick={()=>setNews(true)}>Novedades de FORGE 4.0</button>}
       </Suspense>
      </main>
    </div>
    {dock&&<ActiveDock row={active} open={()=>openWorkout(active.id)}/>}
    <nav className="mobile-nav" aria-label="Principal">{mobileSections.map(([label,key,Icon])=><Nav key={key} {...{label,section:key,Icon,page:section,go}}/>)}</nav>
  </div>
  {cloudEnabled&&user&&account.userId&&<Suspense fallback={null}><Celebration key={account.userId} recording={page==='entrenar'&&Boolean(id&&active?.id===id)}/></Suspense>}
  {news&&<Modal title="FORGE 4.0 — ASCENSION" onClose={()=>{localStorage.setItem('forge-news-4','1');setNews(false)}}>
    <ul className="beyond-news-list"><li>Tipos de serie, RIR y descensos de carga.</li>
     <li>Gráficas de evolución muscular.</li><li>Selector compacto para navegar por secciones.</li></ul>
    <button className="button primary" onClick={()=>{localStorage.setItem('forge-news-4','1');setNews(false)}}>Entendido</button>
  </Modal>}
  {!online&&<div className="offline-indicator"><WifiOff size={16}/> Sin conexión</div>}
  <RotateNotice/>
  {toast&&<div className="toast" role="status">{toast}<button className="icon-button" aria-label="Cerrar aviso" onClick={()=>setToast('')}><X size={16}/></button></div>}
  {auth&&<Auth recovery={recovery} configured={cloudEnabled||account.configured} enabled={account.setupCode} loaded={loaded} invited={inviteMode} toggleInvite={()=>setInviteMode(p=>!p)} close={()=>{setAuth(false);setRecovery(false)}} onDone={async()=>{await identify();setInviteMode(false);setAuth(false);setRecovery(false);if(invitationCode()||location.search.includes('recovery='))go('perfil');notify('Sesión iniciada')}}/>}
  {worker&&page!=='entrenar'&&<div className="offline-indicator"><button className="button secondary" onClick={()=>{navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});worker.postMessage('FORGE_UPDATE')}}>Actualizar FORGE</button></div>}
  {page==='configuracion'&&user&&<button className="logout-float button secondary" onClick={logout}><LogIn size={16}/> Cerrar sesión</button>}
 </AppContext.Provider>
}
function Nav({label,section,Icon,page,go}:{label:string,section:string,Icon:any,page:string,go:(p:string)=>void}){
 return <a className={'nav-link '+(section===page?'selected':'')} href={'/'+section} title={label} aria-current={page===section?'page':undefined} onClick={e=>{e.preventDefault();go(section)}}><Icon size={18}/><span>{label}</span></a>
}
function Auth({configured,enabled,loaded,invited,toggleInvite,close,onDone,recovery}:any){
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const [reset,setReset]=useState(false)
 const [sent,setSent]=useState(false)
 return <Modal title={recovery?'Elige una nueva contraseña':reset?'Recuperar cuenta':invited?'Crear cuenta con invitación':configured?'Iniciar sesión':'Configurar cuenta privada'} onClose={close}>
  <p className="muted">{configured?'Accede a tus entrenamientos y datos de progreso.':'Crea tu cuenta para guardar tus entrenamientos en el servidor.'}</p>
  {!invited&&!configured&&loaded&&!enabled?<p className="error">El servidor necesita la variable FORGE_SETUP_CODE para habilitar la configuración inicial.</p>:<form className="form" onSubmit={async e=>{
   e.preventDefault();setError('');setBusy(true)
   const values=Object.fromEntries(new FormData(e.currentTarget))
   try{
    await api(recovery?'/finish-recovery':reset?'/reset-password':invited?'/register':configured?'/login':'/setup','POST',values)
    if(reset)setSent(true)
    else await onDone()
   }catch(err){setError(err.message)}finally{setBusy(false)}
  }}>
   {!recovery&&(!cloudEnabled||invited)&&<Field label="Usuario"><input name="username" required autoComplete="username" maxLength={80}/></Field>}
   {cloudEnabled&&!recovery&&<Field label="Correo electrónico"><input name="email" type="email" required autoComplete="email" maxLength={254}/></Field>}
   {!reset&&<Field label="Contraseña"><input name="password" type="password" required minLength={configured&&!invited&&!recovery?1:12} maxLength={cloudEnabled?72:256} autoComplete={configured&&!invited&&!recovery?'current-password':'new-password'}/></Field>}
   {(!reset&&!recovery&&(invited||!configured))&&<Field label={invited?'Código de invitación':'Código de configuración'}><input key={String(invited)} name="code" type="password" defaultValue={invited?invitationCode():''} required autoComplete="off"/></Field>}
   {error&&<div className="error" role="alert">{error}</div>}
   {sent&&<p role="status">Si el correo está autorizado y el proveedor permite el envío, recibirás un enlace.</p>}
   <button className="button primary" disabled={busy||sent}>{recovery?'Guardar contraseña':reset?'Enviar enlace':configured&&!invited?'Entrar':'Crear cuenta'}</button>
  </form>}
  {!reset&&!recovery&&<button className="text-button" onClick={toggleInvite}>{invited?'Volver al acceso':'Tengo una invitación'}</button>}
  {cloudEnabled&&!invited&&!recovery&&<button className="text-button" onClick={()=>{setReset(!reset);setSent(false);setError('')}}>{reset?'Volver al acceso':'He olvidado mi contraseña'}</button>}
 </Modal>
}
createRoot(document.getElementById('root')!).render(<App/>)
