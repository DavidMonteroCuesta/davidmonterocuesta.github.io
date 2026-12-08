import {analyzeWorkouts} from './analytics'
import {changeCache,readCache,updateCache} from './offline'
import {ApiError} from './errors'
import {personalBackup,restoreBackup} from './portable'
import {checked,compressImage,jpegData,photoBucket,photoPaths,rpc,session,supabase,uploadPhotoFiles} from './supabase'
const kinds=['exercise','workout','routine','measurement','goal','settings','favorite','schedule','program','recovery']
const pageSize=150
let catalogPromise:Promise<unknown>
let photoCleanupAt=0

async function records(){
  const output:any[]=[]
  for(let offset=0;;offset+=pageSize){
    const rows=checked(await supabase.from('forge_records').select('kind,id,revision,data,updated_at')
       .order('kind').order('id').range(offset,offset+pageSize-1))
    output.push(...rows)
    if(rows.length<pageSize)return output.sort((a,b)=>b.updated_at.localeCompare(a.updated_at)||a.id.localeCompare(b.id)).map(({updated_at,...row})=>row)
  }
}
async function photos(){
  return checked(await supabase.from('forge_photos').select('id,date,category').order('date',{ascending:false}).order('id'))
}
function groupState(documents:any[],pictures:any[],officialRecords:any[]){
  const grouped=Object.fromEntries(kinds.map(kind=>[kind,[]])) as Record<string,any[]>
  for(const {kind,...row} of documents)grouped[kind]?.push(row)
  return {...grouped,photos:pictures,analytics:{...analyzeWorkouts(grouped.workout,grouped.settings[0]?.data||{}),records:officialRecords}}
}
async function state(){
  const current=await session()
  if(!current)throw new ApiError(401,'Inicia sesión')
  const key='state:'+current.user.id
  try{
    if(!navigator.onLine)throw new ApiError(503,'Sin conexión')
    const [documents,pictures,officialRecords]=await Promise.all([records(),photos(),rpc('forge_my_records')])
    void updateCache(key,{documents:documents.filter(row=>row.kind!=='recovery'),officialRecords})
    return groupState(documents,pictures,officialRecords)
  }catch(error){
    if(navigator.onLine&&error.status&&error.status<500)throw error
    const saved=await readCache<{documents:any[];officialRecords:any[]}>(key)
    if(saved)return groupState(saved.documents,[],saved.officialRecords)
    throw error
  }
}
async function auth(path:string,body:any){
  switch(path){
    case '/account': {
      const current=await session()
      if(!current)return {user:null,configured:true,setupCode:false}
      const key='account:'+current.user.id
      try{
        if(!navigator.onLine)throw new ApiError(503,'Sin conexión')
        const account=await rpc('forge_account')
        void updateCache(key,account)
        return account
      }catch(error){
        if(error instanceof ApiError&&error.status===403){
          void updateCache(key)
          void updateCache('state:'+current.user.id)
          await supabase.auth.signOut({scope:'local'})
          throw error
        }
        if(!navigator.onLine||!error.status||error.status>=500){
          const saved=await readCache<Record<string,unknown>>(key)
          if(saved)return saved
        }
        throw error
      }
    }
    case '/login':
      checked(await supabase.auth.signInWithPassword({email:body.email.trim(),password:body.password}))
      return auth('/account',undefined)
    case '/logout': {
      const current=await session()
      checked({...await supabase.auth.signOut({scope:'local'}),data:null})
      if(current){
        await updateCache('account:'+current.user.id)
        await updateCache('state:'+current.user.id)
      }
      return {ok:true}
    }
    case '/register': {
      const current=await supabase.functions.invoke('forge-register',{body})
      if(current.error){
        const response=current.error.context
        const failure=response instanceof Response?await response.json().catch(()=>({})):{}
        throw new ApiError(response?.status||503,failure.detail||'No se pudo completar el alta privada')
      }
      return auth('/login',body)
    }
    case '/password':{
      const current=await session()
      if(!current?.user.email)throw new ApiError(401,'Inicia sesión')
      checked(await supabase.auth.signInWithPassword({email:current.user.email,password:body.current}))
      checked(await supabase.auth.updateUser({password:body.password}))
      return {ok:true}
    }
    case '/reset-password':
      checked(await supabase.auth.resetPasswordForEmail(body.email.trim(),{redirectTo:location.origin+'/?recovery=1'}))
      return {ok:true}
    case '/finish-recovery':
      checked(await supabase.auth.updateUser({password:body.password}))
      return {ok:true}
  }
}
export async function cloudDownload(path:string){
  const snapshot=await rpc('forge_personal_snapshot')
  const documents=snapshot.records
  if(path==='/backup')return personalBackup(documents,snapshot.photos)
  if(path==='/export/csv'){
    const escape=(value:string)=>'"'+value.replaceAll('"','""')+'"'
    const csv=['tipo,id,revision,datos',...documents.map(row=>[row.kind,row.id,row.revision,JSON.stringify(row.data)].map(value=>escape(String(value))).join(','))].join('\r\n')
    return new Blob([csv],{type:'text/csv;charset=utf-8'})
  }
  return new Blob([JSON.stringify({version:1,records:documents},null,2)],{type:'application/json'})
}

