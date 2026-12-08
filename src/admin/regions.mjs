import {regionData} from './regionData.mjs';

export const regionTree=Object.entries(regionData).map(([area,provinces])=>({
 label:area,value:'area:'+area,children:provinces.map(([code,label,cities])=>({
  label,value:code,children:cities.map(([value,label])=>({value,label}))
 }))
}));
const nodes=new Map([['CN',[{value:'CN',label:'全国'}]]]);
for(const area of regionTree){
 nodes.set(area.value,[area]);
 for(const province of area.children){
  nodes.set(province.value,[area,province]);
  for(const city of province.children)nodes.set(city.value,[area,province,city]);
 }
}
const anhui=nodes.get('34').at(-1);
const legacyAnhui=new Map([['安徽','34'],['安徽省','34'],...anhui.children.flatMap(city=>[[city.label,city.value],[city.label.replace(/市$/,''),city.value]])]);
const directCities=new Map([['北京','1101'],['天津','1201'],['上海','3101'],['重庆','5001']]);
export const regionPath=value=>nodes.get(value)||nodes.get(legacyAnhui.get(value))||nodes.get(directCities.get(String(value||'').replace(/市$/,'')))||[];
export const regionCode=value=>regionPath(value).at(-1)?.value||'';
export const cityRegionCode=value=>regionPath(value).length===3?regionCode(value):'';
export const regionText=value=>regionPath(value).map(n=>n.label).filter((label,index,labels)=>label!==labels[index-1]).join(' / ')||value||'-';
export const regionOptions=[{value:'CN',label:'全国',children:regionTree}];
export const coversRegion=(regions=[],value)=>{
 const path=regionPath(value);
 if(!path.length)return false;
 return regions.some(r=>regionCode(r)==='CN'||path.some(node=>node.value===regionCode(r)));
};
