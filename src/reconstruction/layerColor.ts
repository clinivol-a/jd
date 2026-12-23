import type {Tab} from './useBench'

// Only the layer key uses these defaults. Keep the neutral STL material and
// explicitly picked presentation colours intact, including in older projects.
const tokens = {'蒙版':'--cv-brand-color-hover','对象':'--cv-info','测量':'--cv-warning-color'}
const legacy = {'蒙版':'#26ae89','对象':'#dccbab','测量':'#388ace'}
export function layerColor(tab:Tab,custom?:string){
  if(custom && custom.toLowerCase() !== legacy[tab])return custom
  return getComputedStyle(document.documentElement).getPropertyValue(tokens[tab]).trim()
}
