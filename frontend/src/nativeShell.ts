import {Capacitor,registerPlugin,SystemBars,SystemBarsStyle} from '@capacitor/core'

const Shell=registerPlugin<{setBackground(o:{color:string}):Promise<void>}>('Shell')
/** Matches the Android status bar to the active theme. No-op in the browser. */
export function syncSystemBars(theme:string){
  if(!Capacitor.isNativePlatform())return
  // Dark style = light icons.
  SystemBars.setStyle({style:theme==='light'?SystemBarsStyle.Light:SystemBarsStyle.Dark}).catch(()=>{})
  const bg=getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
  const color=/^#[\da-f]{3}$/i.test(bg)?'#'+[...bg.slice(1)].map(c=>c+c).join(''):bg
  Shell.setBackground({color}).catch(()=>{})
}
