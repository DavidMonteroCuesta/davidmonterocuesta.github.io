export const plateWeights=[25,20,15,10,5,2.5,1.25,.5,.25]
export type PlateLoad={total:number;discs:number[];difference:number}
export function choosePlates(target:number,bar:number,collars:number,inventory:Record<string,number>){
  const base=Math.round((bar+collars)*100)
  const wanted=Math.round(target*100)
  let combinations=new Map<number,number[]>([[0,[]]])
  for(const [index,kg] of plateWeights.entries()){
    const step=Math.round(kg*200)
    const limit=Math.max(0,Math.min(20,Math.floor(inventory[kg]||0)))
    const expanded=new Map(combinations)
    for(const [total,discs] of combinations){
      for(let pairs=1;pairs<=limit;pairs++){
        const key=total+pairs*step
        const current=expanded.get(key)
        const candidate=[...discs,...Array<number>(pairs).fill(index)]
        if(!current||candidate.length<current.length||
          (candidate.length===current.length&&candidate.join(',')<current.join(',')))expanded.set(key,candidate)
      }
    }
    combinations=expanded
  }
  const weights=[...combinations.keys()].sort((a,b)=>a-b)
  const toLoad=(weight?:number):PlateLoad|undefined=>weight==null?undefined:{
    total:(weight+base)/100,discs:combinations.get(weight).map(index=>plateWeights[index]),difference:(weight+base-wanted)/100,
  }
  const ideal=wanted-base
  if(combinations.has(ideal))return {exact:toLoad(ideal)}
  return {lower:toLoad(weights.filter(weight=>weight<ideal).at(-1)),upper:toLoad(weights.find(weight=>weight>ideal))}
}
