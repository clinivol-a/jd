import {sha256} from '@noble/hashes/sha2.js';
self.onmessage=async(event:MessageEvent<File>)=>{
 try{const hash=sha256.create(),reader=event.data.stream().getReader();let read=0;
  while(true){const {done,value}=await reader.read();if(done)break;hash.update(value);read+=value.length;if(read%8_000_000<value.length)self.postMessage({read});}
  self.postMessage({sha256:Array.from(hash.digest()).map(n=>n.toString(16).padStart(2,'0')).join('')});
 }catch{self.postMessage({error:'文件校验失败，请重新选择文件。'});}
};
