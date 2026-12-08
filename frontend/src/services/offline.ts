let pending:Promise<IDBDatabase>
function database(){
 if(!pending)pending=new Promise((resolve,reject)=>{
  const request=indexedDB.open('forge-offline-v3',1)
  request.onupgradeneeded=()=>request.result.createObjectStore('snapshots')
  request.onsuccess=()=>resolve(request.result)
  request.onerror=()=>reject(request.error)
 }).catch(error=>{pending=undefined;throw error}) as Promise<IDBDatabase>
 return pending
}
export async function readCache<T>(key:string):Promise<T|undefined>{
 try{
  const db=await database()
  return await new Promise((resolve,reject)=>{
   const request=db.transaction('snapshots','readonly').objectStore('snapshots').get(key)
   request.onsuccess=()=>resolve(request.result)
   request.onerror=()=>reject(request.error)
  })
 }catch{return undefined}
}
export async function updateCache(key:string,value?:unknown){
 try{
  const db=await database()
  await new Promise<void>((resolve,reject)=>{
   const transaction=db.transaction('snapshots','readwrite')
   const snapshots=transaction.objectStore('snapshots')
   if(value===undefined)snapshots.delete(key)
   else snapshots.put(value,key)
   transaction.oncomplete=()=>resolve()
   transaction.onabort=transaction.onerror=()=>reject(transaction.error)
  })
 }catch{/* Storage is optional when the browser quota has been exhausted. */}
}

export async function changeCache<T>(key:string,change:(old:T)=>T){
 try{
  const db=await database()
  await new Promise<void>((resolve,reject)=>{
   const transaction=db.transaction('snapshots','readwrite')
   const snapshots=transaction.objectStore('snapshots')
   const read=snapshots.get(key)
   read.onsuccess=()=>{if(read.result!=null)snapshots.put(change(read.result),key)}
   transaction.oncomplete=()=>resolve()
   transaction.onabort=transaction.onerror=()=>reject(transaction.error)
  })
 }catch{/* An unavailable cache leaves the authoritative result usable. */}
}
