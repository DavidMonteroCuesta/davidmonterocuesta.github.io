// Geometría del mapa muscular por grupos. Sistema de coordenadas del cuerpo: 150 x 290, eje central en x = 75.
// Las formas se dibujan solo para el lado izquierdo y se reflejan; "smooth" las convierte en curvas suaves.
export type View='front'|'back'
export type Muscle={
  id:string
  name:string          // nombre anatómico que se muestra
  group:string         // grupo competitivo (Pierna, Pecho, Bíceps…): de él salen rango y series
  focus:string         // enfoque (selector) al que pertenece
  view:View
  paths:string[]       // polígonos del lado izquierdo
  sub?:string          // subgrupo del catálogo (Cuádriceps, Deltoides lateral…), si existe
  note:string
}
export type Focus={id:string,label:string,icon:string,views:View[],both:boolean,description:string}  // both: la figura se enfoca con los dos lados (pecho, espalda, abdomen)

export const bodyOutline="M66 34 62 43 42 45 33 60 26 91 17 136 12 156 19 161 28 148 42 116 49 87 49 107 53 120 44 142 44 180 47 203 43 229 46 264 40 277 59 279 60 263 64 227 62 204 72 174 75 151 78 174 88 204 86 227 90 263 91 279 110 277 104 264 107 229 103 203 106 180 106 142 97 120 101 107 101 87 108 116 122 148 131 161 138 156 133 136 124 91 117 60 108 45 88 43 84 34Z"
export const neck="M68 30 82 30 83 44 67 44Z"

export const foci:Focus[]=[
  {id:'pierna',label:'Pierna',icon:'squat',description:'Cuádriceps, aductores y gemelo por delante; glúteos, femorales y gemelos por detrás.',views:['front','back'],both:false},
  {id:'pecho',label:'Pecho',icon:'bench',description:'Pectoral mayor, con la porción clavicular (superior) y la esternocostal.',views:['front'],both:true},
  {id:'espalda',label:'Espalda',icon:'pullup',description:'Trapecio, dorsal ancho, romboides, redondo mayor y zona lumbar.',views:['back'],both:true},
  {id:'hombros',label:'Hombros',icon:'raise',description:'Las tres cabezas del deltoides: anterior, lateral y posterior.',views:['front','back'],both:false},
  {id:'brazos',label:'Brazos',icon:'curl',description:'Bíceps y flexores por delante; tríceps y extensores por detrás.',views:['front','back'],both:false},
  {id:'abdomen',label:'Abdomen',icon:'crunch',description:'Recto abdominal por bloques y oblicuos.',views:['front'],both:true}
]

