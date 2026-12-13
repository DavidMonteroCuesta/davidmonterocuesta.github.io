import {Activity,Award,ChartNoAxesCombined,Medal,Swords,Trophy,Users,Zap} from 'lucide-react'
import type {LucideIcon} from 'lucide-react'

export type SectionLink={path:string;label:string;icon:LucideIcon;description?:string;group?:string}
export const rankViews=[
 {value:'personal',label:'Rangos',icon:Trophy},
 {value:'board',label:'Clasificación Olympus',icon:Medal},
 {value:'compare',label:'Comparar rangos',icon:ChartNoAxesCombined},
 {value:'history',label:'Historial de ascensos',icon:Activity},
 {value:'titles',label:'Títulos de Olympus',icon:Award},
 {value:'badges',label:'Insignias de Olympus',icon:Medal},
] as const
export type RankView=(typeof rankViews)[number]['value']
export function rankView(search:string):RankView{
 const name=new URLSearchParams(search).get('vista')
 return rankViews.find(({value})=>value===name)?.value??'personal'
}
export function rankPath(view:RankView,muscle?:string){
 const params=new URLSearchParams()
 if(view!=='personal')params.set('vista',view)
 if(muscle)params.set('musculo',muscle)
 return 'ranking/rangos'+(params.size?'?'+params:'')
}
const communityLinks:SectionLink[]=[
 {path:'ranking/clasificacion',label:'Clasificación',icon:Medal},
 {path:'ranking/comparar',label:'Comparar',icon:ChartNoAxesCombined},
 {path:'ranking/amigos',label:'Amigos',icon:Users},
 {path:'ranking/grupos',label:'Grupos',icon:Users},
 {path:'ranking/actividad',label:'Actividad',icon:Activity},
]
export function competitionLinks(cloud:boolean):SectionLink[]{
 const links=cloud?rankViews.map(view=>({path:rankPath(view.value),label:view.label,icon:view.icon,group:'Road to Olympus'})):[]
 return [...links,
  ...(cloud?[{path:'duelos',label:'Duelos',icon:Swords,group:'Comunidad'},{path:'misiones',label:'Misiones',icon:Zap,group:'Comunidad'}]:[]),
  ...communityLinks.map(link=>cloud?{...link,group:'Comunidad'}:link)]
}
export function competitionView(id:string|undefined,cloud:boolean){
 if(cloud&&id==='rangos')return id
 const direct=communityLinks.find(link=>link.path==='ranking/'+id)
 return direct?id:cloud?'rangos':'clasificacion'
}
