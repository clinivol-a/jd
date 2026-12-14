export const layerNamesKey=(scope:string)=>'clinivol-layer-names:'+scope
export function readLayerNames(storage:Pick<Storage,'getItem'>,scope:string):Record<string,string>{
 try{const value=JSON.parse(storage.getItem(layerNamesKey(scope))||'{}');if(!value||Array.isArray(value)||typeof value!=='object')return {};return Object.fromEntries(Object.entries(value).filter((entry):entry is [string,string]=>typeof entry[1]==='string'&&!!entry[1].trim()&&entry[1].length<=80))}catch{return {}}
}
/** Personal presentation metadata; no source identity, file or frozen recipe changes. */
export function writeLayerName(storage:Pick<Storage,'getItem'|'setItem'>,scope:string,id:string,name:string|null){
 const next=readLayerNames(storage,scope)
 if(name===null)delete next[id];else{const value=name.trim();if(!value||value.length>80)throw Error('名称须为 1–80 个字符');next[id]=value}
 storage.setItem(layerNamesKey(scope),JSON.stringify(next));return next
}