export const muscles:Muscle[]=[
  // ── Pierna, vista frontal ──
  {id:'recto-femoral',name:'Recto femoral',group:'Pierna',focus:'pierna',view:'front',sub:'Cuádriceps',paths:['M55 141 64 142 65 168 62 193 57 194 55 168Z'],note:'Flexiona la cadera y extiende la rodilla.'},
  {id:'vasto-lateral',name:'Vasto lateral',group:'Pierna',focus:'pierna',view:'front',sub:'Cuádriceps',paths:['M45 143 54 140 56 166 56 192 50 196 46 178 44 158Z'],note:'Es el mayor del cuádriceps y extiende la rodilla.'},
  {id:'vasto-medial',name:'Vasto medial',group:'Pierna',focus:'pierna',view:'front',sub:'Cuádriceps',paths:['M64 166 70 168 68 184 62 201 58 199 60 182Z'],note:'La “gota” sobre la rodilla; estabiliza la rótula.'},
  {id:'aductores',name:'Aductores',group:'Pierna',focus:'pierna',view:'front',sub:'Aductores y abductores',paths:['M66 146 74 152 72 172 68 168 65 156Z'],note:'Acercan el muslo a la línea media.'},
  {id:'abductores',name:'Abductores',group:'Pierna',focus:'pierna',view:'front',sub:'Aductores y abductores',paths:['M44 130 52 126 54 142 46 146Z'],note:'Separan el muslo y estabilizan la cadera.'},
  {id:'gemelo-lateral-f',name:'Gemelo lateral',group:'Pierna',focus:'pierna',view:'front',sub:'Gemelos',paths:['M43 212 48 211 47 238 44 240 42 226Z'],note:'Flexión plantar del tobillo.'},
  {id:'tibial',name:'Tibial anterior',group:'Pierna',focus:'pierna',view:'front',paths:['M49 210 58 210 58 232 54 258 48 258 46 236Z'],note:'Eleva la punta del pie.'},
  // ── Pierna, vista trasera ──
  {id:'gluteo-medio',name:'Glúteo medio',group:'Pierna',focus:'pierna',view:'back',sub:'Glúteos',paths:['M49 121 60 122 63 129 53 132 46 138 44 134Z'],note:'Abduce la cadera y estabiliza la pelvis.'},
  {id:'gluteo-mayor',name:'Glúteo mayor',group:'Pierna',focus:'pierna',view:'back',sub:'Glúteos',paths:['M53 127 75 129 75 146 68 157 55 153 50 140Z'],note:'Extiende la cadera; el músculo más potente del cuerpo.'},
  {id:'biceps-femoral',name:'Bíceps femoral',group:'Pierna',focus:'pierna',view:'back',sub:'Isquiotibiales',paths:['M48 156 58 155 58 190 55 203 49 199 46 178Z'],note:'Flexiona la rodilla y extiende la cadera.'},
  {id:'semitendinoso',name:'Semitendinoso y semimembranoso',group:'Pierna',focus:'pierna',view:'back',sub:'Isquiotibiales',paths:['M59 155 71 154 70 180 63 203 57 203 58 186Z'],note:'Flexores internos de la rodilla.'},
  {id:'gemelo-lateral',name:'Gemelo lateral',group:'Pierna',focus:'pierna',view:'back',sub:'Gemelos',paths:['M44 209 53 208 54 232 50 252 45 250 43 230Z'],note:'Flexión plantar del tobillo.'},
  {id:'gemelo-medial',name:'Gemelo medial',group:'Pierna',focus:'pierna',view:'back',sub:'Gemelos',paths:['M54 208 62 208 62 230 57 252 52 252 53 232Z'],note:'Flexión plantar; da la forma interna de la pantorrilla.'},
  {id:'soleo',name:'Sóleo',group:'Pierna',focus:'pierna',view:'back',sub:'Gemelos',paths:['M46 252 56 253 55 266 49 266Z'],note:'Flexión plantar con la rodilla flexionada.'},
  // ── Pecho ──
  {id:'pecho-clavicular',name:'Pectoral mayor (clavicular)',group:'Pecho',focus:'pecho',view:'front',paths:['M50 48 66 43 75 50 74 62 56 61 50 55Z'],note:'Porción superior: press inclinado y aperturas altas.'},
  {id:'pecho-esternal',name:'Pectoral mayor (esternal)',group:'Pecho',focus:'pecho',view:'front',paths:['M52 62 74 63 74 78 53 75 49 66Z'],note:'Porción media e inferior: press plano, declinado y fondos.'},
  // ── Espalda ──
  {id:'dorsal',name:'Dorsal ancho',group:'Espalda',focus:'espalda',view:'back',paths:['M47 82 56 80 66 92 66 114 59 119 51 104Z'],note:'Aduce y extiende el brazo: dominadas y remos.'},
  {id:'romboides',name:'Romboides',group:'Espalda',focus:'espalda',view:'back',paths:['M50 66 58 64 66 74 64 86 54 84Z'],note:'Junta las escápulas.'},
  {id:'redondo',name:'Redondo mayor',group:'Espalda',focus:'espalda',view:'back',paths:['M41 66 50 68 53 80 45 79 40 73Z'],note:'Ayuda al dorsal en la extensión del brazo.'},
  {id:'lumbar',name:'Erectores lumbares',group:'Espalda',focus:'espalda',view:'back',paths:['M62 106 75 106 75 127 61 127 60 114Z'],note:'Extienden y estabilizan la columna.'},
  {id:'trapecio',name:'Trapecio',group:'Trapecios',focus:'espalda',view:'back',paths:['M66 36 75 38 75 80 64 74 56 58 54 48 62 44Z'],note:'Eleva, retrae y deprime las escápulas.'},
  // ── Hombros ──
  {id:'deltoide-anterior',name:'Deltoides anterior',group:'Hombros',focus:'hombros',view:'front',sub:'Deltoides anterior',paths:['M44 45 58 43 52 62 46 69 36 65Z'],note:'Flexiona el hombro: press y elevaciones frontales.'},
  {id:'deltoide-lateral',name:'Deltoides lateral',group:'Hombros',focus:'hombros',view:'front',sub:'Deltoides lateral',paths:['M33 59 41 52 47 67 40 85 32 79Z'],note:'Abduce el hombro: elevaciones laterales.'},
  {id:'deltoide-lateral-b',name:'Deltoides lateral',group:'Hombros',focus:'hombros',view:'back',sub:'Deltoides lateral',paths:['M33 58 41 52 46 63 40 82 31 76Z'],note:'Abduce el hombro: elevaciones laterales.'},
  {id:'deltoide-posterior',name:'Deltoides posterior',group:'Hombros',focus:'hombros',view:'back',sub:'Deltoides posterior',paths:['M43 46 58 44 55 58 46 66 36 61Z'],note:'Extiende el hombro: pájaros y face pull.'},
  // ── Brazos ──
  {id:'biceps-largo',name:'Bíceps (cabeza larga)',group:'Bíceps',focus:'brazos',view:'front',paths:['M30 82 38 83 34 108 27 106Z'],note:'Flexiona el codo y supina el antebrazo.'},
  {id:'biceps-corto',name:'Bíceps (cabeza corta)',group:'Bíceps',focus:'brazos',view:'front',paths:['M37 84 44 85 39 108 34 108Z'],note:'Flexiona el codo; trabaja más con agarre ancho.'},
  {id:'antebrazo-flexor',name:'Flexores del antebrazo',group:'Antebrazos',focus:'brazos',view:'front',paths:['M26 110 36 112 27 143 19 141Z'],note:'Flexionan la muñeca y los dedos: agarre.'},
  {id:'triceps-lateral',name:'Tríceps (cabeza lateral)',group:'Tríceps',focus:'brazos',view:'back',paths:['M29 82 37 81 33 107 25 105Z'],note:'Extiende el codo.'},
  {id:'triceps-largo',name:'Tríceps (cabeza larga)',group:'Tríceps',focus:'brazos',view:'back',paths:['M37 80 45 80 39 108 33 107Z'],note:'Extiende el codo y el hombro: trabaja más por encima de la cabeza.'},
  {id:'antebrazo-extensor',name:'Extensores del antebrazo',group:'Antebrazos',focus:'brazos',view:'back',paths:['M25 110 36 112 26 143 18 139Z'],note:'Extienden la muñeca y los dedos.'},
  // ── Abdomen ──
  {id:'oblicuo',name:'Oblicuos',group:'Abdominales',focus:'abdomen',view:'front',paths:['M50 78 62 80 63 112 56 118 51 104Z'],note:'Rotan e inclinan el tronco.'},
  {id:'recto-superior',name:'Recto abdominal superior',group:'Abdominales',focus:'abdomen',view:'front',paths:['M65 80 74 80 74 91 65 91Z','M65 93 74 93 74 104 65 105Z'],note:'Flexiona el tronco: crunch y elevaciones de tronco.'},
  {id:'recto-inferior',name:'Recto abdominal inferior',group:'Abdominales',focus:'abdomen',view:'front',paths:['M66 106 74 106 74 118 67 116Z'],note:'Eleva la pelvis: elevaciones de piernas.'}
]


