// Unsaved reconstruction data is separate from committed engineering data.
const memory=new Map<string,Map<string,string>>();
const prefix=(taskId:string)=>'clinivol-reconstruction-source:'+taskId+':';
const ownerDrafts=(owner:string)=>{let rows=memory.get(owner);if(!rows){rows=new Map();memory.set(owner,rows)}return rows};
function drafts(storage:Storage,owner:string,taskId:string){
 const rows=new Map<string,string>();
 for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key?.startsWith(prefix(taskId))&&key.endsWith(':draft')){const value=storage.getItem(key);if(value!==null)rows.set(key.slice(0,-6),value)}}
 for(const [key,value] of ownerDrafts(owner))if(key.startsWith(prefix(taskId)))rows.set(key,value);
 return rows;
}
export function reconstructionDraft(storage:Storage,owner:string,key:string){return ownerDrafts(owner).get(key)??storage.getItem(key+':draft')}
export function stageReconstructionDraft(storage:Storage,owner:string,key:string,value:string){ownerDrafts(owner).set(key,value);storage.setItem(key+':draft',value)}
export function commitReconstructionDrafts(storage:Storage,owner:string,taskId:string,extra:Record<string,string>={}){
 const rows=drafts(storage,owner,taskId),writes=new Map([...rows,...Object.entries(extra)]),keys=[...writes.keys(),...[...rows.keys()].map(k=>k+':draft')],before=new Map(keys.map(key=>[key,storage.getItem(key)]));
 try{for(const [key,value] of writes)storage.setItem(key,value);for(const key of rows.keys())storage.removeItem(key+':draft')}
 catch(e){for(const [key,value] of before)try{if(value===null)storage.removeItem(key);else storage.setItem(key,value)}catch{/* Keep the unsaved in-memory draft for retry. */}throw e}
 for(const key of rows.keys())ownerDrafts(owner).delete(key);
}
export function discardReconstructionDrafts(storage:Storage,owner:string,taskId:string){
 const rows=drafts(storage,owner,taskId);for(const key of rows.keys())storage.removeItem(key+':draft');for(const key of rows.keys())ownerDrafts(owner).delete(key);
}
