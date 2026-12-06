/** Personal charts. Shared standings and rewards are independently derived in PostgreSQL. */
type Document = Record<string,any>
type Workout = {id:string,data:Document}
export function analyzeWorkouts(workouts:Workout[],prefs:Document) {
  const sessions:Document[]=[]
  const exercises:Record<string,Document[]>={}
  const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:prefs.timezone||'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'})
  for(const {id,data} of [...workouts].sort((a,b)=>Date.parse(a.data.started)-Date.parse(b.data.started))){
    if(!data.ended)continue
    const date=dayFormat.format(new Date(data.started))
    const stats={id,date,name:data.name,duration:Math.max(0,(Date.parse(data.ended)-Date.parse(data.started))/1000),
      volume:0,sets:0,reps:0,muscles:{} as Record<string,number>,muscleVolume:{} as Record<string,number>,
      indirect:{} as Record<string,number>,cardio:0,distance:0}
    const entries=new Map<string,{point:Document,id:string}>()
    for(const entry of data.exercises||[]){
      const ex=entry.exercise
      const mode=ex.mode
      const signature=JSON.stringify([ex.id,mode,ex.smith,ex.barWeight,ex.sharedEquipment])
      let aggregate=entries.get(signature)
      if(!aggregate){
        aggregate={id:ex.id,point:{id,date,name:ex.name,volume:0,sets:0,reps:0,load:0,rm:0,distance:0,duration:0,left:0,right:0,atReps:{},mode}}
        entries.set(signature,aggregate)
      }
      const {point}=aggregate
      for(const s of entry.sets||[]){
        if(s.done!==true||(!prefs.warmups&&['Calentamiento','Aproximación'].includes(s.type)))continue
        const reps=s.reps||0
        const kg=s.weight||0
        const load=kg+(mode==='smith'&&ex.smith==='discs'?ex.barWeight||0:0)
        const external=['assisted','body','cardio','duration'].includes(mode)?0:
          load*reps*(mode==='dumbbell'?2:1)+(mode==='unilateral'&&s.side==='Ambos'?(s.rightWeight??kg)*(s.rightReps??reps):0)
        const duration=s.duration||0,distance=s.distance||0
        stats.sets++
        stats.reps+=reps+(mode==='unilateral'&&s.side==='Ambos'?(s.rightReps??reps):0)
        stats.volume+=external
        stats.muscleVolume[ex.group]=(stats.muscleVolume[ex.group]||0)+external
        stats.muscles[ex.group]=(stats.muscles[ex.group]||0)+1
        for(const group of new Set<string>(ex.secondary||[]))stats.indirect[group]=(stats.indirect[group]||0)+1
        stats.cardio+=mode==='cardio'?duration:0
        stats.distance+=distance
        point.sets++
        point.volume+=external
        point.reps=Math.max(point.reps,reps)
        point.distance+=distance
        point.duration+=duration
        if(['Izquierdo','Ambos'].includes(s.side))point.left+=kg*reps
        if(['Derecho','Ambos'].includes(s.side))point.right+=(s.rightWeight??kg)*(s.rightReps??reps)
        if(load&&['total','dumbbell','unilateral','smith','weighted','loaded_duration'].includes(mode)){
          point.load=Math.max(point.load,load)
          if(reps){
            point.atReps[reps]=Math.max(point.atReps[reps]||0,load)
          }
          if(['total','dumbbell','smith'].includes(mode)&&reps>=1&&reps<=10){
            const rm=load*(reps===1?1:prefs.formula==='Brzycki'?36/(37-reps):1+reps/30)
            point.rm=Math.max(point.rm,rm)
          }
        }
      }
    }
    for(const {point,id:exercise} of entries.values()){
      if(point.sets)(exercises[exercise]??=[]).push(point)
    }
    sessions.push(stats)
  }
  return {sessions,exercises}
}