async function photoAction(method:string,id:string,body?:FormData){
  const current=await session()
  if(!current)throw new ApiError(401,'Inicia sesión')
  const bucket=supabase.storage.from(photoBucket)
  if(method==='POST'){
    const file=body.get('file')
    if(!(file instanceof File))throw new ApiError(422,'Añade una fotografía')
    const photoId=crypto.randomUUID()
    const full=await compressImage(file,1600,.83)
    const thumb=await compressImage(file,400,.75)
    const paths=await uploadPhotoFiles(current.user.id,photoId,full,thumb)
    try{
      return await rpc('forge_photo',{p_action:'add',p_id:photoId,p_date:body.get('day'),p_category:body.get('category')})
    }catch(error){
      const recorded=await supabase.from('forge_photos').select('id').eq('id',photoId).maybeSingle()
      if(!recorded.error&&!recorded.data)await bucket.remove(paths)
      throw error
    }
  }
  await rpc('forge_photo',{p_action:'remove',p_id:id})
  const result=await bucket.remove(photoPaths(current.user.id,id))
  if(result.error)console.warn('FORGE: limpieza de archivo pendiente')
  return {ok:true}
}

export async function cloudApi(path:string,method='GET',body?:unknown){
  const {pathname,searchParams}=new URL(path,'https://forge.invalid')
  const parts=pathname.slice(1).split('/')
  const data=body as any
  const get=(name:string)=>searchParams.get(name)
  const number=(name:string)=>get(name)?Number(get(name)):null
  if(['/account','/login','/logout','/password','/register','/reset-password','/finish-recovery'].includes(pathname))return auth(pathname,body)
  if(pathname==='/catalog'){
    catalogPromise??=Promise.resolve(supabase.from('forge_catalog').select('detail').order('id')).then(result=>{
      const catalog=checked(result).map(row=>row.detail)
      void updateCache('catalog',catalog)
      return catalog
    }).catch(async error=>{
      catalogPromise=undefined
      const cached=await readCache('catalog')
      if(cached)return cached
      throw error
    })
    return catalogPromise
  }
  if(pathname==='/state')return state()
  if(pathname==='/username')return rpc('forge_rename',{p_name:data.username})
  if(parts[0]==='records'){
    const p_kind=parts[1],p_id=parts[2]
    const result=method==='DELETE'?await rpc('forge_delete',{p_kind,p_id,p_revision:number('revision')}):
      await rpc('forge_write',{p_kind,p_id,p_revision:data.revision,p_data:data.data,p_operation:data.operation??null})
    if(p_kind!=='recovery'){
      const current=await session().catch(()=>null)
      if(current){
        await changeCache<{documents:any[];officialRecords:any[]}>('state:'+current.user.id,cached=>{
          const other=cached.documents.filter(row=>row.kind!==p_kind||row.id!==p_id)
          const existing=cached.documents.find(row=>row.kind===p_kind&&row.id===p_id)
          if(method==='DELETE')return {...cached,documents:other}
          if(existing?.revision>result.revision)return cached
          return {...cached,documents:[{kind:p_kind,...result},...other]}
        })
      }
    }
    return result
  }
  if(parts[0]==='photos')return photoAction(method,parts[1],data)
  if(pathname==='/exercise-image'){
    const file=data.get('file')
    if(!(file instanceof File))throw new ApiError(422,'Selecciona una imagen')
    return {image:await jpegData(file)}
  }
  if(pathname==='/restore')return restoreBackup(data.get('file'))
  if(pathname==='/storage'){
    if(Date.now()-photoCleanupAt>86_400_000){
      photoCleanupAt=Date.now()
      rpc('forge_photo_orphans').then(names=>names.length&&supabase.storage.from(photoBucket).remove(names)).catch(()=>{})
    }
    return {version:'3.0.1 — Beyond Olympus',engine:'Supabase · almacenamiento privado'}
  }
  if(parts[0]==='invitations'){
    return rpc('forge_invites',method==='GET'?{p_action:'list'}:method==='DELETE'?{p_action:'revoke',p_token:parts[1]}:
      {p_action:'create',p_hours:data.hours,p_maximum:data.maximum})
  }
  if(parts[0]==='community'){
    const social=(action:string,args:Record<string,unknown>={})=>rpc('forge_social',{p_action:action,p_args:args})
    switch(parts[1]){
      case 'me':return method==='PUT'?social('profile_save',data):social('me')
      case 'people':return social('people',{q:get('q')||''})
      case 'friends':return method==='GET'?social('friends'):social('friend_change',{other:Number(parts[2]),action:data.action})
      case 'profile':return rpc('forge_profile',{p_id:parts[2]?Number(parts[2]):null})
      case 'notifications':return social(parts[2]==='read'?'read':'notifications')
      case 'feed':return method==='GET'?rpc('forge_feed',{p_club:number('club')}):social('cheer',{other:Number(parts[2]),workout:parts[3]})
      case 'competition':return rpc('forge_competition',{p_metric:get('metric')||'sessions',p_exercise:get('exercise')||'',
        p_equipment:get('equipment')||'',p_club:number('club'),p_start:get('start'),p_end:get('end'),p_reps:number('reps')||5,
        p_muscle:get('muscle')||'',p_compare:get('compare')==='true',p_selected:searchParams.getAll('selected').map(Number)})
      case 'groups':{
        if(method==='GET')return social('groups')
        if(!parts[2])return social('group_create',data)
        const club=Number(parts[2])
        if(parts[3]==='members')return social(method==='DELETE'?'group_remove':'group_invite',{club,other:Number(parts[4])})
        if(parts[3]==='accept')return social('group_accept',{club})
        return method==='DELETE'?social('group_delete',{club}):social('group_edit',{...data,club})
      }
    }
  }
  throw new ApiError(404,'Operación desconocida')
}
