import {ApiError} from './errors'
import {cloudEnabled} from './supabase'

export async function api(url:string,method='GET',body?:unknown){
  if(cloudEnabled)return (await import('./cloudApi')).cloudApi(url,method,body)
  const res=await fetch('/api'+url,{method,headers:{'X-Forge-Request':'1',...(body instanceof FormData?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:body instanceof FormData?body:JSON.stringify(body)})
  if(!res.ok){
    const value=await res.json().catch(()=>({}))
    const detail=typeof value.detail==='string'?value.detail:Array.isArray(value.detail)?value.detail.map((e:any)=>e.loc?.slice(-2).join('.')+' '+e.msg).join(' · '):'No se pudo completar la operación'
    throw new ApiError(res.status,detail)
  }
  return res.json()
}
export async function download(path:string){
  const name=path==='/backup'?'forge-backup.zip':'forge.'+path.split('/').at(-1)
  let blob:Blob
  if(cloudEnabled)blob=await (await import('./cloudApi')).cloudDownload(path)
  else{
    const response=await fetch('/api'+path,{method:path==='/backup'?'POST':'GET',headers:{'X-Forge-Request':'1'}})
    if(!response.ok)throw new ApiError(response.status,'No se pudo descargar el archivo')
    blob=await response.blob()
  }
  const link=document.createElement('a')
  link.download=name
  link.href=URL.createObjectURL(blob)
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),4000)
}
