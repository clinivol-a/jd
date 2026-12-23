import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
const candidates=process.env.CV_IMAGING_BASE_PYTHON ? [[process.env.CV_IMAGING_BASE_PYTHON]]
  : process.platform==='win32' ? [['py','-3.12'],['python'],['py','-3'],['python3']]
    : [['python3.12'],['python3.11'],['python3.13'],['python3']];
const base=candidates.find(([exe,...args])=>spawnSync(exe,[...args,'-c','import sys; sys.exit(0 if (3,11)<=sys.version_info[:2]<=(3,13) else 1)'],{windowsHide:true}).status===0);
const directory=resolve('.local/imaging-python'),python=resolve(directory,process.platform==='win32'?'Scripts/python.exe':'bin/python3');
function run(command,args){const result=spawnSync(command,args,{stdio:'inherit'});if(result.status!==0)process.exit(result.status||1);}
if(!existsSync(python)||spawnSync(python,['-c','import sys; sys.exit(0 if (3,11)<=sys.version_info[:2]<=(3,13) else 1)'],{windowsHide:true}).status!==0){
 if(!base){console.error('请安装 Python 3.12，或用 CV_IMAGING_BASE_PYTHON 指定兼容的 Python 3.11–3.13 路径。');process.exit(1);}
 run(base[0],[...base.slice(1),'-m','venv',directory]);
}
run(python,['-m','pip','install','--disable-pip-version-check','-r','server/imaging/requirements.txt']);
run(python,['-c','import pydicom, nibabel, numpy, SimpleITK, pylibjpeg, PIL, pypdf, skimage; print("影像解析与重建依赖检查通过。")']);
console.log('解析器默认使用 '+python+'；自定义服务环境可设置 CV_IMAGING_PYTHON。');
