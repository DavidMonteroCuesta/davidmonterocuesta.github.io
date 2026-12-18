import {Data,fold} from './core'

// Foco del día de entrenamiento: icono del sprite deportivo según el grupo muscular con más series directas.
// Solo presentación: usa los datos que ya calcula analytics (s.muscles) y, si faltan, el nombre de la sesión.
const family:Record<string,string>={Pierna:'Pierna',Pecho:'Pecho',Espalda:'Espalda',Hombros:'Hombros',Trapecios:'Hombros',Bíceps:'Brazos',Tríceps:'Brazos',Antebrazos:'Brazos',Abdominales:'Abdomen'}
const icons:Record<string,string>={Pierna:'squat',Pecho:'bench',Espalda:'pullup',Hombros:'raise',Brazos:'curl',Abdomen:'crunch',Cardio:'run',Mixto:'lift'}
const keywords:[string,string][]=[['pierna','Pierna'],['cuadr','Pierna'],['gluteo','Pierna'],['pecho','Pecho'],['espalda','Espalda'],['hombro','Hombros'],['brazo','Brazos'],['biceps','Brazos'],['triceps','Brazos'],['abdom','Abdomen'],['core','Abdomen'],['cardio','Cardio']]

export type DayFocus={label:string,icon:string}
export function dayFocus(list:Data[]):DayFocus{
  const totals:Record<string,number>={}
  for(const session of list)for(const [group,value] of Object.entries(session.muscles||{})){
    const key=family[group]
    if(key)totals[key]=(totals[key]||0)+Number(value||0)
  }
  const sum=Object.values(totals).reduce((a,b)=>a+b,0)
  const top=Object.entries(totals).sort((a,b)=>b[1]-a[1])[0]
  if(top&&sum&&top[1]/sum>=.45)return {label:top[0],icon:icons[top[0]]}
  if(!sum){
    const names=fold(list.map(s=>s.name||'').join(' '))
    const hit=keywords.find(([word])=>names.includes(word))
    if(hit)return {label:hit[1],icon:icons[hit[1]]}
    if(list.some(s=>s.cardio||s.distance))return {label:'Cardio',icon:icons.Cardio}
    return {label:'Entreno',icon:icons.Mixto}
  }
  return {label:'Mixto',icon:icons.Mixto}
}
export function DayIcon({focus,size=16}:{focus:DayFocus,size?:number}){
  return <svg className="day-focus" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true"><use href={'/forge-sports.svg#'+focus.icon}/></svg>
}
