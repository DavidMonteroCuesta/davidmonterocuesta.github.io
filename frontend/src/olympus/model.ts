export const ranks = [
  ['basura','Basura','La gravedad es tu mayor enemigo','#9da39a'],
  ['croqueta','Croqueta','Más rebozado que musculado','#d89951'],
  ['dedeador','Dedeador Profesional','Una fuerza de agarre sospechosa','#e568a1'],
  ['hierro','Hierro','Comienza la verdadera forja','#8c9ca9'],
  ['bronce','Bronce','Construyendo los cimientos','#c77c52'],
  ['plata','Plata','Empiezas a imponer respeto','#c2d3e2'],
  ['oro','Oro','Un rival digno','#d8a52e'],
  ['platino','Platino','La disciplina se convierte en fuerza','#27bea7'],
  ['diamante','Diamante','Forjado bajo presión','#40aafa'],
  ['gorila','Gorila','La evolución ha dado marcha atrás','#f28f40'],
  ['titan','Titán','Una fuerza fuera de lo común','#9c75f4'],
  ['olimpo','Olimpo','Entre los dioses del hierro','#e9bb46'],
] as const

export function rankInfo(rank?:number|null){
  if(!rank) return {id:'unranked',tier:'unranked',label:'Sin clasificar',hint:'Registra marcas válidas en días diferentes.',color:'#a1b0bf',floor:0,next:null}
  const index=Math.min(rank,34)-1
  const tier=Math.floor(index/3)
  const division=index%3
  const [key,name,hint,color]=ranks[tier]
  const end=rank>=34
  return {id:'rank-'+key+'-'+(end?0:division+1),tier:key,label:name+(end?'':' '+['I','II','III'][division]),
    hint,color,floor:tier*80+division*27,next:end?null:tier*80+[27,54,80][division]}
}
export const rarities={
  common:['Común','#aebbc9'],uncommon:['Poco común','#72d99c'],rare:['Raro','#79bafa'],epic:['Épico','#c5a1ff'],
  legendary:['Legendario','#ffd577'],mythic:['Mítico','#ff8585'],secret:['Secreto','#b0ecee'],
} as const
export const rankedMuscles=['Pecho','Espalda','Bíceps','Tríceps','Hombros','Pierna','Antebrazos','Trapecios','Abdominales','Cardio']
export type Mark={model?:string;kg?:number;reps?:number;rightKg?:number;rightReps?:number;seconds?:number;distance?:number;description?:string;equipment?:string;machine?:string}
export type Score={scope:string;subject:string;mode:string;points:number;official:boolean;rank:number;coverage:number;needed:number;gain?:number;family?:string;muscle?:string;subgroup?:string;record?:Mark;day?:string}
export type Title={id:string;title:string;rarity:keyof typeof rarities;condition?:string;target?:number;progress?:number;earned?:string;equipped?:boolean;seen?:boolean}
export type Promotion={id:number;workout:string;scope:string;subject:string;mode:string;before_rank?:number;after_rank:number;before_points?:number;after_points:number;captured:string;season?:string;version:number;data:{best?:Mark;titles?:Title[]}}
export type Rule={exercise:string;family:string;subgroup?:string;model:string;equipment:string;reference:number;relative_reference?:number;calibration:string}
export type Athlete={id:number;display:string;avatar?:string;olympusTitle?:Title}
export type RankHome={version:number;id:string;identity:Athlete;relative:boolean;scores:Score[];rules:Rule[];families:{id:string;label:string;muscle:string;weight:number}[];
  seasons:{id:string;name:string;starts:string;ends:string;version:number}[];rewards:{season:string;rank:number;points:number;earned:string}[];
  titles:Title[];events:Promotion[]}
export type BoardEntry=Athlete&Score&{own:boolean;position:number;positionChange?:number;strongest?:{muscle:string;points:number};history:{date:string;points:number}[];ascents:{before?:number;after:number;day:string}[]}

export const markLabel=(mark?:Mark)=>{
  if(!mark)return ''
  if(mark.description)return mark.description
  const show=(value:number)=>value.toLocaleString('es-ES',{maximumFractionDigits:2})
  if(mark.model==='cardio_duration')return mark.seconds!=null?show(mark.seconds/60)+' min':'Marca de cardio'
  if(mark.model==='cardio')return mark.distance!=null&&mark.seconds!=null?show(mark.distance)+' km · '+show(mark.seconds/60)+' min':'Marca de cardio'
  if(mark.model==='isometric')return mark.seconds!=null?show(mark.seconds)+' s'+(mark.kg?' · '+show(mark.kg)+' kg':''):'Marca isométrica'
  if(mark.reps!=null){
    const value=mark.kg==null||mark.model==='body'?show(mark.reps)+' reps':
      show(mark.kg)+' kg × '+show(mark.reps)+(mark.model==='assisted'?' con asistencia':'')
    return value+(mark.rightKg!=null&&mark.rightReps!=null?' / '+show(mark.rightKg)+' kg × '+show(mark.rightReps):'')+
      (mark.equipment==='Mancuernas'&&mark.model==='external'?' por mancuerna':'')
  }
  return 'Marca válida'
}
