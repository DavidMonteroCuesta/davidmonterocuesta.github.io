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
   transaction.oncomplete=()=>resolve()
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