// Encuadre automático: caja del grupo + margen, para que ningún músculo quede cortado y el borde se desvanezca (máscara CSS).
export function frame(f:Focus,_view?:View):[number,number,number,number]{
  let minX=150,maxX=0,minY=290,maxY=0
  for(const m of muscles)if(m.focus===f.id)for(const d of m.paths){   // frente y espalda comparten caja: las dos figuras quedan alineadas
    const n=(d.match(/-?\d+(?:\.\d+)?/g)||[]).map(Number)
    for(let i=0;i+1<n.length;i+=2){
      for(const x of f.both?[n[i],150-n[i]]:[n[i]]){minX=Math.min(minX,x);maxX=Math.max(maxX,x)}
      minY=Math.min(minY,n[i+1]);maxY=Math.max(maxY,n[i+1])
    }
  }
  let w=maxX-minX,h=maxY-minY
  const padX=Math.max(9,w*.26),padY=Math.max(9,h*.26)
  let x=minX-padX,y=minY-padY
  w+=2*padX;h+=2*padY
  if(w/h<.45){const next=h*.45;x-=(next-w)/2;w=next}      // figuras altas: se ve parte del entorno en vez de una tira
  if(w/h>1.5){const next=w/1.5;y-=(next-h)/2;h=next}
  return [x,y,w,h]
}

// Líneas de definición (no interactivas): centro del cuerpo y lado izquierdo, reflejado.
export const lines:Record<View,{center:string,half:string}>={
  front:{center:'M75 44V120',half:'M74 45Q62 41 50 46M52 74Q63 79 74 77M64 91H75M65 102H75M66 112H75M52 79 56 83M51 85 55 89M51 91 55 95M55 143Q60 165 56 195M49 200Q54 205 59 200'},
  back:{center:'M75 40V128',half:'M56 62Q62 76 58 90M52 82Q58 100 62 118M62 128Q68 140 66 152M57 152 57 195M52 214Q53 235 52 250'}
}

// Curvas Catmull-Rom: formas orgánicas en lugar de aristas rectas.
const cache=new Map<string,string>()
export function smooth(d:string,k=1/7){
  const key=d+'|'+k
  const hit=cache.get(key)
  if(hit)return hit
  const n=(d.match(/-?\d+(?:\.\d+)?/g)||[]).map(Number)
  const p:[number,number][]=[]
  for(let i=0;i+1<n.length;i+=2)p.push([n[i],n[i+1]])
  if(p.length<3)return d
  const at=(i:number)=>p[(i+p.length)%p.length]
  let out='M'+p[0][0]+' '+p[0][1]
  for(let i=0;i<p.length;i++){
    const a=at(i-1),b=at(i),c=at(i+1),e=at(i+2)
    out+='C'+(b[0]+(c[0]-a[0])*k).toFixed(1)+' '+(b[1]+(c[1]-a[1])*k).toFixed(1)+' '+(c[0]-(e[0]-b[0])*k).toFixed(1)+' '+(c[1]-(e[1]-b[1])*k).toFixed(1)+' '+c[0]+' '+c[1]
  }
  out+='Z'
  cache.set(key,out)
  return out
}
