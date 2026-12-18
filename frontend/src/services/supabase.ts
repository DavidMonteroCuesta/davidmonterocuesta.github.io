import {createClient} from '@supabase/supabase-js'
import {ApiError} from './errors'

const url=import.meta.env.VITE_SUPABASE_URL?.trim()
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
export const cloudEnabled=import.meta.env.VITE_FORGE_BACKEND!=='legacy'&&Boolean(url&&key)
export const supabase=cloudEnabled?createClient(url,key,{
  auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}
}):null
export const photoBucket='forge-progress'

export function checked<T>(result:{data:T,error:any,status?:number}):T{
  if(result.error){
    const code=String(result.error.code||'')
    const status=code.startsWith('PT')?Number(code.slice(2)):
      code==='23505'?409:['22','23'].includes(code.slice(0,2))?422:
      code==='42501'?403:result.error.status||result.status||503
    throw new ApiError(status,result.error.message||'No se pudo completar la operación en Supabase')
  }
  return result.data
}
export async function rpc(name:string,args?:Record<string,any>){
  return checked(await supabase.rpc(name,args))
}
export async function session(){
  return checked(await supabase.auth.getSession()).session
}
// Las URLs firmadas duran 300 s: se reutilizan 240 s y las peticiones del mismo momento se agrupan en una sola.
const signedLife=300,signedReuse=240_000
const signedCache=new Map<string,{url:string,until:number}>()
let signedQueue:{path:string,resolve:(url:string)=>void,reject:(error:unknown)=>void}[]=[]
async function flushSigned(){
  const batch=signedQueue
  signedQueue=[]
  try{
    const paths=[...new Set(batch.map(item=>item.path))]
    const rows=checked(await supabase.storage.from(photoBucket).createSignedUrls(paths,signedLife))
    const urls=new Map<string,string>()
    for(const row of rows)if(row.path&&row.signedUrl&&!row.error)urls.set(row.path,row.signedUrl)
    for(const item of batch){
      const url=urls.get(item.path)
      if(url){signedCache.set(item.path,{url,until:Date.now()+signedReuse});item.resolve(url)}
      else item.reject(new ApiError(404,'No se pudo firmar la foto'))
    }
  }catch(error){for(const item of batch)item.reject(error)}
}
export async function signedPhoto(id:string,thumb=false){
  const current=await session()
  if(!current)throw new ApiError(401,'Inicia sesión para ver esta foto')
  const path=current.user.id+'/'+id+(thumb?'-thumb':'')+'.jpg'
  const cached=signedCache.get(path)
  if(cached&&cached.until>Date.now())return cached.url
  return new Promise<string>((resolve,reject)=>{
    if(!signedQueue.length)setTimeout(flushSigned,25)
    signedQueue.push({path,resolve,reject})
  })
}

export function compressImage(input:File,max:number,quality:number):Promise<Blob>{
  if(input.size>10_000_000||!['image/jpeg','image/webp','image/png'].includes(input.type))
    return Promise.reject(new ApiError(422,'Usa una imagen JPG, PNG o WebP de hasta 10 MB'))
  return createImageBitmap(input).then(image=>{
    try{
      if(image.width*image.height>30_000_000)throw new ApiError(422,'La imagen es demasiado grande')
      const ratio=Math.min(1,max/Math.max(image.width,image.height))
      const canvas=document.createElement('canvas')
      canvas.width=Math.max(1,Math.round(image.width*ratio))
      canvas.height=Math.max(1,Math.round(image.height*ratio))
      const context=canvas.getContext('2d')
      context.fillStyle='#fff'
      context.fillRect(0,0,canvas.width,canvas.height)
      context.drawImage(image,0,0,canvas.width,canvas.height)
      return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>{
        if(blob&&blob.size<=2_097_152)resolve(blob)
        else reject(new ApiError(422,'No se pudo comprimir la imagen'))
      },'image/jpeg',quality))
    }finally{image.close()}
  })
}
export async function jpegData(input:File){
  const blob=await compressImage(input,480,.74)
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(String(reader.result))
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
export function photoPaths(uid:string,id:string){return [uid+'/'+id+'.jpg',uid+'/'+id+'-thumb.jpg']}
export async function uploadPhotoFiles(uid:string,id:string,full:Blob,thumb:Blob){
  const paths=photoPaths(uid,id)
  const bucket=supabase.storage.from(photoBucket)
  const started:string[]=[]
  try{
    for(const [index,blob] of [full,thumb].entries()){
      checked(await bucket.upload(paths[index],blob,{contentType:'image/jpeg',cacheControl:'0',upsert:false}))
      started.push(paths[index])
    }
  }catch(error){if(started.length)await bucket.remove(started);throw error}
  return paths
}
