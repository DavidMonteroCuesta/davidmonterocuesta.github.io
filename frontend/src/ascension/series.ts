type Document=Record<string,any>
export const seriesTypes=['Normal','Calentamiento','Aproximación','Al fallo','Drop set','Descendente','Back-off','Duración','Personalizada']
export const maxDrops=12
export const isPreparation=(type?:string)=>type==='Calentamiento'||type==='Aproximación'
export const isDrop=(type?:string)=>type==='Drop set'||type==='Descendente'
const timedModes=['cardio','duration','loaded_duration']
const loadedModes=['total','dumbbell','unilateral','smith','weighted']
export const acceptsDrops=(mode?:string)=>loadedModes.includes(mode)
export const acceptsRir=(mode:string,type?:string)=>!timedModes.includes(mode)&&!isPreparation(type)&&type!=='Duración'
export const atFailure=(set:Document)=>set.type==='Al fallo'||set.toFailure===true

function numeric(value:unknown,max=1_000_000,integer=false):number|undefined{
 return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=max&&(!integer||Number.isInteger(value))?value:undefined
}

export function dropsOf(set:Document):Document[]{
 return Array.isArray(set.drops)?set.drops.slice(0,maxDrops).filter(drop=>drop&&typeof drop==='object'&&!Array.isArray(drop)):[]
}
export const discardsDrops=(set:Document,next:string)=>isDrop(set.type)&&!isDrop(next)&&Array.isArray(set.drops)&&set.drops.length>0

/** Apply new training rules only at the edit or copy boundary. */
export function patchSeries(set:Document,patch:Document,mode:string){
 const next={...set,...patch}
 if(Object.hasOwn(patch,'type')&&isDrop(set.type)&&!isDrop(next.type))delete next.drops
 if(!['type','toFailure','rir'].some(field=>Object.hasOwn(patch,field)))return next
 if(set.type==='Al fallo'&&next.type!=='Al fallo'&&Object.hasOwn(patch,'type'))delete next.toFailure
 if(!acceptsRir(mode,next.type)){
  delete next.rir
  delete next.toFailure
 }else if(atFailure(next)){
  next.rir=0
 }else{
  if(atFailure(set)&&(Object.hasOwn(patch,'type')||Object.hasOwn(patch,'toFailure'))&&!Object.hasOwn(patch,'rir'))delete next.rir
  if(numeric(next.rir,100,true)===undefined)delete next.rir
 }
 return next
}

export function copySeries(set:Document,mode:string,id:()=>string){
 const next=patchSeries(set,{type:set.type||'Normal'},mode)
 if(isDrop(next.type)&&acceptsDrops(mode)){
  next.drops=dropsOf(next).map(drop=>({...patchSeries(drop,{rir:drop.rir},mode),id:id(),done:false}))
 }
 return {...next,id:id(),done:false}
}

export function estimatedMax(load:number,reps:number,formula?:string){
 if(load<=0||reps<1||reps>10||!Number.isInteger(reps))return undefined
 return reps===1?load:load*(formula==='Brzycki'?36/(37-reps):1+reps/30)
}

export const metrics={
 load:'Carga máxima',
 average:'Carga media de trabajo',
 volume:'Volumen total',
 effectiveVolume:'Volumen efectivo',
 rm:'1RM estimado',
 reps:'Repeticiones completadas',
 effective:'Series efectivas',
} as const
export type Metric=keyof typeof metrics
export type Effort={
 completed:number;effective:number;warmup:number;approach:number;failure:number;drop:number;
 volume:number|null;effectiveVolume:number|null;load:number|null;rm:number|null;reps:number|null;
 workLoadSum:number;workLoadCount:number
}
function effort():Effort{
 return {completed:0,effective:0,warmup:0,approach:0,failure:0,drop:0,volume:null,effectiveVolume:null,load:null,rm:null,reps:null,workLoadSum:0,workLoadCount:0}
}
const add=(sum:number|null,value:number)=>sum==null?value:sum+value
const best=(max:number|null,value:number)=>max==null?value:Math.max(max,value)

