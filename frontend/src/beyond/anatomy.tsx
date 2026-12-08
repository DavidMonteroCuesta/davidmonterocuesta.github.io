import {memo,useState} from 'react'
import CustomSelect from '../components/CustomSelect'
import {Field,groups,type Data,num} from '../core'

export const anatomyRegions={
 'upper-chest':['Pecho superior','Pecho'],'mid-chest':['Pecho medio','Pecho'],'lower-chest':['Pecho inferior','Pecho'],
 'front-delt':['Deltoides anterior','Hombros'],'side-delt':['Deltoides lateral','Hombros'],'biceps':['Bíceps','Bíceps'],
 'forearms':['Antebrazos','Antebrazos'],'abs':['Abdominales','Abdominales'],'obliques':['Oblicuos','Abdominales'],
 'traps':['Trapecios','Trapecios'],'lats':['Dorsales','Espalda'],'mid-back':['Espalda media','Espalda'],'lumbar':['Zona lumbar','Espalda'],
 'rear-delt':['Deltoides posterior','Hombros'],'triceps':['Tríceps','Tríceps'],'glutes':['Glúteos','Pierna'],
 'quads':['Cuádriceps','Pierna'],'hamstrings':['Isquiotibiales','Pierna'],'adductors':['Aductores','Pierna'],'calves':['Gemelos','Pierna'],
} as const
export type Region=keyof typeof anatomyRegions
type Shape=[Region,string,boolean?]
const front:Shape[]=[
 ['front-delt','M70 80Q49 80 46 112L63 121Q73 114 78 90Z',true],
 ['side-delt','M47 98Q38 110 39 132L52 128L57 118Z',true],
 ['upper-chest','M78 83Q90 79 107 88L107 103Q92 96 66 109Z',true],
 ['mid-chest','M67 112Q94 100 107 106L107 120Q84 127 72 123Z',true],
 ['lower-chest','M72 126Q85 131 107 123L107 130Q89 140 76 136Z',true],
 ['biceps','M47 125Q39 141 36 160L44 174Q56 162 62 128Q54 128 47 125Z',true],
 ['forearms','M38 169Q29 184 25 202L17 222L28 230 42 204 48 183Z',true],
 ['abs','M94 133Q110 140 126 133L128 146 125 153 126 161 123 172 120 186 110 203 100 186 97 172 94 161 95 153 92 146Z'],
 ['obliques','M75 138Q84 142 90 140L93 170 99 193 91 200Q81 187 72 170Z',true],
 ['quads','M72 199Q75 195 94 213L102 249 98 289 91 322 79 319Q66 274 65 238Z',true],
 ['adductors','M99 220L108 230 103 277 99 296 101 251Z',true],
 ['calves','M78 329L91 331Q93 354 85 380L80 433 71 431 69 387 70 353Z',true],
]
const back:Shape[]=[
 ['traps','M99 66L110 70 121 66 133 84 127 107 110 137 93 107 87 84Z'],
 ['rear-delt','M85 81Q66 76 49 93L43 113 58 122 73 107 82 90Z',true],
 ['mid-back','M85 87L96 109 107 133 105 145 86 136 73 119Z',true],
 ['lats','M72 115Q83 136 103 148L100 161 84 185 72 161Z',true],
 ['lumbar','M106 149L110 142 114 149 124 184 119 199 110 193 101 199 96 184Z'],
 ['triceps','M46 118L60 126 57 146 47 172 37 170Q37 140 46 118Z',true],
 ['forearms','M38 175Q26 192 22 209L17 225 28 231 42 207 48 184Z',true],
 ['glutes','M71 188Q86 178 98 198L108 206 106 233Q92 250 70 230Z',true],
 ['hamstrings','M69 238Q90 251 103 240L100 281 90 320 78 320Q72 300 67 276Z',true],
 ['adductors','M101 244L108 237 105 271 100 290Z',true],
 ['calves','M79 328L90 328Q95 351 88 372L82 389 79 434 71 433 71 393 67 371Q66 349 79 328Z',true],
]
export const regionTitle=(id:Region)=>anatomyRegions[id]?.[0]
export const AnatomicalFigure=memo(function AnatomicalFigure({side,selected,onPick,colors,zoom=false}:{side:'front'|'back';selected?:Region;onPick:(id:Region)=>void;colors:Record<string,string>;zoom?:boolean}){
 return <svg viewBox={zoom?'18 60 184 350':'0 0 220 474'} className="beyond-anatomy" role="group" aria-label={side==='front'?'Anatomía frontal':'Anatomía posterior'}>
  <use href="/beyond-anatomy.svg#figure" aria-hidden="true"/>
  {(side==='front'?front:back).flatMap(([id,shape,mirror])=>[false,...(mirror?[true]:[])].map((flipped,index)=>
   <path key={id+index} data-region={id} transform={flipped?'translate(220 0) scale(-1 1)':undefined}
    d={shape} fill={colors[id]||'var(--line)'} role="button" aria-label={regionTitle(id)+(mirror?(flipped?' derecho':' izquierdo'):'')}
    aria-pressed={selected===id} tabIndex={flipped?-1:0} onClick={()=>onPick(id)} onKeyDown={event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();onPick(id)}}}/>))}
  {side==='front'&&<path d="M94 153h32m-30 10h28m-25 12h22m-11-39v58" stroke="var(--raised)" strokeWidth="2" fill="none" pointerEvents="none"/>}
 </svg>
})
export function FigurePicker({selected,onPick,colors}:{selected?:Region;onPick:(id:Region)=>void;colors:Record<string,string>}){
 const [side,setSide]=useState<'front'|'back'>('front')
 const [zoom,setZoom]=useState(false)
 const select=(value:Region)=>{onPick(value);if(!(side==='front'?front:back).some(([id])=>id===value))setSide(side==='front'?'back':'front')}
 return <div className="beyond-figure">
   <div className="actions"><button type="button" className="button secondary" aria-pressed={side==='front'} onClick={()=>setSide('front')}>Frontal</button>
    <button type="button" className="button secondary" aria-pressed={side==='back'} onClick={()=>setSide('back')}>Posterior</button>
    <button type="button" className="button secondary" aria-pressed={zoom} onClick={()=>setZoom(!zoom)}>{zoom?'Cuerpo entero':'Acercar'}</button></div>
   <AnatomicalFigure {...{side,selected,onPick,colors,zoom}}/>
   <Field label="Seleccionar región"><CustomSelect value={selected||''} onValueChange={value=>select(value as Region)}
    options={[{value:'',label:'Elige una región',disabled:true},...Object.keys(anatomyRegions).map((id:Region)=>({value:id,label:regionTitle(id)}))]}/></Field>
 </div>
}
export function muscleStats(sessions:Data[],start:string,end:string,priorStart:string,priorEnd:string){
 return Object.fromEntries(groups.map(group=>{
   const hits=sessions.filter(session=>(session.muscles?.[group]||0)>0)
   const range=hits.filter(session=>session.date>=start&&session.date<=end)
   const series=range.reduce((total,row)=>total+row.muscles[group],0)
   const prior=hits.filter(session=>session.date>=priorStart&&session.date<=priorEnd).reduce((total,row)=>total+row.muscles[group],0)
   return [group,{series,frequency:range.length,last:hits.filter(row=>row.date<=end).at(-1)?.date,change:prior?(series/prior-1)*100:null,trend:prior?num((series/prior-1)*100,1)+' %':'Sin periodo comparable'}]
 }))
}
