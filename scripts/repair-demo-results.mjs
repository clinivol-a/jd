import {resolve} from 'node:path';
import {repairDemoResultFiles} from '../server/unified/demoResultRepair.mjs';
const args=process.argv.slice(2),runtime=args[args.indexOf('--runtime')+1];
if(!args.includes('--runtime')||!runtime)throw Error('请显式指定 --runtime 隔离运行目录；默认仅检查，--apply 才写入。');
const result=repairDemoResultFiles({directory:resolve(runtime,'unified-business'),apply:args.includes('--apply')});
console.log(JSON.stringify(result,null,2));
