import {Capacitor,registerPlugin} from '@capacitor/core'

export type StepDay={date:string,steps:number}
export type StepStatus={available:boolean,granted:boolean,batteryExempt:boolean,xiaomi:boolean,restored:boolean}
type Plugin={
  getStatus():Promise<StepStatus>
  start():Promise<StepStatus>
  getSteps(o:{days:number}):Promise<{days:StepDay[]}>
  restore(o:{days:StepDay[]}):Promise<void>
  openSettings(o:{target:'battery'|'autostart'|'app'}):Promise<void>
}
export const stepsApi=registerPlugin<Plugin>('Steps')
/** Step counting needs the native Android shell; in the browser/PWA it is unavailable. */
export const stepsSupported=()=>Capacitor.getPlatform()==='android'
