import {shift,type Data,type Row} from '../core'
import {dropsOf,isDrop} from '../ascension/series'
export type ProgramSlot={id:string;day:number;routine:string|null;date?:string}
export type ProgramWeek={slots:ProgramSlot[];kg?:number;scale?:number;sets?:number;reps?:number;rest?:number;deload?:boolean}
export type ScheduledSlot=ProgramSlot&{date:string;original:string;program:Row;week:ProgramWeek;index:number;session?:Row}
export function programSchedule(programs:Row[],workouts:Row[]=[]):ScheduledSlot[]{
  const finished=new Map(workouts.filter(row=>row.data.ended&&row.data.program?.slot).map(row=>[row.data.program.id+':'+row.data.program.slot,row]))
  return programs.flatMap(program=>program.data.start?(program.data.weeks as ProgramWeek[]).flatMap((week,index)=>
    week.slots.map(slot=>{
      const original=shift(program.data.start,index*7+slot.day)
      return {...slot,original,date:slot.date||original,program,week,index,session:finished.get(program.id+':'+slot.id)}
    })):[]).sort((a,b)=>a.date.localeCompare(b.date))
}
export function applyProgression(entry:Data,week?:ProgramWeek):Data{
  if(!week)return entry
  const factor=(week.scale??100)/100
  const weight=(kg?:number)=>kg==null?undefined:Math.max(0,Math.round((kg*factor+(week.kg??0))*100)/100)
  const next:Data={...entry,sets:week.sets??entry.sets,reps:week.reps??entry.reps,rest:week.rest??entry.rest,weight:weight(entry.weight)}
  if(isDrop(entry.type)&&Array.isArray(entry.drops))next.drops=dropsOf(entry).map(stage=>({...stage,weight:weight(stage.weight),
    rightWeight:weight(stage.rightWeight)}))
  return next
}
export function programLink(item:ScheduledSlot){
  return 'entrenar?'+new URLSearchParams({rutina:item.routine,programa:item.program.id,dia:item.id})
}
export function programSnapshot(item?:ScheduledSlot){
  if(!item)return undefined
  return {id:item.program.id,slot:item.id,name:item.program.data.name,date:item.date,week:item.index+1,
    rule:{kg:item.week.kg,scale:item.week.scale,sets:item.week.sets,reps:item.week.reps,rest:item.week.rest,deload:item.week.deload}}
}
