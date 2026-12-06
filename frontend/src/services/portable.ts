import {unzipSync,zipSync,strFromU8,strToU8} from 'fflate'
import {ApiError} from './errors'
import {checked,rpc,photoBucket,photoPaths,session,supabase,uploadPhotoFiles} from './supabase'
const decoder=new TextDecoder()
const validId=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/

export async function personalBackup(records:any[],photos:any[]){
  const current=await session()
  if(!current)throw new ApiError(401,'Inicia sesión para crear una copia')
  const files:Record<string,Uint8Array>={'forge.json':strToU8(JSON.stringify({version:1,records,photos}))}
  const bucket=supabase.storage.from(photoBucket)
  for(const photo of photos){
    const paths=photoPaths(current.user.id,photo.id)
    for(const path of paths){
      const blob=checked(await bucket.download(path))
      files['photos/'+path.split('/').at(-1)]=new Uint8Array(await blob.arrayBuffer())
    }
  }
  return new Blob([zipSync(files,{level:3}) as BlobPart],{type:'application/zip'})
}
export async function restoreBackup(file:File){
  if(!(file instanceof File)||file.size>140_000_000)throw new ApiError(422,'La copia es demasiado grande')
  let remaining=145_000_000
  let files:ReturnType<typeof unzipSync>
  let manifest:any
  try{
    files=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:entry=>{
      const photo=/^photos\/[a-f0-9-]{36}(-thumb)?\.jpg$/.test(entry.name)
      if(entry.name!=='forge.json'&&!photo)throw new Error()
      if(entry.originalSize>(photo?2_097_152:18_000_000)||(remaining-=entry.originalSize)<0)throw new Error()
      return true
    }})
    manifest=JSON.parse(decoder.decode(files['forge.json']))
    if(manifest.version!==1||!Array.isArray(manifest.records)||!Array.isArray(manifest.photos)||
       manifest.records.length>15000||manifest.photos.length>150)throw new Error()
    const seen=new Set()
    for(const photo of manifest.photos){
      if(!validId.test(photo.id)||seen.has(photo.id))throw new Error()
      seen.add(photo.id)
      for(const ext of ['.jpg','-thumb.jpg']){
        const bytes=files['photos/'+photo.id+ext]
        if(!bytes||bytes[0]!==255||bytes[1]!==216)throw new Error()
      }
    }
  }catch{throw new ApiError(422,'Formato de copia FORGE 2.1 inválido. Para SQLite usa el procedimiento de migración.')}
  const current=await session()
  if(!current)throw new ApiError(401,'Inicia sesión para restaurar')
  const staged:string[]=[]
  const photos=[]
  let committed=false
  try{
    for(const photo of manifest.photos){
      const id=crypto.randomUUID()
      const jpeg=(suffix:string)=>new Blob([files['photos/'+photo.id+suffix] as BlobPart],{type:'image/jpeg'})
      staged.push(...await uploadPhotoFiles(current.user.id,id,jpeg('.jpg'),jpeg('-thumb.jpg')))
      photos.push({id,date:photo.date,category:photo.category})
    }
    const result=await rpc('forge_restore',{p_records:manifest.records,p_photos:photos,p_replace:true})
    committed=true
    const obsolete=result.previousPhotos.flatMap(id=>photoPaths(current.user.id,id))
    for(let i=0;i<obsolete.length;i+=100)await supabase.storage.from(photoBucket).remove(obsolete.slice(i,i+100))
    return result
  }catch(error){
    // If a remote commit succeeded but the response was lost, check metadata before deleting staged files.
    if(!committed&&staged.length){
      const stored=await supabase.from('forge_photos').select('id').in('id',photos.map(p=>p.id))
      if(!stored.error){
        const kept=new Set(stored.data.flatMap(p=>photoPaths(current.user.id,p.id)))
        const orphaned=staged.filter(path=>!kept.has(path))
        for(let i=0;i<orphaned.length;i+=100)await supabase.storage.from(photoBucket).remove(orphaned.slice(i,i+100))
      }
    }
    throw error
  }
}