export function accumulateSet(out:Effort,set:Document,exercise:Document,formula?:string){
 if(set.done!==true)return
 const {mode}=exercise
 const work=!isPreparation(set.type)
 const drop=isDrop(set.type)
 const right=mode==='unilateral'&&set.side==='Ambos'
 const segments=[set,...(drop&&acceptsDrops(mode)?dropsOf(set).filter(stage=>stage.done===true):[])]
 out.completed++
 if(work)out.effective++
 if(set.type==='Calentamiento')out.warmup++
 if(set.type==='Aproximación')out.approach++
 if(work&&acceptsRir(mode,set.type)&&segments.some(atFailure))out.failure++
 if(drop)out.drop++
 for(const segment of segments){
  const reps=timedModes.includes(mode)?undefined:numeric(segment.reps,100_000,true)
  const kg=numeric(segment.weight)
  const sideReps=right?(numeric(segment.rightReps,100_000,true)??reps):undefined
  const sideKg=right?(numeric(segment.rightWeight)??kg):undefined
  const smithBase=mode==='smith'&&exercise.smith==='discs'?numeric(exercise.barWeight)??0:0
  if(reps!=null||sideReps!=null)out.reps=add(out.reps,(reps??0)+(sideReps??0))
  if(!loadedModes.includes(mode)&&mode!=='loaded_duration')continue
  if(kg!=null&&reps!=null||sideKg!=null&&sideReps!=null){
   const volume=(kg!=null&&reps!=null?(kg+smithBase)*reps*(mode==='dumbbell'?2:1):0)
     +(sideKg!=null&&sideReps!=null?sideKg*sideReps:0)
   out.volume=add(out.volume,volume)
   if(work)out.effectiveVolume=add(out.effectiveVolume,volume)
  }
  if(!work)continue
  for(const sample of [kg==null?undefined:kg+smithBase,sideKg]){
   if(sample==null)continue
   out.load=best(out.load,sample)
   out.workLoadSum+=sample
   out.workLoadCount++
  }
  if(kg!=null&&reps!=null&&['total','dumbbell','smith'].includes(mode)){
   const rm=estimatedMax(kg+smithBase,reps,formula)
   if(rm!=null)out.rm=best(out.rm,rm)
  }
 }
}

export function summarizeSeries(entries:Document[],formula?:string){
 const out=effort()
 for(const entry of entries)for(const set of entry.sets??[])accumulateSet(out,set,entry.exercise,formula)
 return out
}

export function metricValue(stats:Effort,metric:Metric):number|null{
 if(metric==='average')return stats.workLoadCount?stats.workLoadSum/stats.workLoadCount:null
 return stats[metric]
}

export const madridDate=new Intl.DateTimeFormat('sv-SE',{
 timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',
})
export type MuscleLine={key:string;exercise:string;group:string;name:string;convention:string;days:Map<string,{stats:Effort;workouts:Set<string>}>}
const conventions:Record<string,string>={dumbbell:'por mancuerna',unilateral:'por lado',smith:'Smith',weighted:'lastre',assisted:'asistido',body:'peso corporal'}
export function buildMuscleHistory(workouts:{id:string;data:Document}[],catalog:Document[],formula?:string){
 const exercises=new Map(catalog.map(exercise=>[exercise.id,exercise]))
 const lines=new Map<string,MuscleLine>()
 for(const {id,data} of workouts){
  if(!data.ended)continue
  const started=new Date(data.started)
  if(!Number.isFinite(started.getTime()))continue
  const date=madridDate.format(started)
  for(const entry of data.exercises??[]){
   const ex=entry.exercise
   if(!ex?.id)continue
   const complete=(entry.sets??[]).filter(set=>set.done===true)
   if(!complete.length)continue
   const item=exercises.get(ex.id)
   const group=item?.group||ex.group
   if(!group)continue
   const key=JSON.stringify([ex.id,ex.mode,ex.equipment,ex.smith,ex.barWeight,ex.sharedEquipment])
   let line=lines.get(key)
   if(!line){
    line={key,exercise:ex.id,group,name:item?.name||ex.name,
     convention:[conventions[ex.mode],ex.sharedEquipment||ex.equipment].filter(Boolean).join(' · '),days:new Map()}
    lines.set(key,line)
   }
   const day=line.days.get(date)??{stats:effort(),workouts:new Set<string>()}
   for(const set of complete)accumulateSet(day.stats,set,ex,formula)
   day.workouts.add(id)
   line.days.set(date,day)
  }
 }
 return [...lines.values()]
}

export function metricHistory(line:MuscleLine,metric:Metric,from:string,to:string,percent:boolean){
 const values=[...line.days].filter(([date])=>date>=from&&date<=to)
  .sort(([a],[b])=>a.localeCompare(b))
  .flatMap(([date,{stats,workouts}])=>{
   const recorded=metricValue(stats,metric)
   return recorded==null?[]:[{date,recorded,workouts:[...workouts]}]
  })
 const baseline=values.find(point=>point.recorded>0)
 const last=values.at(-1)?.recorded
 const relative=(value:number)=>baseline?(value-baseline.recorded)/baseline.recorded*100:null
 return {points:values.map(point=>({...point,value:percent?(baseline&&point.date>=baseline.date?relative(point.recorded):null):point.recorded})),
  last,change:last==null?null:relative(last),hasBaseline:Boolean(baseline)}
}
