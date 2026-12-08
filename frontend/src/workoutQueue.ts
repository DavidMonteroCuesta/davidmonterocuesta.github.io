import {Data,uuid} from './core'

export type WorkoutOperation={id:string,data:Data,revision:number}
const database='forge-workouts-v2'
let databasePromise:Promise<IDBDatabase>
function openDatabase(){
 if(!databasePromise)databasePromise=new Promise((resolve,reject)=>{
   const request=indexedDB.open(database,1)
   request.onupgradeneeded=()=>request.result.createObjectStore('pending')
   request.onsuccess=()=>resolve(request.result)
   request.onerror=()=>reject(request.error)
 }).catch(error=>{databasePromise=undefined;throw error}) as Promise<IDBDatabase>
 return databasePromise
}
function storageKey(user:string|number,workout:string){return user+':'+workout}
export async function readOperation(user:string|number,workout:string):Promise<WorkoutOperation|undefined>{
 const db=await openDatabase()
 return new Promise((resolve,reject)=>{
   const request=db.transaction('pending','readonly').objectStore('pending').get(storageKey(user,workout))
   request.onsuccess=()=>resolve(request.result)
   request.onerror=()=>reject(request.error)
 })
}
export async function writeOperation(user:string|number,workout:string,operation:WorkoutOperation|null){
 const db=await openDatabase()
 return new Promise<void>((resolve,reject)=>{
   const transaction=db.transaction('pending','readwrite')
   const store=transaction.objectStore('pending')
   if(operation)store.put(operation,storageKey(user,workout))
   else store.delete(storageKey(user,workout))
   transaction.oncomplete=()=>{
     window.dispatchEvent(new CustomEvent('forge:local-workout',{detail:{user,workout}}))
     resolve()
   }
   transaction.onabort=transaction.onerror=()=>reject(transaction.error)
 })
}
export async function loadOperation(user:string|number,username:string,workout:string){
 const operation=await readOperation(user,workout)
 if(operation||typeof user==='string')return operation
 const legacyKey='forge-pending-workout-'+workout
 const legacy=JSON.parse(localStorage.getItem(legacyKey)||'null')
 if(legacy?.owner!==username)return undefined
 const entry={id:uuid(),data:legacy.data,revision:legacy.revision}
 await writeOperation(user,workout,entry)
 localStorage.removeItem(legacyKey)
 return entry
}

export async function pendingNewWorkouts(user:string|number){
 const db=await openDatabase()
 return new Promise<{id:string;data:Data;revision:number}[]>((resolve,reject)=>{
  const rows:{id:string;data:Data;revision:number}[]=[]
  const prefix=String(user)+':'
  const range=IDBKeyRange.bound(prefix,prefix+'\uffff')
  const request=db.transaction('pending','readonly').objectStore('pending').openCursor(range)
  request.onsuccess=()=>{
   const cursor=request.result
   if(!cursor){resolve(rows);return}
   const value=cursor.value as WorkoutOperation
   if(value.revision===0)rows.push({id:String(cursor.key).slice(prefix.length),data:value.data,revision:0})
   cursor.continue()
  }
  request.onerror=()=>reject(request.error)
 })
}
