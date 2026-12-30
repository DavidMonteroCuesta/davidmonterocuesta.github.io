import {Capacitor,registerPlugin} from '@capacitor/core'

export type StepDay={date:string,steps:number}
type Status={available:boolean,granted:boolean}
type Plugin={
  getStatus():Promise<Status>
  start():Promise<Status>
  getSteps(o:{days:number}):Promise<{days:StepDay[],tracking:boolean}>
}
const Steps=registerPlugin<Plugin>('Steps')
/** Step counting needs the native Android shell; in the browser/PWA it is unavailable. */
export const stepsSupported=()=>Capacitor.getPlatform()==='android'
export const stepsApi=Steps
