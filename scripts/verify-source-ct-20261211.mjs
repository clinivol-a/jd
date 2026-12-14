import{createArtifactManager}from'./local-artifacts.mjs';
import{readFileSync,writeFileSync,mkdirSync,statSync}from'node:fs';import{resolve,join}from'node:path';import{spawn}from'node:child_process';import{createHash}from'node:crypto';
const source=resolve(process.argv[2]),worker=resolve('server/imaging/worker.py'),python=resolve('.local/imaging-python/bin/python3');
const exec=(args)=>new Promise((ok,no)=>{const child=spawn(python,args,{stdio:['ignore','ignore','pipe']});let error='';child.stderr.on('data',b=>{error=(error+b).slice(-1500)});child.on('error',no);child.on('exit',code=>code===0?ok():no(Error('Private worker failed: '+code)));});
await createArtifactManager().withRun('specified-ct-20261211',async run=>{
 const checksum=createHash('sha256').update(readFileSync(source)).digest('hex'),index=join(run.directory,'index');mkdirSync(index);
 writeFileSync(join(index,'request.json'),JSON.stringify({orderId:'source-verification',attachments:[{id:'primary-ct',name:'source-ct.zip',path:source,size:statSync(source).size,sha256:checksum}]}));
 await exec([worker,'index',join(index,'request.json')]);const indexed=JSON.parse(readFileSync(join(index,'result.json')));if(!indexed.ok||!indexed.usable)throw Error('Source imaging index failed');
 writeFileSync(join(index,'manifest.json'),JSON.stringify(indexed));const surface=join(run.directory,'surface');mkdirSync(surface);writeFileSync(join(surface,'request.json'),JSON.stringify({sourceDirectory:index,seriesId:indexed.defaultSeriesId,method:'auto'}));
 await exec([worker,'reconstruct',join(surface,'request.json')]);const result=JSON.parse(readFileSync(join(surface,'result.json')));if(!result.ok)throw Error(result.error);
 const bytes=readFileSync(join(surface,'surface.stl'));const summary={sourceSha256:checksum,instances:indexed.instanceCount,seriesCount:indexed.series.length,shape:[indexed.series[0].x,indexed.series[0].y,indexed.series[0].z],spacing:indexed.series[0].spacing,result:{...result,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}};
 writeFileSync(join(run.directory,'source-proof.json'),JSON.stringify(summary,null,2));run.keep('source-proof.json');run.keep('surface/surface.stl');console.log(JSON.stringify(summary));
},{maxBytes:600*1024*1024,allowLargeFixture:true});
